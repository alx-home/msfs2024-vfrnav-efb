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

namespace ws::msg::lang {

/** @brief GetLang declaration. */
struct GetLang {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__GET_LANG__", &GetLang::header_},

     js::_{"id", &GetLang::id_}
   };
};

/** @brief WatchLang declaration. */
struct WatchLang {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__WATCH_LANG__", &WatchLang::header_},
     js::_{"id", &WatchLang::id_}
   };
};

/** @brief SetLang declaration. */
struct SetLang {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::string value_{};
   /** @brief Member declaration. */
   std::size_t date_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__SET_LANG__", &SetLang::header_},

     js::_{"value", &SetLang::value_},
     js::_{"date", &SetLang::date_}
   };
};

/** @brief GetLangResponse declaration. */
struct GetLangResponse {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief Member declaration. */
   std::string result_{};
   /** @brief Member declaration. */
   std::size_t date_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__GET_LANG_RESPONSE__", &GetLangResponse::header_},

     js::_{"id", &GetLangResponse::id_},
     js::_{"result", &GetLangResponse::result_},
     js::_{"date", &GetLangResponse::date_}
   };
};

}  // namespace ws::msg::lang

extern template void js::JsonImpl<ws::msg::lang::SetLang>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::lang::GetLang>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::lang::WatchLang>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::lang::GetLangResponse>(); ///< @brief Explicit central JSON instantiation declaration.
