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

#pragma once

#include <Windows.h>
#include <SimConnect.h>

/** @brief Request declaration. */
class Request {
public:
   Request()                          = default;
   virtual ~Request()                 = default;
   Request(Request const&)            = delete;
   Request& operator=(Request const&) = delete;
   Request(Request&&)                 = delete;
   Request& operator=(Request&&)      = delete;

   /** @brief Handle declaration. */
   virtual void Handle(SIMCONNECT_RECV_SIMOBJECT_DATA const& data) = 0;
};
