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

#include <jspronet/http/HttpResponse.h>
#include <jspronet/server/Server.h>

/** @brief HttpSession declaration. */
class HttpSession {
public:
   /** @brief Build the response for a request through the JSProNet router.
    *
    * Method dispatch, `405` with its `Allow` header, `HEAD` fallback and query decoding all come
    * from JSProNet; this only normalises absolute-form targets before routing.
    *
    * @param request Parsed request.
    *
    * @return The response to send.
    */
   [[nodiscard]] static transport::HttpResponse Respond(transport::Server::Request const& request);
};
