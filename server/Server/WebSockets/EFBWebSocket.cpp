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

#include "Base64Utils.h"
#include "main.h"
#include "Messages/Lang.h"
#include "Messages/Messages.h"
#include "../Server.h"
#include "Messages/Records.h"
#include "Server/WebSockets/Messages/Facilities.h"
#include "Server/WebSockets/Messages/Files.h"
#include "Server/WebSockets/Messages/Pdfs.h"
#include "Server/WebSockets/Messages/Settings.h"

#include <window/FileDialog.h>
#include <jspronet/websocket/WebSocketStream.h>
#include <json/json.h>
#include <promise/CVPromise.h>
#include <promise/core.h>
#include <utils/Pool.h>

#include <algorithm>
#include <bit>
#include <cassert>
#include <cstdio>
#include <exception>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <memory>
#include <ranges>
#include <span>
#include <stdexcept>
#include <string>
#include <string_view>
#include <utility>
#include <variant>

namespace {
constexpr std::string_view FILE_DIALOG_CLOSED{"FileDialog closed"};

std::string
WriteSavedFile(std::string const& path, std::string const& content) {
   try {
      std::ofstream file{path, std::ios::binary | std::ios::trunc};
      if (!file) {
         throw std::runtime_error{"Unable to open file for writing: " + path};
      }

      file.write(
        content.data(),
        static_cast<std::streamsize>(content.size())  // NOLINT(*-narrowing-conversions)
      );
      file.close();
      if (!file) {
         throw std::runtime_error{"Unable to write file: " + path};
      }

      return path;
   } catch (std::exception const& error) {
      (void)std::fputs("WebSocket save-file error: ", stderr);
      (void)std::fputs(error.what(), stderr);
      (void)std::fputs("\n", stderr);
   }

   return {};
}

void
LogDialogFailure(std::exception_ptr const& exception, char const* message) {
   try {
      std::rethrow_exception(exception);
   } catch (std::exception const& error) {
      if (std::string_view{error.what()} != FILE_DIALOG_CLOSED) {
         (void)std::fputs(message, stderr);
         (void)std::fputs(error.what(), stderr);
         (void)std::fputs("\n", stderr);
      }
   } catch (...) {
      (void)std::fputs(message, stderr);
      (void)std::fputs("unknown failure\n", stderr);
   }
}
}  // namespace

Server::EFBWebSocket::EFBWebSocket(
  Server&                                     server,
  std::shared_ptr<transport::WebSocketStream> stream,
  bool                                        web_browser,
  std::shared_ptr<CVPromise>                  closed
) noexcept(false)
   : server_(server)
   , web_browser_(web_browser)
   , stream_(std::move(stream))
   , closed_(std::move(closed)) {}

Server::EFBWebSocket::~EFBWebSocket() noexcept {
   (void)std::fputs("Session closed\n", stdout);

   CancelPendingDialogs();

   try {
      if (web_browser_) {
         server_.Dispatch([&server = server_, id = my_id_]() {
            server.UnsetMessageHandler(id);
         });
      } else {
         server_.Dispatch([&server = server_, my_id = my_id_]() {
            server.UnsetMessageHandler(my_id);
            server.efb_connected_ = !server.efb_sockets_.Empty();

            for (auto const& [id, handler] : server.message_handlers_) {
               handler(my_id, ws::msg::EFBState{.state_ = server.efb_connected_});
            }
         });
      }
   } catch (std::exception const& error) {
      (void)std::fputs("WebSocket cleanup error: ", stderr);
      (void)std::fputs(error.what(), stderr);
      (void)std::fputs("\n", stderr);
   } catch (...) {
      (void)std::fputs("WebSocket cleanup error: unknown failure\n", stderr);
   }

   try {
      Stop();
   } catch (QueueStopped const& error) {
      (void)std::fputs("WebSocket stop skipped: ", stderr);
      (void)std::fputs(error.what(), stderr);
      (void)std::fputs("\n", stderr);
   } catch (std::exception const& error) {
      (void)std::fputs("WebSocket stop error: ", stderr);
      (void)std::fputs(error.what(), stderr);
      (void)std::fputs("\n", stderr);
   } catch (...) {
      (void)std::fputs("WebSocket stop error: unknown failure\n", stderr);
   }

   NotifyClosed();
}

void
Server::EFBWebSocket::NotifyClosed() noexcept {
   if (closed_) {
      closed_->Notify();
   }
}

void
Server::EFBWebSocket::Stop() noexcept(false) {
   CancelPendingDialogs();
   stream_->Stop();
}

void
Server::EFBWebSocket::CancelPendingDialogs() noexcept {
   pending_dialogs_.CancelAll();
}

void
Server::EFBWebSocket::UnregisterPendingDialog(
  std::shared_ptr<dialog::Cancellation> const& cancellation
) noexcept {
   pending_dialogs_.Remove(cancellation);
}

void
Server::EFBWebSocket::VDispatchMessage(std::size_t id, ws::Message&& message) noexcept(false) {
   server_.Dispatch([self = shared_from_this(), id, message = std::move(message)]() mutable {
      self->VSendMessage(id, std::move(message));
   });
}

void
Server::EFBWebSocket::VSendMessage(std::size_t id, ws::Message&& message) noexcept(false) {
   if (!stream_->Stopped()) {
      if (std::holds_alternative<ws::msg::GetEFBState>(message)) {
         server_.Dispatch([self = shared_from_this(), id = id]() {
            if (
              auto const message_handler = self->server_.message_handlers_.find(id);
              message_handler != self->server_.message_handlers_.end()
            ) {
               message_handler->second(
                 1, ws::msg::EFBState{.state_ = self->server_.efb_connected_}
               );
            }
         });
      } else if (std::holds_alternative<ws::msg::GetServerState>(message)) {
         server_.Dispatch([self = shared_from_this(), id = id]() {
            if (
              auto const message_handler = self->server_.message_handlers_.find(id);
              message_handler != self->server_.message_handlers_.end()
            ) {
               message_handler->second(1, ws::msg::ServerState{.state_ = self->server_.running_});
            }
         });
      } else {
         auto completion{QueueMessage(id, std::move(message))
                           .Catch([self = shared_from_this()](std::exception_ptr const& error) {
                              self->HandleSendFailure(error);
                           })};

         std::move(completion).Detach();
      }
   }
}

Promise<void>
Server::EFBWebSocket::QueueMessage(std::size_t id, ws::Message&& message) noexcept(false) {
   return Promise{
     [self = shared_from_this(), id, message = std::move(message)]() mutable -> Promise<void> {
        auto const serialized = js::Stringify(
          ws::Proxy{
            .id_      = !self->web_browser_ && id == self->my_id_ ? 0 : id,
            .content_ = std::move(message)
          }
        );

        co_await self->stream_->WriteText(serialized);
     }
   };
}

void
Server::EFBWebSocket::HandleSendFailure(std::exception_ptr error) noexcept(false) {
   if (stream_->Stopped()) {
      return;
   }

   try {
      std::rethrow_exception(error);
   } catch (std::exception const& exception) {
      std::cerr << "WebSocket write queue error: " << exception.what() << std::endl;
   } catch (...) {
      std::cerr << "WebSocket write queue error: unknown failure" << std::endl;
   }

   Stop();
}

Promise<void>
Server::EFBWebSocket::SendFile(
  std::shared_ptr<EFBWebSocket> self,
  std::size_t                   requester,
  std::size_t                   file_id,
  std::string                   file_data
) noexcept(false) {
   static constexpr std::size_t CHUNK_KIB_SIZE{100};
   static constexpr std::size_t BYTES_PER_KIB{1024};
   static constexpr std::size_t CHUNK_SIZE{CHUNK_KIB_SIZE * BYTES_PER_KIB};
   auto const                   blob_count{(file_data.size() + CHUNK_SIZE - 1) / CHUNK_SIZE};

   co_await self->QueueMessage(
     requester, ws::msg::GetFileResponse{.id_ = file_id, .num_blobs_ = blob_count}
   );

   for (std::size_t offset = 0; offset < file_data.size(); offset += CHUNK_SIZE) {
      auto const size  = std::min(file_data.size() - offset, CHUNK_SIZE);
      auto const chunk = std::span<char const>{file_data}.subspan(offset, size);

      co_await self->QueueMessage(
        1,
        ws::msg::FileBlob{
          .file_id_ = file_id,
          .id_      = offset / CHUNK_SIZE,
          .data_    = std::string{chunk.begin(), chunk.end()}
        }
      );
   }
}

void
Server::EFBWebSocket::Start() noexcept(false) {
   if (!server_.want_run_) {
      Stop();
      return;
   }

   my_id_ = std::bit_cast<std::size_t>(this);

   server_.Dispatch([self = shared_from_this()]() {
      self->VSendMessage(1, ws::msg::HelloWorld{.type_ = "Server"});

      self->server_.SetMessageHandler(
        self->my_id_, {[self = self->weak_from_this()](std::size_t id, ws::Message message) {
           auto const ptr = self.lock();
           if (ptr) {
              ptr->VDispatchMessage(id, std::move(message));
           }
        }}
      );

      self->SendInitialMessages();
   });

   Promise task{[self = shared_from_this()] {
      return ReadLoop(std::move(self));
   }};
   std::move(task).Detach();
}

void
Server::EFBWebSocket::SendInitialMessages() noexcept(false) {
   if (web_browser_) {
      VSendMessage(1, ws::msg::SetId{.id_ = my_id_});
      VSendMessage(1, ws::msg::EFBState{.state_ = server_.efb_connected_});

      return;
   }

   server_.efb_connected_ = true;
   if (server_.main_.HasLang()) {
      VSendMessage(
        1,
        ws::msg::lang::GetLangResponse{
          .id_ = 0, .result_ = server_.main_.GetLang(), .date_ = server_.main_.GetLangDate()
        }
      );
   }

   VSendMessage(1, ws::msg::GetRecords{});

   constexpr double MIN_VALID_LATITUDE{-500.0};
   for (auto const& [id, handler] : server_.message_handlers_) {
      handler(1, ws::msg::EFBState{.state_ = true});

      if (handler.lat_ > MIN_VALID_LATITUDE) {
         VSendMessage(id, ws::msg::GetFacilities{.lat_ = handler.lat_, .lon_ = handler.lon_});
      }
   }
}

Promise<void>
Server::EFBWebSocket::ReadLoop(std::shared_ptr<EFBWebSocket> self) noexcept(false) {
   try {
      while (!self->stream_->Stopped() && self->server_.want_run_) {
         auto message = co_await self->stream_->Read();
         if (!message) {
            break;
         }

         self->OnMessage(std::move(*message));
      }
   } catch (std::exception const& error) {
      if (!self->stream_->Stopped()) {
         std::cerr << "WebSocket read error: " << error.what() << std::endl;
      }
   }

   self->Stop();
   self->NotifyClosed();
   try {
      self->server_.Dispatch([self] {
         if (self->web_browser_) {
            std::erase(self->server_.web_sockets_, self);
         } else {
            self->server_.efb_sockets_.Remove(self->my_id_);
         }
      });
   } catch (QueueStopped const&) {
      // Server dispatch queue is stopping; there is nothing left to clean up.
      co_return;
   }
}

void
Server::EFBWebSocket::OnMessage(std::string data) noexcept(false) {
   try {
      auto message = js::Parse<ws::Proxy>(data);

      if (std::holds_alternative<ws::msg::settings::SyncSettings>(message.content_)) {
         server_.HandleSyncSettings(my_id_, std::move(message.content_));
      } else if (std::holds_alternative<ws::msg::lang::GetLang>(message.content_)) {
         server_.HandleGetLang(my_id_, std::move(message.content_));
      } else if (std::holds_alternative<ws::msg::lang::WatchLang>(message.content_)) {
         server_.HandleWatchLang(my_id_, std::move(message.content_));
      } else if (std::holds_alternative<ws::msg::lang::SetLang>(message.content_)) {
         server_.HandleSetLang(std::move(message.content_));
      } else if (std::holds_alternative<ws::msg::lang::GetLangResponse>(message.content_)) {
         assert(message.id_ == 1);
         auto const& response = std::get<ws::msg::lang::GetLangResponse>(message.content_);
         server_.HandleSetLang(
           ws::msg::lang::SetLang{.value_ = response.result_, .date_ = response.date_}
         );
      } else if (std::holds_alternative<ws::msg::GetEFBState>(message.content_)) {
         assert(message.id_ != 2);
         assert(message.id_ != 1);
         server_.Dispatch([self = shared_from_this(), id = my_id_]() {
            self->VSendMessage(id, ws::msg::EFBState{.state_ = self->server_.efb_connected_});
         });
      } else if (std::holds_alternative<ws::msg::GetServerState>(message.content_)) {
         assert(false);
      } else {
         HandleDirectMessage(std::move(message));
      }
   } catch (std::exception const& e) {
      std::cerr << "Message parsing error: " << e.what() << std::endl;
   }
}

void
Server::EFBWebSocket::HandleDirectMessage(ws::Proxy message) noexcept(false) {
   if (std::holds_alternative<ws::msg::FileExists>(message.content_)) {
      assert(message.id_ == 1);
      auto const& msg = std::get<ws::msg::FileExists>(message.content_);
      VDispatchMessage(
        message.id_,
        ws::msg::FileExistsResponse{
          .id_ = msg.id_, .result_ = std::filesystem::is_regular_file(msg.path_)
        }
      );
      return;
   }

   if (std::holds_alternative<ws::msg::OpenFile>(message.content_)) {
      assert(message.id_ == 1);
      HandleOpenFile(std::move(message));
      return;
   }

   if (std::holds_alternative<ws::msg::GetFile>(message.content_)) {
      assert(message.id_ == 1);
      HandleGetFile(std::move(message));
      return;
   }

   if (std::holds_alternative<ws::msg::SaveFile>(message.content_)) {
      assert(message.id_ == 1);
      HandleSaveFile(std::move(message));
      return;
   }

   HandleRoutedMessage(std::move(message));
}

void
Server::EFBWebSocket::HandleOpenFile(ws::Proxy message) noexcept(false) {
   auto const& msg          = std::get<ws::msg::OpenFile>(message.content_);
   auto        cancellation = std::make_shared<dialog::Cancellation>();
   pending_dialogs_.Add(cancellation);

   dialog::OpenFile(msg.path_, msg.filters_, cancellation)
     .Then([self           = shared_from_this(),
            id             = message.id_,
            req_id         = msg.id_,
            cancellation](std::string const& path) {
        self->UnregisterPendingDialog(cancellation);

        if (!self->stream_->Stopped()) {
           self->SendFileResponse(id, ws::msg::OpenFileResponse{.id_ = req_id, .result_ = path});
        }
     })
     .Catch([self = shared_from_this(), id = message.id_, req_id = msg.id_, cancellation](
              std::exception_ptr const& exception
            ) {
        self->UnregisterPendingDialog(cancellation);
        LogDialogFailure(exception, "WebSocket open-file dialog error: ");

        if (!self->stream_->Stopped()) {
           self->SendFileResponse(id, ws::msg::OpenFileResponse{.id_ = req_id, .result_ = {}});
        }
     })
     .Detach();
}

void
Server::EFBWebSocket::HandleSaveFile(ws::Proxy message) noexcept(false) {
   auto const& msg          = std::get<ws::msg::SaveFile>(message.content_);
   auto        cancellation = std::make_shared<dialog::Cancellation>();
   pending_dialogs_.Add(cancellation);

   dialog::SaveFile(msg.name_, msg.filters_, cancellation)
     .Then([self           = shared_from_this(),
            id             = message.id_,
            req_id         = msg.id_,
            content        = msg.content_,
            cancellation](std::string const& path) {
        self->UnregisterPendingDialog(cancellation);

        if (self->stream_->Stopped()) {
           return;
        }

        self->SendFileResponse(
          id, ws::msg::SaveFileResponse{.id_ = req_id, .result_ = WriteSavedFile(path, content)}
        );
     })
     .Catch([self = shared_from_this(), id = message.id_, req_id = msg.id_, cancellation](
              std::exception_ptr const& exception
            ) {
        self->UnregisterPendingDialog(cancellation);
        LogDialogFailure(exception, "WebSocket save-file dialog error: ");

        if (!self->stream_->Stopped()) {
           self->SendFileResponse(id, ws::msg::SaveFileResponse{.id_ = req_id, .result_ = {}});
        }
     })
     .Detach();
}

void
Server::EFBWebSocket::SendFileResponse(std::size_t id, ws::Message&& response) noexcept(false) {
   try {
      auto response_ptr = std::make_shared<ws::Message>(std::move(response));
      server_.Dispatch(
        [self = shared_from_this(), id, response = std::move(response_ptr)]() {
           self->VSendMessage(id, std::move(*response));
        }
      );
   } catch (QueueStopped const& error) {
      (void)std::fputs("WebSocket file response skipped: ", stderr);
      (void)std::fputs(error.what(), stderr);
      (void)std::fputs("\n", stderr);
   } catch (std::exception const& error) {
      (void)std::fputs("WebSocket file response error: ", stderr);
      (void)std::fputs(error.what(), stderr);
      (void)std::fputs("\n", stderr);
   }
}

void
Server::EFBWebSocket::HandleGetFile(ws::Proxy message) noexcept(false) {
   auto const& msg      = std::get<ws::msg::GetFile>(message.content_);
   auto        transfer = Promise{[self      = shared_from_this(),
                                   requester = message.id_,
                                   file_id   = msg.id_,
                                   file_data = Base64Open(msg.path_)]() mutable {
      return SendFile(std::move(self), requester, file_id, std::move(file_data));
   }};
   auto        completion =
     std::move(transfer).Catch([self = shared_from_this()](std::exception_ptr const& error) {
        self->HandleSendFailure(error);
     });
   std::move(completion).Detach();
}

void
Server::EFBWebSocket::HandleRoutedMessage(ws::Proxy message) noexcept(false) {
   assert(message.id_ != 2);

   if (!web_browser_ && std::holds_alternative<ws::msg::PdfProcessed>(message.content_)) {
      HandlePdfProcessed(std::get<ws::msg::PdfProcessed>(message.content_).id_);

      return;
   }

   if (message.id_ == 0) {
      server_.Dispatch([&server = server_, my_id = my_id_, message = std::move(message)]() mutable {
         server.efb_sockets_.Send(my_id, std::move(message.content_));
      });

      return;
   }

   if (message.id_ == 1) {
      HandleBroadcast(std::move(message));

      return;
   }

   HandleTargetedMessage(std::move(message));
}

void
Server::EFBWebSocket::HandlePdfProcessed(std::size_t token) noexcept(false) {
   server_.Dispatch([&server = server_, my_id = my_id_, token]() {
      if (auto const requester = server.efb_sockets_.Processed(my_id, token)) {
         if (
           auto const handler = server.message_handlers_.find(*requester);
           handler != server.message_handlers_.end()
         ) {
            handler->second(my_id, ws::msg::PdfProcessed{.id_ = *requester});
         }
      }
   });
}

void
Server::EFBWebSocket::HandleBroadcast(ws::Proxy message) noexcept(false) {
   server_.Dispatch([&server = server_, my_id = my_id_, message = std::move(message)]() {
      for (auto const message_handler : server.message_handlers_) {
         if (message_handler.first != my_id) {
            message_handler.second(my_id, message.content_);
         }
      }
   });
}

void
Server::EFBWebSocket::HandleTargetedMessage(ws::Proxy message) noexcept(false) {
   server_.Dispatch([&server = server_, my_id = my_id_, message = std::move(message)]() {
      if (
        auto const message_handler = server.message_handlers_.find(message.id_);
        message_handler != server.message_handlers_.end()
      ) {
         message_handler->second(my_id, std::move(message.content_));
      }
   });
}
