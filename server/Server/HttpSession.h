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

#include <promise-http/HttpRequestParser.h>

#include <string>
#include <string_view>

class HttpSession {
public:
   /** @brief Build the HTTP response for an application request.
    *
    * @param request Parsed request.
    * @param path Decoded request path.
    * @param alive Whether the query contains the alive parameter.
    *
    * @return Serialized HTTP response.
    */
   [[nodiscard]] static std::string
   Respond(transport::HttpRequest const& request, std::string_view path, bool alive);
};
