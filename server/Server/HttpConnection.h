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

#pragma once

#include "Server.h"
#include <promise-http/HttpRequestParser.h>

#include <memory>

class HttpConnection : public std::enable_shared_from_this<HttpConnection> {
public:
   /** @brief Adopt a parsed request and its asynchronous socket.
    *
    * @param server Application server that owns the connection.
    * @param socket Accepted socket.
    * @param request Completed HTTP request.
    */
   HttpConnection(
     Server&                                 server,
     std::shared_ptr<transport::AsyncSocket> socket,
     transport::HttpRequest                  request
   );

   /** @brief Dispatch the completed request. */
   void Start();

private:
   /** @brief Handle an ordinary HTTP request and close it after sending the response. */
   static Promise<void> Run(std::shared_ptr<HttpConnection> self);

   Server&                                 server_;
   std::shared_ptr<transport::AsyncSocket> socket_;
   transport::HttpRequest                  request_;
};
