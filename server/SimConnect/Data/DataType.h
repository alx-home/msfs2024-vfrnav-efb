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
#include <optional>
#include <string_view>
#include <tuple>
#include <type_traits>

namespace smc {
/** @brief Forward declaration. */
template <SIMCONNECT_DATATYPE VALUE>
struct Type {
   /** @brief VALUE_S declaration. */
   static constexpr SIMCONNECT_DATATYPE VALUE_S = VALUE;
};
/** @brief Forward declaration. */
template <SIMCONNECT_DATATYPE VALUE>
using _t = Type<VALUE>;

}  // namespace smc

namespace smc::detail {

/** @brief Forward declaration. */
template <SIMCONNECT_DATATYPE TYPE, class CLASS, class T>
struct Member {
   /** @brief Type alias. */
   using type_type      = _t<TYPE>;
   /** @brief Type alias. */
   using member_pointer = T CLASS::*;

   /** @brief Member declaration. */
   std::string_view                name_{};
   /** @brief type declaration. */
   type_type                       type_{};
   /** @brief Member declaration. */
   std::optional<std::string_view> unit_{};
   /** @brief Member declaration. */
   std::optional<DWORD>            group_id_{};
   /** @brief member declaration. */
   member_pointer                  member_{};

   /** @brief Member declaration. */
   constexpr Member(
     member_pointer                  member,
     std::string_view                name,
     type_type                       type,
     std::optional<std::string_view> unit     = std::nullopt,
     std::optional<DWORD>            group_id = std::nullopt
   )
      : name_(name)
      , type_(type)
      , unit_(unit)
      , group_id_(group_id)
      , member_(member) {}

   /** @brief GetMember declaration. */
   [[nodiscard]] constexpr auto const& GetMember() const noexcept { return member_; }
   /** @brief GetName declaration. */
   [[nodiscard]] constexpr auto const& GetName() const noexcept { return name_; }
   /** @brief GetType declaration. */
   [[nodiscard]] constexpr auto const& GetType() const noexcept { return type_; }
   /** @brief GetUnit declaration. */
   [[nodiscard]] constexpr auto const& GetUnit() const noexcept { return unit_; }
   /** @brief GetGroupId declaration. */
   [[nodiscard]] constexpr auto const& GetGroupId() const noexcept { return group_id_; }
};

}  // namespace smc::detail

namespace smc {
/** @brief Forward declaration. */
template <SIMCONNECT_DATATYPE TYPE, class CLASS, class T>
using _m = detail::Member<TYPE, CLASS, T>;
}  // namespace smc
