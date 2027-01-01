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

#include "Version.h"

#include <string_view>

// The version macros live in Version.h so rc.exe and C++ share one definition.
namespace vfrnav {

namespace detail {
/** @brief Version literal including the resource compiler's trailing terminator. */
inline constexpr std::string_view VERSION_LITERAL{VER_FILEVERSION_STR};
}  // namespace detail

/** @brief Application version shared by the binaries and the UI. */
inline constexpr std::string_view APP_VERSION{
  detail::VERSION_LITERAL.substr(0, detail::VERSION_LITERAL.find('\0'))
};

}  // namespace vfrnav
