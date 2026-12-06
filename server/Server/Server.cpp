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

#include "Server.h"
#include "HttpConnection.h"
#include <promise-http/HttpRequestReader.h>

#include "main.h"

#include "main.h"
#include "Registry/Registry.h"
#include "Server/WebSockets/Messages/Messages.h"
#include "WebSockets/Messages/Fuel.h"
#include "WebSockets/Messages/Lang.h"
#include "Window/template/Window.h"

#include <utils/Scoped.h>
#include <windows/Lock.h>
#include <json/json.h>
#include <libloaderapi.h>
#include <promise/promise.h>
#include <shellapi.h>
#include <synchapi.h>
#include <webview/webview.h>

#include <ShObjIdl_core.h>
#include <WinUser.h>
#include <dwmapi.h>
#include <errhandlingapi.h>
#include <intsafe.h>
#include <minwindef.h>
#include <windef.h>
#include <winnt.h>
#include <winreg.h>
#include <winuser.h>

#include <condition_variable>
#include <exception>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <memory>
#include <mutex>
#include <shared_mutex>
#include <string_view>
#include <thread>
#include <tuple>
#include <unordered_map>
#include <utility>
#include <variant>
#include <array>

ServerState
Server::GetState(Server::Lock) const {
   if (running_) {
      return "running";
   } else if (GetPort() == 0) {
      return "invalid_port";
   } else {
      return "stopped";
   }
}

uint16_t
Server::GetPort() const {
   auto& registry = registry::Get();
   return *registry.alx_home_->settings_->server_port_;
}

void
Server::SetServerPort(uint16_t port) {
   registry::Get().alx_home_->settings_->server_port_ = port;

   std::shared_lock lock{mutex_};
   Notify(GetState(lock), lock);
}

void
Server::FlushState() {
   std::shared_lock lock{mutex_};
   Notify(GetState(lock), lock);
}

void
Server::RejectAll() {
   resolvers_.RejectAll();
}

void
Server::Notify(ServerState state, Server::Lock) {
   Resolvers<ServerState>::Vector resolvers{};
   std::swap(resolvers_, resolvers);

   for (auto const& [resolve, _] : resolvers) {
      (*resolve)(std::move(state));
   }
}

void
Server::Switch() {
   std::unique_lock lock{mutex_};
   want_run_ = !want_run_;
   if (tcp_) {
      CloseSockets();
   }
   cv_.notify_all();
}

void
Server::Stop() {
   std::unique_lock lock{mutex_};
   want_run_ = false;
   if (tcp_) {
      CloseSockets();
   }
   cv_.notify_all();
}

void
Server::CloseSockets() {
   tcp_->StopAccepting();
   tcp_->Wait();

   std::mutex              mutex{};
   std::condition_variable cv{};
   bool                    done  = false;
   auto const              clear = [this, &mutex, &cv, &done]() {
      {
         std::scoped_lock lock{tcp_->connections_mutex_};
         for (auto const& weak : tcp_->connections_) {
            if (auto connection = weak.lock()) {
               connection->Stop();
            }
         }
      }

      auto const efb_sockets = efb_sockets_.Sockets();
      for (auto const& connection : efb_sockets) {
         connection.socket_->Stop();
         efb_sockets_.Remove(connection.id_);
      }

      for (auto const& socket : web_sockets_) {
         socket->Stop();
      }
      web_sockets_.clear();

      std::lock_guard lock{mutex};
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
      cv.wait(lock, [&done]() { return done; });
   }

   for (;;) {
      if ([this] {
             std::scoped_lock connection_lock{tcp_->connections_mutex_};
             std::erase_if(tcp_->connections_, [](auto const& socket) { return socket.expired(); });

             return tcp_->connections_.empty();
          }()) {
         break;
      }

      std::this_thread::sleep_for(std::chrono::milliseconds(1));
   }
}

void
Server::Start() {
   std::unique_lock lock{mutex_};
   if (!tcp_) {
      want_run_ = true;
      cv_.notify_all();
   }
}

Server::Tcp::Tcp(std::uint16_t port)
   : listener_{transport::SocketPlatform::Listen(port)} {}

Server::Tcp::~Tcp() {
   StopAccepting();
   Wait();

   if (transport::SocketPlatform::Valid(listener_)) {
      transport::SocketPlatform::Close(listener_);
   }
}

void
Server::Tcp::StartAccepting(Server& server) {
   if (accept_thread_.joinable()) {
      throw std::logic_error("TCP accept loop is already running");
   }

   accept_thread_ = std::jthread([this, &server] {
      std::array<transport::SocketPlatform::PollDescriptor, 2> descriptors{};
      descriptors[0].fd     = accept_platform_.WakeSocket();
      descriptors[0].events = POLLIN;
      descriptors[1].fd     = listener_;
      descriptors[1].events = POLLIN;

      try {
         while (!stopping_) {
            descriptors[0].revents = 0;
            descriptors[1].revents = 0;

            auto const result = accept_platform_.Poll(descriptors);
            if (result < 0) {
               auto const error = transport::SocketPlatform::LastError();

               if (transport::SocketPlatform::Interrupted(error)) {
                  continue;
               }

               throw std::system_error(error, std::system_category(), "TCP listener poll");
            }

            if (descriptors[0].revents) {
               accept_platform_.DrainWake();
            }

            if (stopping_) {
               break;
            }

            if (!descriptors[1].revents) {
               continue;
            }

            for (;;) {
               auto const client = transport::SocketPlatform::Accept(listener_);
               if (!transport::SocketPlatform::Valid(client)) {
                  break;
               }

               server.Accept(client);
            }
         }
      } catch (std::exception const& error) {
         if (!stopping_) {
            std::cerr << "TCP accept loop error: " << error.what() << std::endl;
         }
      }
   });
}

void
Server::Tcp::StopAccepting() {
   stopping_ = true;
   accept_platform_.Wake();
}

void
Server::Tcp::Wait() {
   std::scoped_lock lock{accept_thread_mutex_};
   if (accept_thread_.joinable()) {
      accept_thread_.join();
   }

   if (transport::SocketPlatform::Valid(listener_)) {
      transport::SocketPlatform::Close(listener_);
      listener_ = transport::SocketPlatform::INVALID;
   }
}

std::shared_ptr<transport::AsyncSocket>
Server::AdoptSocket(transport::NativeSocket socket) {
   if (!tcp_) {
      transport::SocketPlatform::Close(socket);
      throw std::logic_error("Cannot adopt a socket while the server is stopped");
   }

   std::shared_ptr<transport::AsyncSocket> connection{};
   try {
      connection = transport::AsyncSocket::Adopt(tcp_->readiness_, socket);
   } catch (...) {
      transport::SocketPlatform::Close(socket);
      throw;
   }

   {
      std::scoped_lock lock{tcp_->connections_mutex_};
      tcp_->connections_.push_back(connection);
   }
   return connection;
}

Server::Server(Main& main)
   : MessageQueue("Server Message queue")
   , main_{main}
   , thread_{[this](std::stop_token stoken) {
      SetThreadDescription(GetCurrentThread(), L"Server");
      ScopeExit flush_on_exit{[this]() { FlushState(); }};

      std::unique_lock lock{mutex_};

      bool first_run = true;
      while (!stoken.stop_requested()) {
         if (first_run) {
            first_run = false;
         } else {
            cv_.wait(lock, [this, &stoken] { return want_run_ || stoken.stop_requested(); });
         }

         if (stoken.stop_requested()) {
            break;
         }

         if (want_run_) {
            auto const port = GetPort();

            if (port == 0) {
               Notify("invalid_port", lock);
               continue;
            }

            try {
               tcp_ = std::make_unique<Tcp>(port);

               ScopeExit verify_shutdown{[this] {
                  (void)this;
                  assert(efb_sockets_.Empty());
                  assert(web_sockets_.empty());
               }};

               ScopeExit clear_tcp{[this]() { tcp_ = nullptr; }};
               tcp_->StartAccepting(*this);
               running_ = true;
               Notify("running", lock);

               lock.unlock();
               {
                  main_.SendServerPortToEFB(port);
                  tcp_->Wait();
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

         running_  = false;
         want_run_ = false;
         Notify(GetState(lock), lock);
      }
   }} {
   struct Watcher {
      std::unique_ptr<std::function<void()>> func{};
   };
   std::shared_ptr<Watcher> watcher = std::make_shared<Watcher>();
   watcher->func                    = std::make_unique<std::function<void()>>([this, watcher] {
      Dispatch([this, watcher = std::move(watcher)]() {
         main_.WatchLang()
           .Then([this, watcher = std::move(watcher)](LangUpdate const& lang) {
              VDispatchMessage(
                1,
                ws::msg::lang::GetLangResponse{
                  .id_ = 0, .result_ = lang.value_, .date_ = lang.date_
                }
              );
              (*watcher->func)();
           })
           .Detach();
      });
   });
   (*watcher->func)();

   LoadFuelPresets();

   Dispatch([this]() {
      auto&       registry            = registry::Get();
      auto const& default_fuel_preset = registry.alx_home_->settings_->default_fuel_preset_;

      if (default_fuel_preset) {
         this->default_fuel_preset_.name_ = *default_fuel_preset;
         this->default_fuel_preset_.date_ = 0;
      } else {
         this->default_fuel_preset_.name_ = "";
         this->default_fuel_preset_.date_ = 0;
      }

      LoadDeviationPresets();

      auto const& default_deviation_preset =
        registry.alx_home_->settings_->default_deviation_preset_;

      if (default_deviation_preset) {
         this->default_deviation_preset_.name_ = *default_deviation_preset;
         this->default_deviation_preset_.date_ = 0;
      } else {
         this->default_deviation_preset_.name_ = "";
         this->default_deviation_preset_.date_ = 0;
      }
   });
}

Server::~Server() {
   assert(thread_.joinable());
   Stop();
   thread_.request_stop();
   cv_.notify_all();

   assert(resolvers_.empty());
}

void
Server::Accept(transport::NativeSocket socket) {
   try {
      auto client = AdoptSocket(socket);
      auto task{transport::HttpRequestReader::Read(client)
                  .Then([this, client](transport::HttpRequest request) {
                     std::make_shared<HttpConnection>(*this, client, std::move(request))->Start();
                  })
                  .Catch([client](std::exception_ptr const& error) {
                     client->Stop();
                     try {
                        std::rethrow_exception(error);
                     } catch (std::exception const& ex) {
                        std::cerr << "HTTP request error: " << ex.what() << std::endl;
                     }
                  })};

      std::move(task).Detach();
   } catch (std::exception const& error) {
      std::cerr << "Error in accept handler: " << error.what() << std::endl;
   }
}

void
Server::SaveFuelPresets() const {
   auto&      registry = registry::Get();
   auto const path     = *registry.alx_home_->settings_->destination_ + "/Data";
   std::filesystem::create_directories(path);
   {
      std::ofstream file{path + "/FuelPresets.json.tmp"};

      std::vector<ws::msg::fuel::Curves> curves{};
      for (auto const& preset : fuel_presets_) {
         if (preset.second.curve_.size()) {
            curves.emplace_back(preset.second);
         }
      }

      auto const json = js::Stringify(curves, false);
      file.write(json.c_str(), json.size());
   }

   std::filesystem::rename(path + "/FuelPresets.json.tmp", path + "/FuelPresets.json");
}

void
Server::LoadFuelPresets() {
   auto&      registry = registry::Get();
   auto const path     = *registry.alx_home_->settings_->destination_ + "/Data/FuelPresets.json";
   if (std::filesystem::exists(path)) {
      std::string content{};
      {
         std::ifstream file{path};
         file.seekg(0, std::ios::end);
         auto const size = file.tellg();

         if (size >= 0) {
            content.resize(file.tellg());
            file.seekg(0, std::ios::beg);
            file.read(content.data(), content.size());
         }
      }

      fuel_presets_.clear();

      try {
         auto const curves{js::Parse<std::vector<ws::msg::fuel::Curves>>(content)};
         for (auto const& preset : curves) {
            fuel_presets_.emplace(preset.name_, preset);
         }
      } catch (std::exception const& e) {
         std::cerr << e.what() << std::endl;
      }
   } else {
      fuel_presets_.clear();
      fuel_presets_.emplace(
        "real h125", ws::msg::fuel::Curves{.name_ = "real h125", .date_ = 0, .curve_ = h125_curve_s}
      );
   }
}

void
Server::HandleFuelPresets(std::size_t id, ws::Message&& message) {
   Dispatch([this, id, message = std::move(message)]() {
      auto const& [_, fuel_presets] = std::get<ws::msg::fuel::Presets>(message);

      bool                            save = false;
      std::unordered_set<std::string> current_presets{};
      for (auto const& preset : fuel_presets) {
         auto const it = fuel_presets_.find(preset.name_);

         if (it == fuel_presets_.end()) {
            if (preset.remove_) {
               fuel_presets_.emplace(
                 preset.name_,
                 ws::msg::fuel::Curves{.name_ = preset.name_, .date_ = preset.date_, .curve_ = {}}
               );

               for (auto const& message_handler : message_handlers_) {
                  message_handler.second(
                    1, ws::msg::fuel::DeletePreset{.name_ = preset.name_, .date_ = preset.date_}
                  );
               }
            } else {
               if (
                 auto const handler_it = message_handlers_.find(id);
                 handler_it != message_handlers_.end()
               ) {
                  handler_it->second(1, ws::msg::fuel::GetCurve{.name_ = preset.name_});
               }
            }
         } else {
            current_presets.emplace(preset.name_);

            if (it->second.date_ < preset.date_) {
               if (preset.remove_) {
                  it->second.date_ = preset.date_;
                  it->second.curve_.clear();
                  save = true;

                  for (auto const& message_handler : message_handlers_) {
                     message_handler.second(
                       1, ws::msg::fuel::DeletePreset{.name_ = preset.name_, .date_ = preset.date_}
                     );
                  }
               } else {
                  if (
                    auto const handler_it = message_handlers_.find(id);
                    handler_it != message_handlers_.end()
                  ) {
                     handler_it->second(1, ws::msg::fuel::GetCurve{.name_ = preset.name_});
                  }
               }
            } else if (it->second.date_ > preset.date_) {
               if (
                 auto const handler_it = message_handlers_.find(id);
                 handler_it != message_handlers_.end()
               ) {
                  auto const& data = fuel_presets_.at(preset.name_);

                  if (data.curve_.empty()) {
                     handler_it->second(
                       1, ws::msg::fuel::DeletePreset{.name_ = data.name_, .date_ = data.date_}
                     );
                  } else {
                     handler_it->second(1, data);
                  }
               }
            }
         }
      }

      if (save) {
         SaveFuelPresets();
      }

      for (auto const& preset : fuel_presets_) {
         auto const it = current_presets.find(preset.second.name_);

         if ((it == current_presets.end()) && preset.second.curve_.size()) {
            if (
              auto const handler_it = message_handlers_.find(id);
              handler_it != message_handlers_.end()
            ) {
               handler_it->second(1, preset.second);
            }
         }
      }

      if (default_fuel_preset_.name_.size()) {
         if (
           auto const handler_it = message_handlers_.find(id); handler_it != message_handlers_.end()
         ) {
            handler_it->second(1, default_fuel_preset_);
         }
      }
   });
}

void
Server::HandleFuelCurve(std::size_t, ws::Message&& message) {
   Dispatch([this, message = std::move(message)]() {
      auto const& fuel_preset = std::get<ws::msg::fuel::Curves>(message);

      bool update = false;
      if (auto it = fuel_presets_.find(fuel_preset.name_); it != fuel_presets_.end()) {
         if (it->second.date_ < fuel_preset.date_) {
            it->second.date_  = fuel_preset.date_;
            it->second.curve_ = fuel_preset.curve_;
            update            = true;
         }
      } else {
         fuel_presets_.emplace(fuel_preset.name_, fuel_preset);
         update = true;
      }

      if (update) {
         SaveFuelPresets();

         for (auto const& message_handler : message_handlers_) {
            if (fuel_preset.curve_.size()) {
               message_handler.second(1, fuel_preset);
            } else {
               message_handler.second(
                 1,
                 ws::msg::fuel::DeletePreset{.name_ = fuel_preset.name_, .date_ = fuel_preset.date_}
               );
            }
         }
      }
   });
}

void
Server::HandleDefaultFuelPreset(std::size_t, ws::Message&& message) {
   Dispatch([this, message = std::move(message)]() {
      auto const& default_fuel_preset = std::get<ws::msg::fuel::DefaultPreset>(message);
      if (
        this->default_fuel_preset_.name_.empty()
        || (this->default_fuel_preset_.date_ < default_fuel_preset.date_)
      ) {
         this->default_fuel_preset_ = default_fuel_preset;
         {
            auto& registry                                      = registry::Get();
            registry.alx_home_->settings_->default_fuel_preset_ = this->default_fuel_preset_.name_;
         }
      }
   });
}

void
Server::HandleGetFuelPresets(std::size_t) {
   std::cerr << "shall not happen..." << std::endl;
}

void
Server::SaveDeviationPresets() const {
   auto&      registry = registry::Get();
   auto const path     = *registry.alx_home_->settings_->destination_ + "/Data";
   std::filesystem::create_directories(path);
   {
      std::ofstream file{path + "/DeviationPresets.json.tmp"};

      std::vector<ws::msg::dev::Curve> curves{};
      for (auto const& preset : deviation_presets_) {
         if (preset.second.curve_.size()) {
            curves.emplace_back(preset.second);
         }
      }

      auto const json = js::Stringify(curves, false);
      file.write(json.c_str(), json.size());
   }

   std::filesystem::rename(path + "/DeviationPresets.json.tmp", path + "/DeviationPresets.json");
}

void
Server::LoadDeviationPresets() {
   auto&      registry = registry::Get();
   auto const path = *registry.alx_home_->settings_->destination_ + "/Data/DeviationPresets.json";
   if (std::filesystem::exists(path)) {
      std::string content{};
      {
         std::ifstream file{path};
         file.seekg(0, std::ios::end);
         auto const size = file.tellg();

         if (size >= 0) {
            content.resize(file.tellg());
            file.seekg(0, std::ios::beg);
            file.read(content.data(), content.size());
         }
      }

      deviation_presets_.clear();

      try {
         auto const curves{js::Parse<std::vector<ws::msg::dev::Curve>>(content)};
         for (auto const& preset : curves) {
            deviation_presets_.emplace(preset.name_, preset);
         }
      } catch (std::exception const& e) {
         std::cerr << e.what() << std::endl;
      }
   }
}

void
Server::HandleDeviationPresets(std::size_t id, ws::Message&& message) {
   Dispatch([this, id, message = std::move(message)]() {
      auto const& [_, dev_presets] = std::get<ws::msg::dev::Presets>(message);

      bool                            save = false;
      std::unordered_set<std::string> current_presets{};
      for (auto const& preset : dev_presets) {
         auto const it = deviation_presets_.find(preset.name_);

         if (it == deviation_presets_.end()) {
            if (preset.remove_) {
               deviation_presets_.emplace(
                 preset.name_,
                 ws::msg::dev::Curve{.name_ = preset.name_, .date_ = preset.date_, .curve_ = {}}
               );

               for (auto const& message_handler : message_handlers_) {
                  message_handler.second(
                    1, ws::msg::dev::DeletePreset{.name_ = preset.name_, .date_ = preset.date_}
                  );
               }
            } else {
               if (
                 auto const handler_it = message_handlers_.find(id);
                 handler_it != message_handlers_.end()
               ) {
                  handler_it->second(1, ws::msg::dev::GetCurve{.name_ = preset.name_});
               }
            }
         } else {
            current_presets.emplace(preset.name_);

            if (it->second.date_ < preset.date_) {
               if (preset.remove_) {
                  it->second.date_ = preset.date_;
                  it->second.curve_.clear();
                  save = true;

                  for (auto const& message_handler : message_handlers_) {
                     message_handler.second(
                       1, ws::msg::dev::DeletePreset{.name_ = preset.name_, .date_ = preset.date_}
                     );
                  }
               } else {
                  if (
                    auto const handler_it = message_handlers_.find(id);
                    handler_it != message_handlers_.end()
                  ) {
                     handler_it->second(1, ws::msg::dev::GetCurve{.name_ = preset.name_});
                  }
               }
            } else if (it->second.date_ > preset.date_) {
               if (
                 auto const handler_it = message_handlers_.find(id);
                 handler_it != message_handlers_.end()
               ) {
                  auto const& data = deviation_presets_.at(preset.name_);

                  if (data.curve_.empty()) {
                     handler_it->second(
                       1, ws::msg::dev::DeletePreset{.name_ = data.name_, .date_ = data.date_}
                     );
                  } else {
                     handler_it->second(1, data);
                  }
               }
            }
         }
      }

      if (save) {
         SaveDeviationPresets();
      }

      for (auto const& preset : deviation_presets_) {
         auto const it = current_presets.find(preset.second.name_);

         if ((it == current_presets.end()) && preset.second.curve_.size()) {
            if (
              auto const handler_it = message_handlers_.find(id);
              handler_it != message_handlers_.end()
            ) {
               handler_it->second(1, preset.second);
            }
         }
      }

      if (default_deviation_preset_.name_.size()) {
         if (
           auto const handler_it = message_handlers_.find(id); handler_it != message_handlers_.end()
         ) {
            handler_it->second(1, default_deviation_preset_);
         }
      }
   });
}

void
Server::HandleDeviationCurve(std::size_t, ws::Message&& message) {
   Dispatch([this, message = std::move(message)]() {
      auto const& dev_preset = std::get<ws::msg::dev::Curve>(message);

      bool update = false;
      if (auto it = deviation_presets_.find(dev_preset.name_); it != deviation_presets_.end()) {
         if (it->second.date_ < dev_preset.date_) {
            it->second.date_  = dev_preset.date_;
            it->second.curve_ = dev_preset.curve_;
            update            = true;
         }
      } else {
         deviation_presets_.emplace(dev_preset.name_, dev_preset);
         update = true;
      }

      if (update) {
         SaveDeviationPresets();

         for (auto const& message_handler : message_handlers_) {
            if (dev_preset.curve_.size()) {
               message_handler.second(1, dev_preset);
            } else {
               message_handler.second(
                 1, ws::msg::dev::DeletePreset{.name_ = dev_preset.name_, .date_ = dev_preset.date_}
               );
            }
         }
      }
   });
}

void
Server::HandleDefaultDeviationPreset(std::size_t, ws::Message&& message) {
   Dispatch([this, message = std::move(message)]() {
      auto const& default_dev_preset = std::get<ws::msg::dev::DefaultPreset>(message);
      if (
        this->default_deviation_preset_.name_.empty()
        || (this->default_deviation_preset_.date_ < default_dev_preset.date_)
      ) {
         this->default_deviation_preset_ = default_dev_preset;
         {
            auto& registry = registry::Get();
            registry.alx_home_->settings_->default_deviation_preset_ =
              this->default_deviation_preset_.name_;
         }
      }
   });
}

void
Server::HandleGetDeviationPresets(std::size_t) {
   std::cerr << "shall not happen..." << std::endl;
}

void
Server::HandleSetLang(ws::Message&& message) {
   Dispatch([this, message = std::move(message)]() {
      auto const& set_lang = std::get<ws::msg::lang::SetLang>(message);
      this->main_.SetLang(set_lang.value_, set_lang.date_);
   });
}

void
Server::HandleGetLang(std::size_t id, ws::Message&& message) {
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
Server::HandleWatchLang(std::size_t id, ws::Message&& message) {
   Dispatch([this, id, message_id = std::get<ws::msg::lang::WatchLang>(message).id_]() {
      main_.WatchLang()
        .Then([id, this, message_id = std::move(message_id)](LangUpdate const& lang) {
           Dispatch([this, id, lang, message_id = std::move(message_id)]() {
              if (auto const it = message_handlers_.find(id); it != message_handlers_.end()) {
                 it->second(
                   id,
                   ws::msg::lang::GetLangResponse{
                     .id_ = std::move(message_id), .result_ = lang.value_, .date_ = lang.date_
                   }
                 );
              }
           });
        })
        .Catch([](std::exception const& e) {
           std::cerr << "Failed to watch lang: " << e.what() << std::endl;
        })
        .Detach();
   });
}

bool
Server::VDispatchMessage(std::size_t id, ws::Message&& message) {
   if (std::holds_alternative<ws::msg::fuel::Presets>(message)) {
      HandleFuelPresets(id, std::move(message));
   } else if (std::holds_alternative<ws::msg::fuel::Curves>(message)) {
      HandleFuelCurve(id, std::move(message));
   } else if (std::holds_alternative<ws::msg::fuel::DefaultPreset>(message)) {
      HandleDefaultFuelPreset(id, std::move(message));
   } else if (std::holds_alternative<ws::msg::fuel::GetPresets>(message)) {
      HandleGetFuelPresets(id);
   } else if (std::holds_alternative<ws::msg::dev::Presets>(message)) {
      HandleDeviationPresets(id, std::move(message));
   } else if (std::holds_alternative<ws::msg::dev::Curve>(message)) {
      HandleDeviationCurve(id, std::move(message));
   } else if (std::holds_alternative<ws::msg::dev::DefaultPreset>(message)) {
      HandleDefaultDeviationPreset(id, std::move(message));
   } else if (std::holds_alternative<ws::msg::dev::GetPresets>(message)) {
      HandleGetDeviationPresets(id);
   } else if (std::holds_alternative<ws::msg::lang::SetLang>(message)) {
      HandleSetLang(std::move(message));
   } else if (std::holds_alternative<ws::msg::lang::GetLang>(message)) {
      HandleGetLang(id, std::move(message));
   } else if (std::holds_alternative<ws::msg::lang::WatchLang>(message)) {
      HandleWatchLang(id, std::move(message));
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
Server::SetMessageHandler(std::size_t id, MessageHandler&& message_handler) {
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
   });
}

void
Server::UnsetMessageHandler(std::size_t id) {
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
Server::WatchServerState(Resolve<ServerState> const& resolve, Reject const& reject) {
   std::unique_lock lock{mutex_};
   resolvers_.emplace_back(resolve.shared_from_this(), reject.shared_from_this());
}

std::vector<ws::msg::fuel::Curve>
  Server::h125_curve_s =
    {
      ws::msg::fuel::Curve{
        .thrust_ = 100,
        .points_ =
          {
            {
              .alt_ = 0,
              .values_ =
                {
                           {-40, 177.0f},
                           {17, 189.0f},
                           {30, 179.0f},
                           {40, 165.0f},
                           {50, 151.0f},
                },
            },
            {
              .alt_ = 2000,
              .values_ =
                {
                           {-40, 173.0f},
                           {7, 184.0f},
                           {25, 170.0f},
                           {50, 139.0f},
                },
            },
            {
              .alt_ = 4000,
              .values_ =
                {
                           {-40, 173.0f},
                           {-4, 180.0f},
                           {22, 160.0f},
                           {50, 126.0f},
                },
            },
            {
              .alt_ = 6000,
              .values_ =
                {
                           {-40, 173.0f},
                           {-15, 177.0f},
                           {17, 151.0f},
                           {50, 122.0f},
                },
            },
            {
              .alt_ = 8000,

              .values_ =
                {
                           {-40, 173.0f},
                           {-30, 177.0f},
                           {-10, 158.0f},
                           {15, 142.0f},
                           {50, 111.0f},
                },
            },
            {
              .alt_ = 10000,

              .values_ =
                {
                           {-40, 173.0f},
                           {-15, 151.0f},
                           {10, 134.0f},
                           {50, 103.0f},
                },
            },
            {
              .alt_ = 12000,

              .values_ =
                {
                           {-40, 158.0f},
                           {-20, 142.0f},
                           {5, 126.0f},
                           {50, 92.0f},
                },
            },
            {
              .alt_ = 14000,
              .values_ =
                {
                           {-40, 146.0f},
                           {-20, 132.0f},
                           {0, 120.0f},
                           {50, 84.0f},
                },
            },
            {
              .alt_ = 16000,
              .values_ =
                {
                           {-40, 135.0f},
                           {-25, 123.0f},
                           {-10, 116.0f},
                           {2, 110.0f},
                           {50, 75.0f},
                },
            },
            {
              .alt_ = 25000,
              .values_ =
                {
                           {-40, 135.0f},
                           {-25, 123.0f},
                           {-10, 116.0f},
                           {2, 110.0f},
                           {50, 75.0f},
                },
            },
          }
      }
};