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
#include <SimConnect.h>

#include <tuple>

namespace smc {

// Visual-only control surfaces (always sent if changed)
/** @brief ControlSurfaces declaration. */
struct ControlSurfaces {
   /** @brief elevator declaration. */
   double elevator_{};       // radians
   /** @brief aileron_left declaration. */
   double aileron_left_{};   // radians
   /** @brief aileron_right declaration. */
   double aileron_right_{};  // radians
   /** @brief rudder declaration. */
   double rudder_{};         // radians

   /** @brief Member declaration. */
   static constexpr std::tuple MEMBERS{std::make_tuple(
     smc::_m{
       &ControlSurfaces::elevator_,
       "ELEVATOR DEFLECTION",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "radians",
     },
     smc::_m{
       &ControlSurfaces::aileron_left_,
       "AILERON LEFT DEFLECTION",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "radians",
     },
     smc::_m{
       &ControlSurfaces::aileron_right_,
       "AILERON RIGHT DEFLECTION",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "radians",
     },
     smc::_m{
       &ControlSurfaces::rudder_,
       "RUDDER DEFLECTION",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "radians",
     }
   )};
};

// Altitude control
/** @brief AltitudeControl declaration. */
struct AltitudeControl {
   /** @brief value declaration. */
   double value_{};  // feet

   /** @brief Member declaration. */
   static constexpr std::tuple MEMBERS{std::make_tuple(
     smc::_m{
       &AltitudeControl::value_,
       "PLANE ALTITUDE",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "feet",
     }
   )};
};

// Ground Altitude control
/** @brief GroundAltitudeControl declaration. */
struct GroundAltitudeControl {
   /** @brief value declaration. */
   double value_{};  // feet

   /** @brief Member declaration. */
   static constexpr std::tuple MEMBERS{std::make_tuple(
     smc::_m{
       &GroundAltitudeControl::value_,
       "PLANE ALT ABOVE GROUND",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "feet",
     }
   )};
};

// Heading control - despite the name, PLANE HEADING DEGREES TRUE uses radians
/** @brief HeadingControl declaration. */
struct HeadingControl {
   /** @brief value declaration. */
   double value_{};  // radians

   /** @brief Member declaration. */
   static constexpr std::tuple MEMBERS{std::make_tuple(
     smc::_m{
       &HeadingControl::value_,
       "PLANE HEADING DEGREES TRUE",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "radians",
     }
   )};
};

// Pitch control - despite the name, PLANE PITCH DEGREES uses radians
/** @brief PitchControl declaration. */
struct PitchControl {
   /** @brief value declaration. */
   double value_{};  // radians (NED convention: positive = nose DOWN)

   /** @brief Member declaration. */
   static constexpr std::tuple MEMBERS{std::make_tuple(
     smc::_m{
       &PitchControl::value_,
       "PLANE PITCH DEGREES",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "radians",
     }
   )};
};

// Bank control - despite the name, PLANE BANK DEGREES uses radians
/** @brief BankControl declaration. */
struct BankControl {
   /** @brief value declaration. */
   double value_{};  // radians (positive = right wing down)

   /** @brief Member declaration. */
   static constexpr std::tuple MEMBERS{std::make_tuple(
     smc::_m{
       &BankControl::value_,
       "PLANE BANK DEGREES",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "radians",
     }
   )};
};

// Airspeed control
/** @brief AirspeedControl declaration. */
struct AirspeedControl {
   /** @brief value declaration. */
   double value_{};  // knots

   /** @brief Member declaration. */
   static constexpr std::tuple MEMBERS{std::make_tuple(
     smc::_m{
       &AirspeedControl::value_,
       "AIRSPEED TRUE",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "knots",
     }
   )};
};

// Speed control
/** @brief SpeedControl declaration. */
struct SpeedControl {
   /** @brief vertical declaration. */
   double vertical_{};      // feet/second
   /** @brief longitudinal declaration. */
   double longitudinal_{};  // feet/second
   /** @brief lateral declaration. */
   double lateral_{};       // feet/second

   /** @brief Member declaration. */
   static constexpr std::tuple MEMBERS{std::make_tuple(
     smc::_m{
       &SpeedControl::vertical_,
       "VELOCITY BODY Y",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "feet/second",
     },
     smc::_m{
       &SpeedControl::longitudinal_,
       "VELOCITY BODY Z",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "feet/second",
     },
     smc::_m{
       &SpeedControl::lateral_,
       "VELOCITY BODY X",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "feet/second",
     }
   )};
};

// VSpeed control
/** @brief VSpeedControl declaration. */
struct VSpeedControl {
   /** @brief value declaration. */
   double value_{};  // feet/second

   /** @brief Member declaration. */
   static constexpr std::tuple MEMBERS{std::make_tuple(
     smc::_m{
       &VSpeedControl::value_,
       "VELOCITY BODY Y",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "feet/second",
     }
   )};
};

// Rotation control
/** @brief RotationControl declaration. */
struct RotationControl {
   /** @brief vertical declaration. */
   double vertical_{};      // radian/second
   /** @brief longitudinal declaration. */
   double longitudinal_{};  // radian/second
   /** @brief lateral declaration. */
   double lateral_{};       // radian/second

   /** @brief Member declaration. */
   static constexpr std::tuple MEMBERS{std::make_tuple(
     smc::_m{
       &RotationControl::vertical_,
       "ROTATION VELOCITY BODY Y",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "radians per second",
     },
     smc::_m{
       &RotationControl::longitudinal_,
       "ROTATION VELOCITY BODY Z",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "radians per second",
     },
     smc::_m{
       &RotationControl::lateral_,
       "ROTATION VELOCITY BODY X",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "radians per second",
     }
   )};
};

// Ground altitude control
/** @brief GroundAltitude declaration. */
struct GroundAltitude {
   /** @brief value declaration. */
   double value_{};  // feet

   /** @brief Member declaration. */
   static constexpr std::tuple MEMBERS{std::make_tuple(
     smc::_m{
       &GroundAltitude::value_,
       "PLANE ALT ABOVE GROUND",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "feet",
     }
   )};
};

// Set On Ground (boolean)
/** @brief SetOnGround declaration. */
struct SetOnGround {
   /** @brief value declaration. */
   int32_t value_{};

   /** @brief Member declaration. */
   static constexpr std::tuple MEMBERS{std::make_tuple(
     smc::_m{
       &SetOnGround::value_,
       "SIM SHOULD SET ON GROUND",
       smc::_t<SIMCONNECT_DATATYPE_INT32>{},
       "bool",
     }
   )};
};

/** @brief WaypointIndex declaration. */
struct WaypointIndex {
   /** @brief value declaration. */
   int32_t value_{};

   /** @brief Member declaration. */
   static constexpr std::tuple MEMBERS{std::make_tuple(
     smc::_m{
       &WaypointIndex::value_,
       "AI CURRENT WAYPOINT",
       smc::_t<SIMCONNECT_DATATYPE_INT32>{},
       "number",
     }
   )};
};

/** @brief AIHeading declaration. */
struct AIHeading {
   /** @brief value declaration. */
   double value_{};

   /** @brief Member declaration. */
   static constexpr std::tuple MEMBERS{std::make_tuple(
     smc::_m{
       &AIHeading::value_,
       "AI DESIRED HEADING",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "degrees",
     }
   )};
};

/** @brief AISpeed declaration. */
struct AISpeed {
   /** @brief value declaration. */
   double value_{};

   /** @brief Member declaration. */
   static constexpr std::tuple MEMBERS{std::make_tuple(
     smc::_m{
       &AISpeed::value_,
       "AI DESIRED SPEED",
       smc::_t<SIMCONNECT_DATATYPE_FLOAT64>{},
       "knots",
     }
   )};
};

}  // namespace smc
