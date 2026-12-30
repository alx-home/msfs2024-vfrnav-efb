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

#include "Waypoint.h"

#include <algorithm>
#include <cmath>
#include <numbers>

namespace {

constexpr double DEGREES_PER_HALF_TURN = 180.0;
constexpr double DISTANCE_SQ_EPSILON   = 1e-9;

}  // namespace

Waypoint::
operator SIMCONNECT_DATA_WAYPOINT() const noexcept {
   SIMCONNECT_DATA_WAYPOINT result{};
   static_assert(sizeof(result) == sizeof(SIMCONNECT_DATA_WAYPOINT), "Size mismatch");

   result.Latitude        = lat_;
   result.Longitude       = lon_;
   result.Altitude        = alt_.value_or(0);
   result.ktsSpeed        = speed_.value_or(0);
   result.percentThrottle = throttle_.value_or(0);

   result.Flags = 0;

   // For landing/rollout points, let the simulator handle flare and touchdown dynamics
   // instead of forcing a computed vertical speed profile.
   if (alt_.has_value() && (*alt_ > 0)) {
      result.Flags |= SIMCONNECT_WAYPOINT_COMPUTE_VERTICAL_SPEED;
   }

   if (is_agl_) {
      result.Flags |= SIMCONNECT_WAYPOINT_ALTITUDE_IS_AGL;
   }

   if (on_ground_) {
      result.Flags |= SIMCONNECT_WAYPOINT_ON_GROUND | SIMCONNECT_WAYPOINT_ALTITUDE_IS_AGL;
   }

   if (speed_.has_value()) {
      result.Flags |= SIMCONNECT_WAYPOINT_SPEED_REQUESTED;
   }

   if (throttle_.has_value()) {
      result.Flags |= SIMCONNECT_WAYPOINT_THROTTLE_REQUESTED;
   }

   return result;
}

Coords<2>
Waypoint::ToMeter(Coords<2> const& origin, Coords<2> const& coords) noexcept {
   constexpr double metersPerDegLat = 111320.0;

   double lat_rad = origin.at(0) * std::numbers::pi_v<double> / DEGREES_PER_HALF_TURN;

   double dx = (coords.at(1) - origin.at(1)) * metersPerDegLat * std::cos(lat_rad);
   double dy = (coords.at(0) - origin.at(0)) * metersPerDegLat;

   return Coords{dx, dy};
}

Coords<2>
Waypoint::ToDeg(Coords<2> const& origin, Coords<2> const& coords) noexcept {
   constexpr double metersPerDegLat = 111320.0;

   double lat0 = origin.at(0);
   double lon0 = origin.at(1);

   double lat_rad = lat0 * std::numbers::pi_v<double> / DEGREES_PER_HALF_TURN;

   double lon = lon0 + coords.at(0) / (metersPerDegLat * std::cos(lat_rad));
   double lat = lat0 + coords.at(1) / metersPerDegLat;

   return Coords{lat, lon};
}

namespace {

template <std::size_t N>
double
SquaredDistance(Coords<N> const& a, Coords<N> const& b) noexcept {
   double d2 = 0.0;

   for (std::size_t k = 0; k < N; ++k) {
      if (std::isnan(a.at(k)) || std::isnan(b.at(k))) {
         continue;
      }

      double const d = a.at(k) - b.at(k);
      d2 += d * d;
   }

   return d2;
}

template <std::size_t N>
double
PointSegmentSquaredDistance(Coords<N> const& p, Coords<N> const& a, Coords<N> const& b) noexcept {
   Coords<N> ab{};
   Coords<N> ap{};
   double    ab2 = 0.0;
   double    t   = 0.0;

   for (std::size_t k = 0; k < N; ++k) {
      if (std::isnan(p.at(k)) || std::isnan(a.at(k)) || std::isnan(b.at(k))) {
         continue;
      }

      ab.at(k) = b.at(k) - a.at(k);
      ap.at(k) = p.at(k) - a.at(k);
      ab2 += ab.at(k) * ab.at(k);
      t += ap.at(k) * ab.at(k);
   }

   if (ab2 <= DISTANCE_SQ_EPSILON) {
      return SquaredDistance(p, a);
   }

   t              = std::clamp(t / ab2, 0.0, 1.0);
   Coords<N> proj = a;
   for (std::size_t k = 0; k < N; ++k) {
      if (std::isnan(p.at(k)) || std::isnan(a.at(k)) || std::isnan(b.at(k))) {
         continue;
      }

      proj.at(k) = a.at(k) + t * ab.at(k);
   }

   return SquaredDistance(p, proj);
}

template <std::size_t N>
void
SimplifyRecursive(
  std::vector<Coords<N>> const& metric,
  double                        tolerance2,
  std::vector<bool>&            keep,
  std::size_t                   start,
  std::size_t                   end
) noexcept {
   if (end <= start + 1) {
      return;
   }

   std::size_t furthest_index = start;
   double      max_d2         = -1.0;
   for (std::size_t i = start + 1; i < end; ++i) {
      double const d2 = PointSegmentSquaredDistance(metric.at(i), metric.at(start), metric.at(end));
      if (d2 > max_d2) {
         max_d2         = d2;
         furthest_index = i;
      }
   }

   if (max_d2 > tolerance2) {
      keep.at(furthest_index) = true;
      SimplifyRecursive(metric, tolerance2, keep, start, furthest_index);
      SimplifyRecursive(metric, tolerance2, keep, furthest_index, end);
   }
}

}  // namespace

template <std::size_t N, class VALUE>
   requires(N >= 2)
std::vector<VALUE>
Waypoint::Simplify(
  std::vector<Coords<N>> const&                       points,
  double                                              distance,
  std::function<VALUE(Coords<N> const&, std::size_t)> transform
) noexcept(false) {
   if (points.size() < 2) {
      std::vector<VALUE> passthrough{};
      passthrough.reserve(points.size());
      for (std::size_t i = 0; i < points.size(); ++i) {
         passthrough.push_back(transform(points.at(i), i));
      }
      return passthrough;
   }

   Coords<2> const        origin{points.front().at(0), points.front().at(1)};
   std::vector<Coords<N>> metric;
   metric.reserve(points.size());
   for (auto const& p : points) {
      Coords<2> projected = ToMeter(origin, {p.at(0), p.at(1)});
      Coords<N> mp{};
      mp.at(0) = projected.at(0);
      mp.at(1) = projected.at(1);
      if constexpr (N > 2) {
         for (std::size_t i = 2; i < N; ++i) {
            mp.at(i) = p.at(i);
         }
      }
      metric.emplace_back(mp);
   }

   double const      tolerance  = std::max(distance, 1.0);
   double const      tolerance2 = tolerance * tolerance;
   std::size_t const last_index = points.size() - 1;
   std::vector<bool> keep(points.size(), false);
   keep.at(0)          = true;
   keep.at(last_index) = true;

   SimplifyRecursive(metric, tolerance2, keep, 0, last_index);

   std::vector<VALUE> control_points;
   control_points.reserve(points.size());
   for (std::size_t i = 0; i < points.size(); ++i) {
      if (keep.at(i)) {
         control_points.emplace_back(transform(points.at(i), i));
      }
   }

   return control_points;
}

template std::vector<Coords<2>> Waypoint::Simplify<2, Coords<2>>(
  std::vector<Coords<2>> const&,
  double,
  std::function<Coords<2>(Coords<2> const&, std::size_t)>
);
template std::vector<Coords<3>> Waypoint::Simplify<3, Coords<3>>(
  std::vector<Coords<3>> const&,
  double,
  std::function<Coords<3>(Coords<3> const&, std::size_t)>
);
template std::vector<Waypoint> Waypoint::Simplify<3, Waypoint>(
  std::vector<Coords<3>> const&,
  double,
  std::function<Waypoint(Coords<3> const&, std::size_t)>
);
template std::vector<Waypoint> Waypoint::Simplify<2, Waypoint>(
  std::vector<Coords<2>> const&,
  double,
  std::function<Waypoint(Coords<2> const&, std::size_t)>
);
