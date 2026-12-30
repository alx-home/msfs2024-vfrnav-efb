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

#include <string>
#include <vector>

namespace launch_mode {
/** @brief Configure the application to start with MSFS.
 *
 * @param clean Whether the existing registration should be removed instead.
 * @return Empty vector on success, otherwise error fragments.
 * @throws std::bad_alloc If strings or vectors cannot be allocated.
 * @throws std::regex_error If exe.xml serialization fails to compile a regular expression. */
std::vector<std::string> Startup(bool clean = false) noexcept(false);
/** @brief Configure the application to start at Windows login.
 *
 * @param clean Whether the existing registry value should be removed instead.
 * @return Empty vector on success, otherwise error fragments.
 * @throws std::bad_alloc If strings or vectors cannot be allocated. */
std::vector<std::string> Login(bool clean = false) noexcept(false);
/** @brief Remove all automatic start registrations.
 *
 * @return Empty vector on success, otherwise error fragments.
 * @throws std::bad_alloc If strings or vectors cannot be allocated.
 * @throws std::regex_error If exe.xml serialization fails to compile a regular expression. */
std::vector<std::string> Never() noexcept(false);

}  // namespace launch_mode
