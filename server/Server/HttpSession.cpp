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

#include <jspronet/http/Router.h>
#include <jspronet/http/StaticFiles.h>

#include <string>
#include <string_view>
#include <utility>

namespace {

#ifndef WATCH_MODE
/** @brief Look up one embedded web resource as raw bytes. */
std::string_view
LookupResource(std::string_view path) {
   auto const resource = EFB_RESOURCES.find(std::string{path});
   if (resource == EFB_RESOURCES.end()) {
      return {};
   }

   auto const bytes = resource->second;
   return {
     reinterpret_cast<char const*>(  // NOLINT(cppcoreguidelines-pro-type-reinterpret-cast)
       bytes.data()
     ),
     bytes.size()
   };
}

/** @brief Serve one embedded web resource with the MIME type of its extension. */
transport::HttpResponse
Resource(std::string_view path) {
   static auto const SERVE{transport::StaticFiles(
     LookupResource,
     transport::StaticFilesConfig{
       .index_    = "index.html",
       .fallback_ = transport::SpaFallback::NONE,
     }
   )};

   auto request    = transport::HttpRequest{};
   request.target_ = std::string{path};

   auto response = SERVE(request);
   if (response.status_ == transport::Status::OK) {
      response.SetHeader("Access-Control-Allow-Origin", "*");
   }

   return response;
}
#endif

/** @brief Reduce a request target to its origin form, keeping the query string. */
std::string
OriginTarget(std::string_view target) {
   // A scheme separator only marks an absolute-form target when it precedes the first path or
   // query delimiter; a "://" inside an origin-form query is part of the query.
   auto const scheme = target.find("://");
   if (scheme != std::string_view::npos && target.find_first_of("/?") > scheme) {
      auto const authority = scheme + 3;
      auto const path      = target.find_first_of("/?", authority);

      if (path == std::string_view::npos) {
         return "/";
      }

      target = target.substr(path);
   }

   return std::string{target};
}

/** @brief Answer one static resource or, in watch mode, the dev-server placeholder. */
transport::HttpResponse
Serve(std::string_view path) {
#ifdef WATCH_MODE
   // In watch mode the page is served by the dev server, so the answer is only a placeholder and
   // must not claim a length it does not have.
   static_cast<void>(path);
   auto response                    = transport::HttpResponse{};
   response.include_content_length_ = false;
   return response;
#else
   return Resource(path);
#endif
}

/** @brief Liveness probe: a bare `200` with CORS, and deliberately no content type. */
transport::HttpResponse
Liveness() {
   auto response{transport::HttpResponse::Empty(transport::Status::OK)};
   response.AddHeader("Access-Control-Allow-Origin", "*");
   return response;
}

/** @brief Build the application route table. */
transport::Router
BuildRouter() {
   transport::Router router{};

   // The wildcard catches every static file path. It is registered before the exact root route:
   // for a given request a later GET route replaces an earlier one, so the root route below wins
   // for "/" and can answer the liveness probe.
   router.Get("/*", [](transport::Server::Request const&, transport::RouteParams const& params) {
      std::string path{"/"};
      if (auto const rest = params.Get("*")) {
         path.append(*rest);
      }

      return Serve(path);
   });

   router.Get("/", [](transport::Server::Request const& request, transport::RouteParams const&) {
      if (request.Query("alive")) {
         return Liveness();
      }

      return Serve("/");
   });

   return router;
}

/** @brief Shared request handler built from the application routes. */
transport::Server::RequestHandler const&
Handler() {
   static auto const HANDLER{BuildRouter().Handler()};
   return HANDLER;
}

}  // namespace

transport::HttpResponse
HttpSession::Respond(transport::Server::Request const& request) {
   auto target = OriginTarget(request.Target());
   if (!target.starts_with('/')) {
      return transport::HttpResponse::Text(transport::Status::NOT_FOUND, "Not Found");
   }

   // The router matches the request's own target, and absolute-form targets were reduced above, so
   // dispatch a copy carrying the origin form.
   auto raw    = request.Raw();
   raw.target_ = std::move(target);
   transport::Server::Request const routed{std::move(raw), nullptr, 0};
   return Handler()(routed);
}
