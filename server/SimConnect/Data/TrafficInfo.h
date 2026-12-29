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

#include "DataType.h"

#include <algorithm>
#include <array>
#include <tuple>

namespace smc {

/** @brief TrafficInfo declaration. */
struct TrafficInfo {
   /** @brief altitude declaration. */
   double altitude_{};
   /** @brief ground_altitude declaration. */
   double ground_altitude_{};
   /** @brief lat declaration. */
   double lat_{};
   /** @brief lon declaration. */
   double lon_{};
   /** @brief ground_velocity declaration. */
   double ground_velocity_{};

   /** @brief true_heading declaration. */
   double true_heading_{};
   /** @brief pitch declaration. */
   double pitch_{};
   /** @brief bank declaration. */
   double bank_{};
   /** @brief incidence_alpha declaration. */
   double incidence_alpha_{};

   /** @brief lateral_velocity declaration. */
   double lateral_velocity_{};
   /** @brief yaw_rate declaration. */
   double yaw_rate_{};

   /** @brief world_vertical_velocity declaration. */
   double world_vertical_velocity_{};
   /** @brief world_lat_velocity declaration. */
   double world_lat_velocity_{};
   /** @brief world_lon_velocity declaration. */
   double world_lon_velocity_{};

   /** @brief sim_on_ground declaration. */
   int32_t sim_on_ground_{};
   /** @brief gear_on_ground declaration. */
   int32_t gear_on_ground_{};
   /** @brief gear_pressure declaration. */
   double gear_pressure_{};

   /** @brief contact1_pressure declaration. */
   double contact1_pressure_{};
   /** @brief contact2_pressure declaration. */
   double contact2_pressure_{};
   /** @brief contact3_pressure declaration. */
   double contact3_pressure_{};
   /** @brief contact4_pressure declaration. */
   double contact4_pressure_{};
   /** @brief contact5_pressure declaration. */
   double contact5_pressure_{};
   /** @brief contact6_pressure declaration. */
   double contact6_pressure_{};
   /** @brief contact7_pressure declaration. */
   double contact7_pressure_{};
   /** @brief contact8_pressure declaration. */
   double contact8_pressure_{};
   /** @brief contact9_pressure declaration. */
   double contact9_pressure_{};
   /** @brief contact10_pressure declaration. */
   double contact10_pressure_{};
   /** @brief contact11_pressure declaration. */
   double contact11_pressure_{};
   /** @brief contact12_pressure declaration. */
   double contact12_pressure_{};
   /** @brief contact13_pressure declaration. */
   double contact13_pressure_{};
   /** @brief contact14_pressure declaration. */
   double contact14_pressure_{};
   /** @brief contact15_pressure declaration. */
   double contact15_pressure_{};
   /** @brief contact16_pressure declaration. */
   double contact16_pressure_{};

   /** @brief Member declaration. */
   static constexpr std::size_t CONTACT_POINT_COUNT = 16;
   /** @brief GROUND_CONTACT_THRESHOLD declaration. */
   static constexpr double GROUND_CONTACT_THRESHOLD = 1.e-5;

   /** @brief std::array<double TrafficInfo::*, CONTACT_POINT_COUNT> contact_pressures_{ operation.
    */
   std::array<double TrafficInfo::*, CONTACT_POINT_COUNT> contact_pressures_{
     &TrafficInfo::contact1_pressure_,
     &TrafficInfo::contact2_pressure_,
     &TrafficInfo::contact3_pressure_,
     &TrafficInfo::contact4_pressure_,
     &TrafficInfo::contact5_pressure_,
     &TrafficInfo::contact6_pressure_,
     &TrafficInfo::contact7_pressure_,
     &TrafficInfo::contact8_pressure_,
     &TrafficInfo::contact9_pressure_,
     &TrafficInfo::contact10_pressure_,
     &TrafficInfo::contact11_pressure_,
     &TrafficInfo::contact12_pressure_,
     &TrafficInfo::contact13_pressure_,
     &TrafficInfo::contact14_pressure_,
     &TrafficInfo::contact15_pressure_,
     &TrafficInfo::contact16_pressure_,
   };

   /** @brief TouchingGround declaration. */
   [[nodiscard]] bool TouchingGround() const {
      return std::ranges::any_of(contact_pressures_, [&](auto member) {
         return this->*member > GROUND_CONTACT_THRESHOLD;
      });
   }

   /** @brief true_airspeed declaration. */
   double true_airspeed_{};
   /** @brief vspeed declaration. */
   double vspeed_{};

   /** @brief transponder declaration. */
   int32_t transponder_{};

   /** @brief MEMBERS declaration. */
   static constexpr auto MEMBERS = std::make_tuple(

     smc::_m{
       &TrafficInfo::altitude_,
       "PLANE ALTITUDE",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "feet",
     },
     smc::_m{
       &TrafficInfo::ground_altitude_,
       "PLANE ALT ABOVE GROUND",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "feet",
     },
     smc::_m{
       &TrafficInfo::lat_,
       "PLANE LATITUDE",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "degrees",
     },
     smc::_m{
       &TrafficInfo::lon_,
       "PLANE LONGITUDE",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "degrees",
     },
     smc::_m{
       &TrafficInfo::ground_velocity_,
       "GROUND VELOCITY",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "knots",
     },
     smc::_m{
       &TrafficInfo::incidence_alpha_,
       "INCIDENCE ALPHA",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "radians",
       0,
     },

     smc::_m{
       &TrafficInfo::true_heading_,
       "PLANE HEADING DEGREES TRUE",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "radians",
     },

     smc::_m{
       &TrafficInfo::bank_,
       "PLANE BANK DEGREES",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "radians",
     },

     smc::_m{
       &TrafficInfo::pitch_,
       "PLANE PITCH DEGREES",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "radians",
     },

     smc::_m{
       &TrafficInfo::lateral_velocity_,
       "VELOCITY BODY X",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "feet/second",
     },
     smc::_m{
       &TrafficInfo::yaw_rate_,
       "ROTATION VELOCITY BODY Y",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "feet/second",
     },

     smc::_m{
       &TrafficInfo::sim_on_ground_,
       "SIM ON GROUND",
       smc::_t<SIMCONNECT_DATATYPE_INT32>{},
       "bool",
     },
     smc::_m{
       &TrafficInfo::gear_on_ground_,
       "GEAR IS ON GROUND:0",
       smc::_t<SIMCONNECT_DATATYPE_INT32>{},
       "bool",
     },
     smc::_m{
       &TrafficInfo::contact1_pressure_,
       "CONTACT POINT COMPRESSION:0",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "psi",
     },
     smc::_m{
       &TrafficInfo::contact2_pressure_,
       "CONTACT POINT COMPRESSION:1",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "psi",
     },
     smc::_m{
       &TrafficInfo::contact3_pressure_,
       "CONTACT POINT COMPRESSION:2",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "psi",
     },
     smc::_m{
       &TrafficInfo::contact4_pressure_,
       "CONTACT POINT COMPRESSION:3",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "psi",
     },
     smc::_m{
       &TrafficInfo::contact5_pressure_,
       "CONTACT POINT COMPRESSION:4",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "psi",
     },
     smc::_m{
       &TrafficInfo::contact6_pressure_,
       "CONTACT POINT COMPRESSION:5",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "psi",
     },
     smc::_m{
       &TrafficInfo::contact7_pressure_,
       "CONTACT POINT COMPRESSION:6",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "psi",
     },
     smc::_m{
       &TrafficInfo::contact8_pressure_,
       "CONTACT POINT COMPRESSION:7",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "psi",
     },
     smc::_m{
       &TrafficInfo::contact9_pressure_,
       "CONTACT POINT COMPRESSION:8",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "psi",
     },
     smc::_m{
       &TrafficInfo::contact10_pressure_,
       "CONTACT POINT COMPRESSION:9",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "psi",
     },
     smc::_m{
       &TrafficInfo::contact11_pressure_,
       "CONTACT POINT COMPRESSION:10",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "psi",
     },
     smc::_m{
       &TrafficInfo::contact12_pressure_,
       "CONTACT POINT COMPRESSION:11",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "psi",
     },
     smc::_m{
       &TrafficInfo::contact13_pressure_,
       "CONTACT POINT COMPRESSION:12",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "psi",
     },
     smc::_m{
       &TrafficInfo::contact14_pressure_,
       "CONTACT POINT COMPRESSION:13",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "psi",
     },
     smc::_m{
       &TrafficInfo::contact15_pressure_,
       "CONTACT POINT COMPRESSION:14",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "psi",
     },
     smc::_m{
       &TrafficInfo::contact16_pressure_,
       "CONTACT POINT COMPRESSION:15",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "psi",
     },

     smc::_m{
       &TrafficInfo::true_airspeed_,
       "AIRSPEED TRUE",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "knots",
     },
     smc::_m{
       &TrafficInfo::vspeed_,
       "VERTICAL SPEED",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "feet/second",
     },
     smc::_m{
       &TrafficInfo::world_vertical_velocity_,
       "VELOCITY WORLD Y",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "feet/second",
     },
     smc::_m{
       &TrafficInfo::world_lat_velocity_,
       "VELOCITY WORLD Z",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "feet/second",
     },
     smc::_m{
       &TrafficInfo::world_lon_velocity_,
       "VELOCITY WORLD X",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "feet/second",
     },

     smc::_m{
       &TrafficInfo::transponder_,
       "TRANSPONDER CODE:1",
       smc::_t<SIMCONNECT_DATATYPE_INT32>{},
       "number",
     }
   );
};

}  // namespace smc
