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

#include <optional>

namespace ws::msg {

/** @brief GetMetar declaration. */
struct GetMetar {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief Member declaration. */
   std::string icao_{};
   /** @brief lat declaration. */
   double lat_{};
   /** @brief lon declaration. */
   double lon_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__GET_METAR__", &GetMetar::header_},

     js::_{"id", &GetMetar::id_},
     js::_{"icao", &GetMetar::icao_},
     js::_{"lat", &GetMetar::lat_},
     js::_{"lon", &GetMetar::lon_},
   };
};

/** @brief MetarResult declaration. */
struct MetarResult {
   /** @brief Member declaration. */
   std::optional<std::string> metar_{};
   /** @brief Member declaration. */
   std::optional<std::string> taf_{};
   /** @brief Member declaration. */
   std::optional<std::string> local_metar_{};
   /** @brief Member declaration. */
   std::optional<std::string> local_taf_{};
   /** @brief Member declaration. */
   std::optional<bool> cavok_{};
   /** @brief Member declaration. */
   std::string icao_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"metar", &MetarResult::metar_},
     js::_{"taf", &MetarResult::taf_},
     js::_{"localMetar", &MetarResult::local_metar_},
     js::_{"localTaf", &MetarResult::local_taf_},
     js::_{"cavok", &MetarResult::cavok_},
     js::_{"icao", &MetarResult::icao_},
   };
};

/** @brief Metar declaration. */
struct Metar {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief result declaration. */
   MetarResult result_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__METAR__", &Metar::header_},

     js::_{"id", &Metar::id_},
     js::_{"result", &Metar::result_},
   };
};

}  // namespace ws::msg

extern template void js::JsonImpl<ws::msg::Metar>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::GetMetar>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::MetarResult>(); ///< @brief Explicit central JSON instantiation declaration.
