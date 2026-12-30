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

#include "Server.h"

#include <jspronet/server/Server.h>

#include "Resources.h"
#include "Exceptions.h"

#include <windows/Lock.h>
#include <json/json.h>
#include <promise/promise.h>
#include <libloaderapi.h>
#include <promise/promise.h>
#include <shellapi.h>
#include <synchapi.h>
#include <webview/webview.h>

#include <ShObjIdl_core.h>
#include <WinUser.h>
#include <dwmapi.h>
#include <errhandlingapi.h>
#include <intsafe.h>
#include <minwindef.h>
#include <windef.h>
#include <winnt.h>
#include <winreg.h>
#include <winuser.h>

template <class TYPE>
Resolvers<TYPE>::~Resolvers() noexcept {
   try {
      RejectAll();
   } catch (...) {
   }
}

template <class TYPE>
void
Resolvers<TYPE>::RejectAll() noexcept(false) {
   Resolvers::Vector resolvers{};
   std::swap(*this, resolvers);

   for (auto const& [_, reject] : resolvers) {
      reject->template Apply<AppStopping>();
   }
}
