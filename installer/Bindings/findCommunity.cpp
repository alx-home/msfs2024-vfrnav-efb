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

#include "main.h"

#include "Utils/FindMSFS.h"
#include <filesystem>

std::string
FindCommunity() {
   if (
     std::string const steam =
       ReplaceEnv(R"(%AppData%\Microsoft Flight Simulator 2024\Packages\Community)");
     std::filesystem::exists(steam)
   ) {
      return steam + "\\alexhome-msfs2024-vfrnav";
   }

   if (
     std::string const msStore = ReplaceEnv(
       R"(%LocalAppData%\Packages\Microsoft.Limitless_8wekyb3d8bbwe\LocalCache\Packages\Community)"
     );
     std::filesystem::exists(msStore)
   ) {
      return msStore + R"(\alexhome-msfs2024-vfrnav)";
   }

   return "";
}

Promise<std::string>
Main::FindCommunity() noexcept(false) {
   co_return ::FindCommunity();
}

Promise<std::string>
Main::FindMSFS() noexcept(false) {
   co_return ::FindMSFS();
}
