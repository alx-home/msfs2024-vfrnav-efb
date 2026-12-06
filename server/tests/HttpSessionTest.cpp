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

#include "AppResources.h"
#include "Server/HttpSession.h"

#include <catch2/catch_test_macros.hpp>
#include <span>
#include <string>

namespace {
std::string const index_content = "<html>index</html>";
std::string const script_content{"a\0b", 3};
}

AppResources const EFB_RESOURCES{
  {"index.html", std::as_bytes(std::span{index_content})},
  {"app.js", std::as_bytes(std::span{script_content})},
};

TEST_CASE("HTTP session builds application responses through the native transport", "[transport]") {
   transport::HttpRequest request;
   request.method_ = "GET";

   REQUIRE(
     HttpSession::Respond(request, "/", true)
     == "HTTP/1.1 200 OK\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: 0\r\n\r\n"
   );
   REQUIRE(
     HttpSession::Respond(request, "/", false)
     == "HTTP/1.1 200 OK\r\nAccess-Control-Allow-Origin: *\r\n"
        "Content-Type: text/html\r\nContent-Length: 18\r\n\r\n<html>index</html>"
   );
   REQUIRE(
     HttpSession::Respond(request, "/app.js", false)
     == "HTTP/1.1 200 OK\r\nAccess-Control-Allow-Origin: *\r\n"
        "Content-Type: text/javascript\r\nContent-Length: 3\r\n\r\n" + script_content
   );
   REQUIRE(
     HttpSession::Respond(request, "/missing", false)
     == "HTTP/1.1 404 Not Found\r\nContent-Type: text/plain\r\n"
        "Content-Length: 9\r\n\r\nNot Found"
   );
   request.method_ = "POST";
   REQUIRE(
     HttpSession::Respond(request, "/", false)
     == "HTTP/1.1 405 Method Not Allowed\r\nContent-Type: text/plain\r\n"
        "Content-Length: 18\r\n\r\nMethod Not Allowed"
   );
}
