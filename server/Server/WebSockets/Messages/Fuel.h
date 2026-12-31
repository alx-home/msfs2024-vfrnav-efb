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

#include <json/json.h>
#include <vector>

namespace ws::msg {

/** @brief GetFuel declaration. */
struct GetFuel {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__GET_FUEL__", &GetFuel::header_},

     js::_{"id", &GetFuel::id_},
   };
};

/** @brief Tank declaration. */
struct Tank {
   /** @brief Member declaration. */
   std::size_t capacity_{};
   /** @brief Member declaration. */
   std::size_t value_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"capacity", &Tank::capacity_},
     js::_{"value", &Tank::value_},
   };
};

/** @brief Fuel declaration. */
struct Fuel {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief Member declaration. */
   std::vector<Tank> result_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__FUEL__", &Fuel::header_},

     js::_{"id", &Fuel::id_},
     js::_{"result", &Fuel::result_},
   };
};

}  // namespace ws::msg

extern template void js::JsonImpl<ws::msg::Fuel>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::GetFuel>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::Tank>(); ///< @brief Explicit central JSON instantiation declaration.
