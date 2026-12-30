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
#include "TestRegistration.h"
#include <cstdlib>
#include <array>
#include <span>
#include <string>
#include <string_view>
#include <utility>

namespace {
constexpr std::string_view INDEX_CONTENT{"<html>index</html>"};
constexpr std::string_view SCRIPT_CONTENT{"a\0b", 3};
constexpr std::string_view STYLE_CONTENT{"body { color: red; }"};

/**
 * @brief Strip the `Date` header so an exact-byte assertion does not depend on the clock.
 *
 * `HttpResponse::Serialize` writes a `Date` on every response because RFC 9110 6.6.1 requires one;
 * the value changes every second, so tests that pin every other byte remove it first.
 */
std::string
WithoutDate(std::string serialized) {
   auto const at = serialized.find("Date: ");
   if (at == std::string::npos) {
      return serialized;
   }

   auto const end = serialized.find("\r\n", at);
   if (end == std::string::npos) {
      return serialized;
   }

   serialized.erase(at, end + 2 - at);
   return serialized;
}

/** @brief Build a routed request; the session only reads method and target. */
transport::Server::Request
MakeRequest(transport::Method method, std::string target) {
   transport::HttpRequest request{};
   request.method_ = method;
   request.target_ = std::move(target);

   return transport::Server::Request{std::move(request), nullptr, 0};
}

/** @brief Serialize a liveness probe without its clock-dependent Date header. */
std::string
LivenessResponse() {
   return WithoutDate(
     HttpSession::Respond(MakeRequest(transport::Method::GET, "/?alive")).Serialize()
   );
}

AppResources
MakeResources() noexcept {
   try {
      AppResources resources{};
      resources.emplace("index.html", std::as_bytes(std::span{INDEX_CONTENT}));
      resources.emplace("app.js", std::as_bytes(std::span{SCRIPT_CONTENT}));
      resources.emplace("style.css", std::as_bytes(std::span{STYLE_CONTENT}));
      return resources;
   } catch (...) {
      std::abort();
   }
}
}  // namespace

AppResources const EFB_RESOURCES = MakeResources();

namespace {
void
HttpSessionTest1() {
   using transport::Method;

   REQUIRE(
     WithoutDate(HttpSession::Respond(MakeRequest(Method::GET, "/?alive")).Serialize())
     == "HTTP/1.1 200 OK\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: 0\r\n\r\n"
   );
   REQUIRE(
     WithoutDate(HttpSession::Respond(MakeRequest(Method::GET, "/")).Serialize())
     == "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\n"
        "Access-Control-Allow-Origin: *\r\nContent-Length: 18\r\n\r\n<html>index</html>"
   );
   REQUIRE(
     WithoutDate(HttpSession::Respond(MakeRequest(Method::GET, "/app.js")).Serialize())
     == "HTTP/1.1 200 OK\r\nContent-Type: text/javascript; charset=utf-8\r\n"
        "Access-Control-Allow-Origin: *\r\nContent-Length: 3\r\n\r\n"
          + std::string{SCRIPT_CONTENT}
   );
   REQUIRE(
     WithoutDate(HttpSession::Respond(MakeRequest(Method::GET, "/style.css")).Serialize())
     == "HTTP/1.1 200 OK\r\nContent-Type: text/css; charset=utf-8\r\n"
        "Access-Control-Allow-Origin: *\r\nContent-Length: 20\r\n\r\n"
          + std::string{STYLE_CONTENT}
   );
   REQUIRE(
     WithoutDate(HttpSession::Respond(MakeRequest(Method::GET, "/missing")).Serialize())
     == "HTTP/1.1 404 Not Found\r\nContent-Type: text/plain; charset=utf-8\r\n"
        "Content-Length: 9\r\n\r\nNot Found"
   );

   // The router answers a known path with the wrong method with a compliant 405: the Allow header
   // lists the methods registered for that path.
   REQUIRE(
     WithoutDate(HttpSession::Respond(MakeRequest(Method::POST, "/")).Serialize())
     == "HTTP/1.1 405 Method Not Allowed\r\nContent-Type: text/plain; charset=utf-8\r\n"
        "Allow: GET\r\nContent-Length: 18\r\n\r\nMethod Not Allowed"
   );

   // HEAD falls back to the matching GET route; the server strips the body before sending it.
   auto const head = HttpSession::Respond(MakeRequest(Method::HEAD, "/app.js"));
   REQUIRE(head.status_ == transport::Status::OK);
   REQUIRE(head.Serialize().find("Content-Type: text/javascript") != std::string::npos);
}
}  // namespace

test_support::Registrar<&HttpSessionTest1> const HTTP_SESSION_TEST1_REGISTRAR{
  "server/tests/HttpSessionTest.cpp",
  88,
  "HTTP session builds application responses through the JSProNet router",
  "[transport]"
};

namespace {
void
HttpSessionTest2() {
   using transport::Method;

   auto const index = WithoutDate(HttpSession::Respond(MakeRequest(Method::GET, "/")).Serialize());
   REQUIRE(index.find("<html>index</html>") != std::string::npos);
   REQUIRE(LivenessResponse().find("Content-Length: 0") != std::string::npos);

   // Any form of the `alive` parameter triggers the liveness probe: no value, a value, or after
   // another parameter, and percent-encoded names are decoded by JSProNet's query parser.
   std::array<char const*, 4> const targets{"/?alive", "/?alive=1", "/?other=1&alive", "/?al%69ve"};
   for (auto const* target : targets) {
      INFO(target);
      REQUIRE(
        WithoutDate(HttpSession::Respond(MakeRequest(Method::GET, target)).Serialize())
        == LivenessResponse()
      );
   }
   REQUIRE(
     WithoutDate(HttpSession::Respond(MakeRequest(Method::GET, "/?other=1")).Serialize()) == index
   );

   // Absolute-form targets carry an authority that must be stripped before routing.
   REQUIRE(
     WithoutDate(
       HttpSession::Respond(MakeRequest(Method::GET, "http://localhost:8080/")).Serialize()
     )
     == index
   );
   REQUIRE(
     HttpSession::Respond(MakeRequest(Method::GET, "http://localhost:8080/app.js"))
       .Serialize()
       .find("Content-Type: text/javascript")
     != std::string::npos
   );
   REQUIRE(
     WithoutDate(
       HttpSession::Respond(MakeRequest(Method::GET, "http://localhost:8080")).Serialize()
     )
     == index
   );
   REQUIRE(
     WithoutDate(
       HttpSession::Respond(MakeRequest(Method::GET, "http://localhost:8080/?alive")).Serialize()
     )
     == LivenessResponse()
   );

   // A scheme-like sequence inside the query is part of the query, not an absolute-form authority.
   REQUIRE(
     WithoutDate(
       HttpSession::Respond(MakeRequest(Method::GET, "/?next=http://example.com")).Serialize()
     )
     == index
   );

   // A path with the query string still serves the resource it names.
   REQUIRE(
     HttpSession::Respond(MakeRequest(Method::GET, "/app.js?alive"))
       .Serialize()
       .find("Content-Type: text/javascript")
     != std::string::npos
   );

   REQUIRE(
     HttpSession::Respond(MakeRequest(Method::GET, "app.js")).status_
     == transport::Status::NOT_FOUND
   );
}
}  // namespace

test_support::Registrar<&HttpSessionTest2> const HTTP_SESSION_TEST2_REGISTRAR{
  "server/tests/HttpSessionTest.cpp",
  132,
  "The router decodes query strings and absolute-form targets",
  "[transport]"
};
