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

namespace ws::msg {

/** @brief GetATCId declaration. */
struct GetATCId {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{0};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__GET_ATC_ID__", &GetATCId::header_},

     js::_{"id", &GetATCId::id_}
   };
};

/** @brief ATCId declaration. */
struct ATCId {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{0};

   /** @brief Member declaration. */
   std::string value_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__ATC_ID_RESPONSE__", &ATCId::header_},

     js::_{"id", &ATCId::id_},
     js::_{"result", &ATCId::value_},
   };
};

}  // namespace ws::msg

extern template void js::JsonImpl<ws::msg::GetATCId>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::ATCId>(); ///< @brief Explicit central JSON instantiation declaration.
