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

#include "Resources.h"

#include <span>
#include <string>
#include <unordered_map>

/** @brief Type alias. */
using AppResources = std::unordered_map<std::string, std::span<const std::byte>>;

#ifndef WATCH_MODE
/** @brief MAIN_WINDOW_RESOURCES declaration. */
extern AppResources const MAIN_WINDOW_RESOURCES;
/** @brief TASKBAR_WINDOW_RESOURCES declaration. */
extern AppResources const TASKBAR_WINDOW_RESOURCES;
/** @brief TASKBAR_TOOLTIP_WINDOW_RESOURCES declaration. */
extern AppResources const TASKBAR_TOOLTIP_WINDOW_RESOURCES;
/** @brief EFB_RESOURCES declaration. */
extern AppResources const EFB_RESOURCES;
#endif
