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

#include "HttpConnection.h"
#include "HttpSession.h"

#include <iostream>
#include <string_view>
#include <utility>

namespace {

/** @brief Split an origin-form request target into its path and alive query flag. */
std::pair<std::string, bool>
ParseTarget(std::string_view target) {
   auto path_target = target;

   if (auto const scheme = target.find("://"); scheme != std::string_view::npos) {
      auto const authority = scheme + 3;
      auto const path      = target.find_first_of("/?", authority);

      if (path == std::string_view::npos) {
         return {"/", false};
      }

      path_target = target.substr(path);
   }

   auto const query_start = path_target.find('?');
   auto const path        = path_target.substr(0, query_start);
   bool       alive       = false;

   if (query_start != std::string_view::npos) {
      auto query = path_target.substr(query_start + 1);

      while (!query.empty()) {
         auto const separator = query.find('&');
         auto const parameter = query.substr(0, separator);
         if (parameter.substr(0, parameter.find('=')) == "alive") {
            alive = true;
         }

         if (separator == std::string_view::npos) {
            break;
         }

         query.remove_prefix(separator + 1);
      }
   }

   return {std::string{path}, alive};
}

}  // namespace

HttpConnection::HttpConnection(
  Server&                                 server,
  std::shared_ptr<transport::AsyncSocket> socket,
  transport::HttpRequest                  request
)
   : server_{server}
   , socket_{std::move(socket)}
   , request_{std::move(request)} {}

void
HttpConnection::Start() {
   if (request_.upgrade_) {
      try {
         auto websocket =
           std::make_shared<Server::WebSocket>(server_, std::move(request_), socket_);
         socket_.reset();
         websocket->Start();
      } catch (std::exception const& error) {
         std::cerr << "WebSocket upgrade error: " << error.what() << std::endl;

         if (socket_) {
            socket_->Stop();
         }
      }
      return;
   }

   WPromise task{[self = shared_from_this()] { return Run(std::move(self)); }};
   std::move(task).Detach();
}

Promise<void>
HttpConnection::Run(std::shared_ptr<HttpConnection> self) {
   try {
      auto const [path, alive] = ParseTarget(self->request_.target_);
      auto const response      = HttpSession::Respond(self->request_, path, alive);

      co_await self->socket_->Write(response);
   } catch (std::exception const& error) {
      std::cerr << "HTTP connection error: " << error.what() << std::endl;
   }

   self->socket_->Stop();
}
