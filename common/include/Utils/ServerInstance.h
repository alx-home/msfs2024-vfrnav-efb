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

#include <Windows.h>

#include <string_view>

// Identity and messages shared by the server's tray window and the programs that control it.
/** @brief Single-instance mutex name held by the server. */
inline constexpr std::string_view SERVER_MUTEX_NAME{"MSFS_VFR_NAV_SERVER"};
/** @brief Window class of the server tray window. */
inline constexpr char const* SERVER_WINDOW_CLASS{"system_tray"};
/** @brief Title and tooltip of the server tray window. */
inline constexpr char const* SERVER_WINDOW_TITLE{"MSFS2024 VFRNav' Server"};
/** @brief Executable name of the server process. */
inline constexpr wchar_t const* SERVER_PROCESS_NAME{L"msfs2024-vfrnav_server.exe"};

// Window message IDs shared by the tray window and the single-instance forwarder.
/** @brief Window message ID reserved for the tray window. */
inline constexpr unsigned int WM_SYSTEM_TRAY   = WM_APP + 1;
/** @brief Forward request to open the server settings window. */
inline constexpr unsigned int WM_OPEN_SETTINGS = WM_SYSTEM_TRAY + 1;
/** @brief Forward request to open the in-sim EFB. */
inline constexpr unsigned int WM_OPEN_EFB      = WM_OPEN_SETTINGS + 1;
/** @brief Forward request to open the web EFB. */
inline constexpr unsigned int WM_OPEN_WEB      = WM_OPEN_EFB + 1;
/** @brief Request the running server to terminate. */
inline constexpr unsigned int WM_CLOSE_SERVER  = WM_OPEN_WEB + 1;
