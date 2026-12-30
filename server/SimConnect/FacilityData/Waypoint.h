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

#include "Coords.h"

#include <promise/promise.h>
#include <Windows.h>
#include <SimConnect.h>
#include <limits>
#include <optional>
#include <utility>
#include <functional>

/** @brief Waypoint declaration. */
struct Waypoint {
   /** @brief Land declaration. */
   struct Land {
      /** @brief start declaration. */
      Coords<3> start_{};
      /** @brief end declaration. */
      Coords<3> end_{};
   };

   /** @brief lat declaration. */
   double lat_{};  // degrees
   /** @brief lon declaration. */
   double lon_{};  // degrees
   /** @brief min_distance declaration. */
   double min_distance_{std::numeric_limits<double>::infinity()};
   /** @brief Member declaration. */
   std::optional<double> alt_{};  // feet
   /** @brief is_agl declaration. */
   bool is_agl_{};
   /** @brief Member declaration. */
   std::optional<double> speed_{};  // knots
   /** @brief Member declaration. */
   std::optional<double> throttle_{};  // 0 to 16383
   /** @brief Member declaration. */
   std::optional<bool> gear_down_{};
   /** @brief Member declaration. */
   std::optional<std::pair<double, double>> break_{};
   /** @brief Member declaration. */
   std::optional<int> flaps_{};
   /** @brief Member declaration. */
   std::optional<Land> land_{};
   /** @brief on_ground declaration. */
   bool on_ground_{false};

   /** @brief delayed declaration. */
   bool delayed_{false};
   /** @brief send declaration. */
   bool send_{true};

   /** @brief Convert geographic coordinates to a local meter offset.
    *
    * @param origin Geographic origin in degrees.
    * @param coords Geographic coordinates in degrees.
    * @return Offset in meters from origin. */
   static Coords<2> ToMeter(Coords<2> const& origin, Coords<2> const& coords) noexcept;
   /** @brief Convert a local meter offset back to geographic coordinates.
    *
    * @param origin Geographic origin in degrees.
    * @param coords Offset in meters from origin.
    * @return Geographic coordinates in degrees. */
   static Coords<2> ToDeg(Coords<2> const& origin, Coords<2> const& coords) noexcept;

   /** @brief Reduce a polyline using Ramer-Douglas-Peucker style simplification.
    *
    * @param points Polyline coordinates.
    * @param distance Maximum tolerated deviation.
    * @param transform Converts each retained coordinate to the output value.
    * @return Retained transformed points.
    * @throws std::bad_alloc If storage for the metric or result vectors cannot be allocated.
    * @throws std::exception Any exception propagated by the transform callback. */
   template <std::size_t N, class VALUE = Coords<N>>
      requires(N >= 2)
   static std::vector<VALUE> Simplify(
     std::vector<Coords<N>> const&                       points,
     double                                              distance,
     std::function<VALUE(Coords<N> const&, std::size_t)> transform =
       [](Coords<N> const& c, std::size_t) constexpr {
          return VALUE{c};
       }
   );

   /** @brief Return the value as a SimConnect waypoint.
    *
    * @return SimConnect waypoint structure. */
   [[nodiscard]] SIMCONNECT_DATA_WAYPOINT Raw() const noexcept {
      return static_cast<SIMCONNECT_DATA_WAYPOINT>(*this);
   }

   /** @brief Convert to a SimConnect waypoint structure.
    *
    * @return SimConnect waypoint structure. */
   operator SIMCONNECT_DATA_WAYPOINT() const noexcept;
};

/** @brief Type alias. */
using Lat = double;
/** @brief Type alias. */
using Lon = double;
