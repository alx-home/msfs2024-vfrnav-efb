/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright © 2026 Alexandre GARCIN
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

#include "Messages/Messages.h"
#include "../Server.h"

#include <iostream>

Server::WebSocket::WebSocket(
  Server&                                 server,
  transport::HttpRequest                  request,
  std::shared_ptr<transport::AsyncSocket> socket
)
   : server_(server)
   , request_(std::move(request))
   , socket_(std::move(socket)) {}

void
Server::WebSocket::Start() {
   WPromise task{[self = shared_from_this()] { return Run(std::move(self)); }};
   std::move(task).Detach();
}

Promise<void>
Server::WebSocket::Run(std::shared_ptr<WebSocket> self) {
   try {
      if (!self->server_.want_run_) {
         self->socket_->Stop();
         co_return;
      }

      auto stream =
        co_await transport::WebSocketStream::Accept(self->socket_, std::move(self->request_));
      if (auto data = co_await stream->Read()) {
         auto message = js::Parse<ws::Message>(*data);
         auto hello   = std::get_if<ws::msg::HelloWorld>(&message);
         if (!hello) {
            throw std::runtime_error("Unexpected message before WebSocket identification");
         }

         if (*hello->type_ != "EFB" && *hello->type_ != "Web") {
            throw std::runtime_error("Unknown WebSocket client type");
         }

         self->Promote(std::move(stream), *hello->type_ == "Web");
         self->socket_.reset();
         co_return;
      }
   } catch (std::exception const& error) {
      std::cerr << "WebSocket handshake/read error: " << error.what() << std::endl;
   }

   self->socket_->Stop();
}

void
Server::WebSocket::Promote(std::shared_ptr<transport::WebSocketStream> stream, bool browser) {
   (void)server_.Dispatch(
     [self = shared_from_this(), stream = std::move(stream), browser]() mutable {
        auto socket = std::make_shared<EFBWebSocket>(self->server_, std::move(stream), browser);

        if (browser) {
           self->server_.web_sockets_.push_back(socket);
        } else {
           self->server_.efb_sockets_.Add(std::bit_cast<std::size_t>(socket.get()), socket);
        }

        socket->Start();
     }
   );
}

Server::WebSocket::~WebSocket() {
   if (socket_) {
      socket_->Stop();
   }
}
