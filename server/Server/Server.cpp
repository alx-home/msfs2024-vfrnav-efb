/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright © 2024 Alexandre GARCIN
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the
 * GNU General Public License as published by the Free Software Foundation, version 3.
 *
 * This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without
 * even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU
 * General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License along with this program. If
 * not, see <https://www.gnu.org/licenses/>.
 */

#include <jspronet/core/AsyncSocket.h>
#include <jspronet/http/HttpResponse.h>
#include <jspronet/server/Security.h>
#include <jspronet/server/Server.h>
#include <jspronet/websocket/WebSocketStream.h>

#include "HttpSession.h"

#include "main.h"
#include "Registry/Registry.h"
#include "Server/Server.h"
#include "Server/WebSockets/Messages/Facilities.h"
#include "Server/WebSockets/Messages/Messages.h"
#include "Server/WebSockets/Messages/Records.h"
#include "Server/WebSockets/Messages/Settings.h"
#include "WebSockets/Messages/Lang.h"
#include "Window/template/Window.h"

#include <utils/MessageQueue.h>
#include <utils/Pool.h>
#include <utils/Scoped.h>
#include <json/json.h>
#include <promise/CVPromise.h>
#include <promise/core.h>

#include <processthreadsapi.h>

#include <bit>
#include <cassert>
#include <chrono>
#include <condition_variable>
#include <cstddef>
#include <cstdint>
#include <exception>
#include <filesystem>
#include <fstream>
#include <functional>
#include <iostream>
#include <map>
#include <memory>
#include <mutex>
#include <shared_mutex>
#include <stdexcept>
#include <stop_token>
#include <string>
#include <string_view>
#include <thread>
#include <tuple>
#include <unordered_map>
#include <utility>
#include <variant>
#include <vector>

namespace {

// Loading the embedded application requests its chunks, fonts and images in one burst.
constexpr std::uint32_t LAN_REQUESTS_PER_SECOND = 200;
constexpr std::uint32_t LAN_REQUEST_BURST       = 400;

// The embedded application renders map tiles and fetches charts from external HTTPS services.
constexpr std::string_view EFB_CONTENT_SECURITY_POLICY =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
  "img-src 'self' data: https:; font-src 'self' data:; "
  "connect-src 'self' ws: wss: https:; worker-src 'self' blob:; "
  "object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'none'";

}  // namespace

ServerState
Server::GetState(Server::Lock) const noexcept(false) {
   if (running_) {
      return "running";
   } else if (GetPort() == 0) {
      return "invalid_port";
   } else {
      return "stopped";
   }
}

uint16_t
Server::GetPort() const noexcept(false) {
   auto& registry = registry::Get();
   return *registry.alx_home_->settings_->server_port_;
}

void
Server::SetServerPort(uint16_t port) noexcept(false) {
   registry::Get().alx_home_->settings_->server_port_ = port;

   std::shared_lock lock{mutex_};
   Notify(GetState(lock), lock);
}

void
Server::FlushState() noexcept(false) {
   std::shared_lock lock{mutex_};
   Notify(GetState(lock), lock);
}

void
Server::RejectAll() noexcept(false) {
   resolvers_.RejectAll();
}

void
Server::Notify(ServerState state, Server::Lock) noexcept(false) {
   Resolvers<ServerState>::Vector resolvers{};
   std::swap(resolvers_, resolvers);

   for (auto const& [resolve, _] : resolvers) {
      try {
         (*resolve)(state);
      } catch (std::exception const& error) {
         std::cerr << "Failed to notify server state: " << error.what() << std::endl;
      }
   }
}

void
Server::Switch() noexcept {
   std::unique_lock lock{mutex_};
   want_run_ = !want_run_;
   if (http_) {
      CloseSockets();
   }
   cv_.notify_all();
}

void
Server::Shutdown() noexcept {
   std::unique_lock lock{mutex_};
   want_run_ = false;
   if (http_) {
      CloseSockets();
   }
   cv_.notify_all();
}

void
Server::CloseSockets() noexcept {
   if (http_) {
      // The library stops accepting and closes every connection it owns, which ends each session
      // and releases the upgrade handlers waiting on them.
      http_->Stop();
   }

   std::mutex              mutex{};
   std::condition_variable cv{};
   bool                    done  = false;
   auto const              clear = [this, &mutex, &cv, &done]() {
      auto const efb_sockets = efb_sockets_.Sockets();
      for (auto const& connection : efb_sockets) {
         connection.socket_->Stop();
         efb_sockets_.Remove(connection.id_);
      }

      for (auto const& socket : web_sockets_) {
         socket->Stop();
      }
      web_sockets_.clear();

      std::scoped_lock lock{mutex};
      done = true;
      cv.notify_all();
   };
   try {
      Ensure(clear);
   } catch (QueueStopped const&) {
      assert(false && "Failed to dispatch clear on EFB WebSocket");
      clear();
   }

   {
      std::unique_lock lock{mutex};
      cv.wait(lock, [&done]() {
         return done;
      });
   }

   for (;;) {
      if (!http_ || http_->Connections() == 0) {
         break;
      }

      std::this_thread::sleep_for(std::chrono::milliseconds(1));
   }
}

void
Server::Start() noexcept {
   std::unique_lock lock{mutex_};
   if (!http_) {
      want_run_ = true;
      cv_.notify_all();
   }
}

Server::Server(Main& main) noexcept(false)
   : MessageQueue("Server Message queue")
   , main_{main}
   , thread_{[this](std::stop_token stoken) {
      RunThread(stoken);
   }} {
   struct Watcher {
      std::unique_ptr<std::function<void()>> func_{};
   };
   std::shared_ptr<Watcher> watcher = std::make_shared<Watcher>();

   watcher->func_ = std::make_unique<std::function<void()>>([this, watcher] {
      Dispatch([this, watcher = std::move(watcher)]() {
         main_.WatchLang()
           .Then([this, watcher = std::move(watcher)](LangUpdate const& lang) {
              VDispatchMessage(
                1,
                ws::msg::lang::GetLangResponse{
                  .id_ = 0, .result_ = lang.value_, .date_ = lang.date_
                }
              );

              (*watcher->func_)();
           })
           .Detach();
      });
   });

   (*watcher->func_)();

   Dispatch([this]() {
      LoadSyncedSettings();
   });
}

void
Server::RunOnPort(std::unique_lock<std::shared_mutex>& lock) noexcept(false) {
   auto const port = GetPort();

   if (port == 0) {
      Notify("invalid_port", lock);
      return;
   }

   try {
      transport::ServerConfig    config{};
      transport::SecurityOptions security{};
      security.exposure_                = transport::Exposure::LAN;
      security.port_                    = port;
      security.loopback_origins_        = {"app://app", "coui://html_ui"};
      security.requests_per_second_     = LAN_REQUESTS_PER_SECOND;
      security.request_burst_           = LAN_REQUEST_BURST;
      security.content_security_policy_ = std::string{EFB_CONTENT_SECURITY_POLICY};
      security.log_access_              = false;

      static_cast<void>(transport::Secure(config, std::move(security)));

      http_ = transport::Server::Create(config);
      http_->OnRequest(&Server::Respond);
      http_->OnUpgrade([this](
                         transport::Server::Request const&       request,
                         std::shared_ptr<transport::AsyncSocket> socket
                       ) {
         return Upgrade(*this, request, socket);
      });

      ScopeExit verify_shutdown{[this] {
         (void)this;
         assert(efb_sockets_.Empty());
         assert(web_sockets_.empty());
      }};

      ScopeExit clear_http{[this]() {
         http_ = nullptr;
      }};

      running_ = true;
      Notify("running", lock);

      lock.unlock();
      {
         main_.SendServerPortToEFB(port);

         auto running = http_->Run();
         running.WaitDone();

         main_.SendServerPortToEFB(0);
      }
      lock.lock();
   } catch (std::exception const& e) {
      std::cerr << "Error starting server: " << e.what() << std::endl;
      if (!lock.owns_lock()) {
         lock.lock();
      }

      want_run_ = false;
      running_  = false;
      Notify("invalid_port", lock);
   }
}

void
Server::RunThread(std::stop_token stoken) noexcept(false) {
   SetThreadDescription(GetCurrentThread(), L"Server");
   ScopeExit flush_on_exit{[this]() {
      FlushState();
   }};

   std::unique_lock lock{mutex_};

   bool first_run = true;
   while (!stoken.stop_requested()) {
      if (!first_run) {
         cv_.wait(lock, [this, &stoken] {
            return want_run_ || stoken.stop_requested();
         });
      }

      first_run = false;

      if (stoken.stop_requested()) {
         break;
      }

      if (want_run_) {
         RunOnPort(lock);
      }

      running_  = false;
      want_run_ = false;
      Notify(GetState(lock), lock);
   }
}

Server::~Server() noexcept {
   assert(thread_.joinable());
   Stop();
   thread_.request_stop();
   cv_.notify_all();

   assert(resolvers_.empty());
}

transport::HttpResponse
Server::Respond(transport::Server::Request const& request) noexcept(false) {
   return HttpSession::Respond(request);
}

Promise<void>
Server::Upgrade(
  Server&                                 self,
  transport::Server::Request const&       request,
  std::shared_ptr<transport::AsyncSocket> socket
) noexcept(false) {
   // The handler owns the connection until its promise settles, so the body is a coroutine that
   // waits for the session to end. `co_await` on a bare `Promise` is unsupported, hence the split.
   auto task = [server = &self, raw = request.Raw(), socket]() {
      return UpgradeBody(*server, raw, socket);
   };

   return Promise<void>{std::move(task)};
}

Promise<void>
Server::UpgradeBody(
  Server&                                 self,
  transport::HttpRequest                  request,
  std::shared_ptr<transport::AsyncSocket> socket
) noexcept(false) {
   if (!self.want_run_) {
      co_return;
   }

   auto stream = co_await transport::WebSocketStream::Accept(socket, std::move(request));

   // The peer identifies itself with a `HelloWorld` before anything else: the type decides whether
   // this is the in-sim EFB or the web UI, and they get different initial messages.
   auto first = co_await stream->Read();
   if (!first) {
      co_return;
   }

   auto const message = js::Parse<ws::Message>(*first);
   auto const hello   = std::get_if<ws::msg::HelloWorld>(&message);
   if (!hello) {
      throw std::runtime_error("Unexpected message before WebSocket identification");
   }

   bool const browser = *hello->type_ == "Web";
   if (!browser && *hello->type_ != "EFB") {
      throw std::runtime_error("Unknown WebSocket client type");
   }

   // Taken before the hand-off: `Notify` only wakes waiters that already hold this cycle, and the
   // session can end before the dispatch below has even run.
   auto closed = std::make_shared<CVPromise>();
   auto signal = closed->Wait();

   self.Dispatch([server = &self, stream = std::move(stream), browser, closed]() mutable {
      // Checked here as well as above: this runs on the server thread, where `want_run_` is
      // authoritative. After a stop request there is nothing to serve, and creating a session
      // would leave it registered without the read loop that normally removes it.
      if (!server->want_run_) {
         closed->Notify();
         return;
      }

      auto session =
        std::make_shared<EFBWebSocket>(*server, std::move(stream), browser, std::move(closed));

      if (browser) {
         server->web_sockets_.push_back(session);
      } else {
         server->efb_sockets_.Add(std::bit_cast<std::size_t>(session.get()), session);
      }

      session->Start();
   });

   co_await signal;
}

void
Server::SaveSyncedSettings() const noexcept(false) {
   auto&      registry = registry::Get();
   auto const path     = *registry.alx_home_->settings_->destination_ + "/Data";
   std::filesystem::create_directories(path);
   {
      std::ofstream file{path + "/SyncedSettings.json.tmp"};

      std::vector<ws::msg::settings::Entry> entries{};
      entries.reserve(synced_settings_.size());
      for (auto const& entry : synced_settings_) {
         entries.emplace_back(entry.second);
      }

      auto const json = js::Stringify(entries, false);
      file.write(
        json.c_str(),
        static_cast<std::streamsize>(json.size())  // NOLINT(*-narrowing-conversions)
      );
   }

   std::filesystem::rename(path + "/SyncedSettings.json.tmp", path + "/SyncedSettings.json");
}

void
Server::LoadSyncedSettings() noexcept(false) {
   auto&      registry = registry::Get();
   auto const path     = *registry.alx_home_->settings_->destination_ + "/Data/SyncedSettings.json";

   synced_settings_.clear();
   if (!std::filesystem::exists(path)) {
      return;
   }

   std::string content{};
   {
      std::ifstream file{path};
      file.seekg(0, std::ios::end);
      auto const size = file.tellg();

      if (size >= 0) {
         content.resize(file.tellg());
         file.seekg(0, std::ios::beg);
         file.read(
           content.data(),
           static_cast<std::streamsize>(content.size())  // NOLINT(*-narrowing-conversions)
         );
      }
   }

   try {
      for (auto& entry : js::Parse<std::vector<ws::msg::settings::Entry>>(content)) {
         synced_settings_.emplace(entry.name_, std::move(entry));
      }
   } catch (std::exception const& e) {
      std::cerr << e.what() << std::endl;
   }
}

void
Server::SendSyncedSince(std::size_t id, std::uint64_t since) noexcept(false) {
   // Empty request: hand the caller the leaves newer than the date of its last sync,
   // so a client that already converged transfers (and receives) almost nothing. A
   // client built before the watermark existed asks for everything.
   std::vector<ws::msg::settings::Entry> entries{};
   for (auto const& entry : synced_settings_) {
      if (entry.second.date_ > since) {
         entries.emplace_back(entry.second);
      }
   }

   if (entries.empty()) {
      return;
   }

   if (auto const handler_it = message_handlers_.find(id); handler_it != message_handlers_.end()) {
      handler_it->second(1, ws::msg::settings::SyncedSettings{.entries_ = std::move(entries)});
   }
}

bool
ShouldReplaceEntry(
  std::map<std::string, ws::msg::settings::Entry> const& synced_settings,
  ws::msg::settings::Entry const&                        entry
) {
   auto const it = synced_settings.find(entry.name_);
   return it == synced_settings.end() || it->second.date_ < entry.date_
          || (it->second.date_ == entry.date_ && it->second.value_ < entry.value_);
}

void
Server::MergeSyncedEntries(
  std::size_t                                  id,
  std::vector<ws::msg::settings::Entry> const& entries
) noexcept(false) {
   bool                                  save = false;
   std::vector<ws::msg::settings::Entry> winners{};
   std::vector<ws::msg::settings::Entry> personal{};

   for (auto const& entry : entries) {
      auto it = synced_settings_.find(entry.name_);
      if (it == synced_settings_.end()) {
         synced_settings_.emplace(entry.name_, entry);
         winners.emplace_back(entry);
         save = true;
      } else if (ShouldReplaceEntry(synced_settings_, entry)) {
         it->second = entry;
         winners.emplace_back(entry);
         save = true;
      } else {
         personal.emplace_back(it->second);
      }
   }

   if (save) {
      SaveSyncedSettings();
   }

   if (!winners.empty()) {
      for (auto const& message_handler : message_handlers_) {
         message_handler.second(1, ws::msg::settings::SyncedSettings{.entries_ = winners});
      }
   }

   if (!personal.empty()) {
      if (
        auto const handler_it = message_handlers_.find(id); handler_it != message_handlers_.end()
      ) {
         handler_it->second(1, ws::msg::settings::SyncedSettings{.entries_ = personal});
      }
   }
}

void
Server::ApplySyncSettings(std::size_t id, ws::Message const& message) noexcept(false) {
   auto const& sync = std::get<ws::msg::settings::SyncSettings>(message);
   if (sync.entries_.empty()) {
      SendSyncedSince(id, sync.since_.value_or(0));
      return;
   }

   MergeSyncedEntries(id, sync.entries_);
}

void
Server::HandleSyncSettings(std::size_t id, ws::Message&& message) noexcept(false) {
   Dispatch([this, id, message = std::move(message)]() {
      ApplySyncSettings(id, message);
   });
}

void
Server::HandleSetLang(ws::Message&& message) noexcept(false) {
   Dispatch([this, message = std::move(message)]() {
      auto const& set_lang = std::get<ws::msg::lang::SetLang>(message);
      this->main_.SetLang(set_lang.value_, set_lang.date_);
   });
}

void
Server::HandleGetLang(std::size_t id, ws::Message&& message) noexcept(false) {
   Dispatch([this, id = id, message = std::move(message)]() {
      if (auto const it = message_handlers_.find(id); it != message_handlers_.end()) {
         it->second(
           id,
           ws::msg::lang::GetLangResponse{
             .id_     = std::get<ws::msg::lang::GetLang>(message).id_,
             .result_ = this->main_.GetLang(),
             .date_   = this->main_.GetLangDate()
           }
         );
      }
   });
}

void
Server::HandleWatchLang(std::size_t id, ws::Message&& message) noexcept(false) {
   auto watch = std::get<ws::msg::lang::WatchLang>(std::move(message));
   Dispatch([this, id, message_id = std::move(watch.id_)]() {
      main_.WatchLang()
        .Then([id, this, message_id = std::move(message_id)](LangUpdate const& lang) {
           try {
              auto const lang_ptr = std::make_shared<LangUpdate const>(lang);
              Dispatch([this,
                        id,
                        lang       = std::move(lang_ptr),
                        message_id = std::move(message_id)]() {
                 if (auto const it = message_handlers_.find(id); it != message_handlers_.end()) {
                    it->second(
                      id,
                      ws::msg::lang::GetLangResponse{
                        .id_ = std::move(message_id), .result_ = lang->value_, .date_ = lang->date_
                      }
                    );
                 }
              });
           } catch (std::exception const& error) {
              std::cerr << "Failed to deliver lang update: " << error.what() << std::endl;
           }
        })
        .Catch([](std::exception const& e) {
           std::cerr << "Failed to watch lang: " << e.what() << std::endl;
        })
        .Detach();
   });
}

bool
Server::VDispatchMessage(std::size_t id, ws::Message&& message) noexcept(false) {
   if (std::holds_alternative<ws::msg::lang::SetLang>(message)) {
      HandleSetLang(std::move(message));
   } else if (std::holds_alternative<ws::msg::lang::GetLang>(message)) {
      HandleGetLang(id, std::move(message));
   } else if (std::holds_alternative<ws::msg::lang::WatchLang>(message)) {
      HandleWatchLang(id, std::move(message));
   } else if (std::holds_alternative<ws::msg::settings::SyncSettings>(message)) {
      HandleSyncSettings(id, std::move(message));
   } else {
      try {
         Dispatch([this, id, message = std::move(message)]() mutable {
            if (!efb_sockets_.Empty()) {
               efb_sockets_.Send(id, std::move(message));
            } else if (std::holds_alternative<ws::msg::GetFacilities>(message)) {
               if (auto const it = message_handlers_.find(id); it != message_handlers_.end()) {
                  // Replay the requested area when an EFB connects.
                  auto const& facilities = std::get<ws::msg::GetFacilities>(message);
                  it->second.lat_        = facilities.lat_;
                  it->second.lon_        = facilities.lon_;
               }
            }
         });
      } catch (QueueStopped const&) {
         std::cerr << "Failed to dispatch message to EFB WebSocket" << std::endl;
         return false;
      }
   }

   return false;
}

void
Server::SetMessageHandler(std::size_t id, MessageHandler&& message_handler) noexcept(false) {
   Dispatch([this, id, message_handler = std::move(message_handler)]() {
      auto const [handler, _] = message_handlers_.emplace(id, std::move(message_handler));
      assert(_);

      auto const efb_socket = efb_sockets_.Primary();
      if (efb_socket && !efb_sockets_.Contains(id)) {
         efb_socket->VSendMessage(id, ws::msg::GetRecords{});
         efb_socket->VSendMessage(
           id, ws::msg::GetFacilities{.lat_ = handler->second.lat_, .lon_ = handler->second.lon_}
         );
      }

      if (!synced_settings_.empty()) {
         // Seed the newcomer with the settings everyone else already agrees on.
         std::vector<ws::msg::settings::Entry> entries{};
         entries.reserve(synced_settings_.size());
         for (auto const& entry : synced_settings_) {
            entries.emplace_back(entry.second);
         }

         handler->second(1, ws::msg::settings::SyncedSettings{.entries_ = std::move(entries)});
      }
   });
}

void
Server::UnsetMessageHandler(std::size_t id) noexcept(false) {
   try {
      Dispatch([this, id]() {
         efb_sockets_.RemoveRequester(id);
         auto const _ = message_handlers_.erase(id);
         assert(_ == 1);
      });
   } catch (QueueStopped const&) {
      assert(message_handlers_.empty());
   }
}

void
Server::WatchServerState(Resolve<ServerState> const& resolve, Reject const& reject) noexcept(
  false
) {
   std::unique_lock lock{mutex_};
   resolvers_.emplace_back(resolve.shared_from_this(), reject.shared_from_this());
}
