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

#include "HttpSession.h"
#include "AppResources.h"
#include <jspronet/HttpResponse.h>

#include <span>

std::string
HttpSession::Respond(transport::HttpRequest const& request, std::string_view path, bool alive) {
   transport::HttpResponse response;

   if (request.method_ != "GET") {
      response.status_ = "405 Method Not Allowed";
      response.headers_.emplace_back("Content-Type", "text/plain");
      response.body_ = "Method Not Allowed";
   } else if (!path.starts_with('/')) {
      response.status_ = "404 Not Found";
      response.headers_.emplace_back("Content-Type", "text/plain");
      response.body_ = "Not Found";
   } else if (path == "/" && alive) {
      response.headers_.emplace_back("Access-Control-Allow-Origin", "*");
   } else {
#ifndef WATCH_MODE
      std::string const name     = path == "/" ? "index.html" : std::string{path.substr(1)};
      auto const        resource = EFB_RESOURCES.find(name);
      if (resource != EFB_RESOURCES.end()) {
         response.body_.resize(resource->second.size());

         std::ranges::copy(
           resource->second, std::as_writable_bytes(std::span{response.body_}).begin()
         );

         auto const ext = path.substr(path.find_last_of('.') + 1);

         response.headers_.emplace_back("Access-Control-Allow-Origin", "*");
         response.headers_.emplace_back(
           "Content-Type", ext == "js" ? "text/javascript" : "text/html"
         );
      } else {
         response.status_ = "404 Not Found";
         response.headers_.emplace_back("Content-Type", "text/plain");
         response.body_ = "Not Found";
      }
#else
      response.include_content_length_ = false;
#endif
   }

   return response.Serialize();
}
