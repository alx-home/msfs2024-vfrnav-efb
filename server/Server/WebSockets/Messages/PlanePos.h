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

#include <cstddef>
#include <optional>
#include <string>

namespace ws::msg {

/** @brief PlanePosContent declaration. */
struct PlanePosContent {
   /** @brief Member declaration. */
   std::size_t date_{};
   /** @brief lat declaration. */
   double lat_{};
   /** @brief lon declaration. */
   double lon_{};
   /** @brief altitude declaration. */
   double altitude_{};
   /** @brief ground declaration. */
   double ground_{};
   /** @brief heading declaration. */
   double heading_{};
   /** @brief vertical_speed declaration. */
   double vertical_speed_{};
   /** @brief wind_velocity declaration. */
   double wind_velocity_{};
   /** @brief wind_direction declaration. */
   double wind_direction_{};
   /** @brief Member declaration. */
   std::optional<double> indicated_air_speed_{};
   /** @brief Member declaration. */
   std::optional<double> true_air_speed_{};
   /** @brief Member declaration. */
   std::optional<double> ground_velocity_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"date", &PlanePosContent::date_},
     js::_{"lat", &PlanePosContent::lat_},
     js::_{"lon", &PlanePosContent::lon_},
     js::_{"altitude", &PlanePosContent::altitude_},
     js::_{"ground", &PlanePosContent::ground_},
     js::_{"heading", &PlanePosContent::heading_},
     js::_{"verticalSpeed", &PlanePosContent::vertical_speed_},
     js::_{"windVelocity", &PlanePosContent::wind_velocity_},
     js::_{"windDirection", &PlanePosContent::wind_direction_},
     js::_{"indicatedAirSpeed", &PlanePosContent::indicated_air_speed_},
     js::_{"trueAirSpeed", &PlanePosContent::true_air_speed_},
     js::_{"groundVelocity", &PlanePosContent::ground_velocity_},
   };
};

/** @brief PlanePos declaration. */
struct PlanePos : PlanePosContent {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{js::Extend{
     PlanePosContent::PROTOTYPE,
     js::_{"__PLANE_POS__", &PlanePos::header_},
   }};
};

/** @brief PlanePos2 declaration. */
struct PlanePos2 : PlanePosContent {
   /** @brief Member declaration. */
   std::optional<bool> header_{true};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{js::Extend{
     PlanePosContent::PROTOTYPE,
     js::_{"__PLANE_POS__", &PlanePos2::header_},
   }};
};

/** @brief PlaneBlobResult declaration. */
struct PlaneBlobResult {
   /** @brief Member declaration. */
   std::size_t blob_{};
   /** @brief Member declaration. */
   std::string value_{};
   /** @brief Member declaration. */
   std::optional<std::size_t> version_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"blob", &PlaneBlobResult::blob_},
     js::_{"value", &PlaneBlobResult::value_},
     js::_{"version", &PlaneBlobResult::version_},
   };
};

/** @brief PlaneBlob declaration. */
struct PlaneBlob {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief result declaration. */
   PlaneBlobResult result_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__PLANE_BLOB__", &PlaneBlob::header_},

     js::_{"id", &PlaneBlob::id_},
     js::_{"result", &PlaneBlob::result_},
   };
};

}  // namespace ws::msg

extern template void js::JsonImpl<ws::msg::PlanePos2>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::PlaneBlob>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::PlanePosContent>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::PlanePos>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::PlaneBlobResult>(); ///< @brief Explicit central JSON instantiation declaration.
