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

#include "FacilityDataType.h"
#include "Coords.h"

#include <array>
#include <string>
#include <string_view>
#include <tuple>
#include <vector>

namespace smc::facility {

/** @brief AirportData declaration. */
struct AirportData : ProcessorImpl<AirportData> {
   /** @brief Runway declaration. */
   struct Runway : ProcessorImpl<Runway> {
      /** @brief class declaration. */
      enum class Designator : int32_t {
         /** @brief NONE   = 0, operation. */
         NONE = 0,
         /** @brief LEFT   = 1, operation. */
         LEFT = 1,
         /** @brief RIGHT  = 2, operation. */
         RIGHT = 2,
         /** @brief CENTER = 3, operation. */
         CENTER = 3,
         /** @brief WATER  = 4, operation. */
         WATER = 4,
         /** @brief A      = 5, operation. */
         A = 5,
         /** @brief B      = 6, operation. */
         B = 6,
         /** @brief LAST   = 7 operation. */
         LAST = 7
      };

      /** @brief latitude declaration. */
      double latitude_{};
      /** @brief longitude declaration. */
      double longitude_{};
      /** @brief altitude declaration. */
      double altitude_{};
      /** @brief length declaration. */
      float length_{};
      /** @brief heading declaration. */
      float heading_{};

      /** @brief prim_number declaration. */
      int32_t prim_number_{};
      /** @brief prim_designator declaration. */
      Designator prim_designator_{};

      /** @brief sec_number declaration. */
      int32_t sec_number_{};
      /** @brief sec_designator declaration. */
      Designator sec_designator_{};

      /** @brief Threshold declaration. */
      struct Threshold : ProcessorImpl<Threshold> {
         /** @brief length declaration. */
         float length_{};
         /** @brief enabled declaration. */
         int32_t enabled_{};

         using ProcessorImpl::GetProcessor;
         /** @brief MEMBERS declaration. */
         static constexpr auto MEMBERS = std::make_tuple(
           MemberEntry("LENGTH", &Threshold::length_),
           MemberEntry("ENABLE", &Threshold::enabled_)
         );
      };

      /** @brief primary_threshold declaration. */
      Threshold primary_threshold_{};
      /** @brief secondary_threshold declaration. */
      Threshold secondary_threshold_{};

      /** @brief Member declaration. */
      [[nodiscard]] std::string_view GetDesignatorString(Designator designator) const {
         switch (designator) {
            using enum smc::facility::AirportData::Runway::Designator;
            case NONE:
               return "";
            case LEFT:
               return "L";
            case RIGHT:
               return "R";
            case CENTER:
               return "C";
            case WATER:
               return "W";
            case A:
               return "A";
            case B:
               return "B";
            default:
               return "?";
         }
      }

      /** @brief Member declaration. */
      [[nodiscard]] std::string GetPrimaryName() const {
         return std::to_string(prim_number_) + std::string{GetDesignatorString(prim_designator_)};
      }

      /** @brief Member declaration. */
      [[nodiscard]] std::string GetSecondaryName() const {
         return std::to_string(sec_number_) + std::string{GetDesignatorString(sec_designator_)};
      }

      using ProcessorImpl::GetProcessor;
      /** @brief MEMBERS declaration. */
      static constexpr auto MEMBERS = std::make_tuple(
        MemberEntry("LATITUDE", &Runway::latitude_),
        MemberEntry("LONGITUDE", &Runway::longitude_),
        MemberEntry("ALTITUDE", &Runway::altitude_),
        MemberEntry("LENGTH", &Runway::length_),
        MemberEntry("HEADING", &Runway::heading_),
        MemberEntry("PRIMARY_NUMBER", &Runway::prim_number_),
        MemberEntry("PRIMARY_DESIGNATOR", &Runway::prim_designator_),
        MemberEntry("SECONDARY_NUMBER", &Runway::sec_number_),
        MemberEntry("SECONDARY_DESIGNATOR", &Runway::sec_designator_)
      );

      /** @brief SECTIONS declaration. */
      static constexpr auto SECTIONS = std::make_tuple(
        MemberEntry("PRIMARY_THRESHOLD", &Runway::primary_threshold_),
        MemberEntry("SECONDARY_THRESHOLD", &Runway::secondary_threshold_)
      );
   };
   /** @brief Member declaration. */
   std::vector<Runway> runways_{};

   /** @brief TaxiPath declaration. */
   struct TaxiPath : ProcessorImpl<TaxiPath> {
      /** @brief class declaration. */
      enum class Type : int32_t {
         /** @brief NONE        = 0, operation. */
         NONE = 0,
         /** @brief TAXI        = 1, operation. */
         TAXI = 1,
         /** @brief RUNWAY      = 2, operation. */
         RUNWAY = 2,
         /** @brief PARKING     = 3, operation. */
         PARKING = 3,
         /** @brief PATH        = 4, operation. */
         PATH = 4,
         /** @brief CLOSED      = 5, operation. */
         CLOSED = 5,
         /** @brief VEHICLE     = 6, operation. */
         VEHICLE = 6,
         /** @brief ROAD        = 7, operation. */
         ROAD = 7,
         /** @brief PAINTEDLINE = 8 operation. */
         PAINTEDLINE = 8
      };

      /** @brief type declaration. */
      Type type_{};
      /** @brief runway_number declaration. */
      int32_t runway_number_{};
      /** @brief Runway declaration. */
      Runway::Designator runway_designator_{};

      /** @brief start declaration. */
      int32_t start_{};
      /** @brief end declaration. */
      int32_t end_{};
      /** @brief name_index declaration. */
      int32_t name_index_{};

      using ProcessorImpl::GetProcessor;
      /** @brief MEMBERS declaration. */
      static constexpr auto MEMBERS = std::make_tuple(
        MemberEntry("TYPE", &TaxiPath::type_),
        MemberEntry("RUNWAY_NUMBER", &TaxiPath::runway_number_),
        MemberEntry("RUNWAY_DESIGNATOR", &TaxiPath::runway_designator_),
        MemberEntry("START", &TaxiPath::start_),
        MemberEntry("END", &TaxiPath::end_),
        MemberEntry("NAME_INDEX", &TaxiPath::name_index_)
      );
   };
   /** @brief Member declaration. */
   std::vector<TaxiPath> taxi_paths_{};

   /** @brief TaxiName declaration. */
   struct TaxiName : ProcessorImpl<TaxiName> {
      /** @brief Member declaration. */
      static constexpr std::size_t NAME_LENGTH = 32;
      /** @brief Member declaration. */
      std::array<char, NAME_LENGTH> name_{};

      using ProcessorImpl::GetProcessor;
      /** @brief MEMBERS declaration. */
      static constexpr auto MEMBERS = std::make_tuple(MemberEntry("NAME", &TaxiName::name_));
   };
   /** @brief Member declaration. */
   std::vector<TaxiName> taxi_names_{};

   /** @brief TaxiPoint declaration. */
   struct TaxiPoint : ProcessorImpl<TaxiPoint> {
      /** @brief class declaration. */
      enum class Type : int32_t {
         /** @brief NONE                   = 0, operation. */
         NONE = 0,
         /** @brief NORMAL                 = 1, operation. */
         NORMAL = 1,
         /** @brief HOLD_SHORT             = 2, operation. */
         HOLD_SHORT = 2,
         /** @brief ILS_HOLD_SHORT         = 4, operation. */
         ILS_HOLD_SHORT = 4,
         /** @brief HOLD_SHORT_NO_DRAW     = 5, operation. */
         HOLD_SHORT_NO_DRAW = 5,
         /** @brief ILS_HOLD_SHORT_NO_DRAW = 6 operation. */
         ILS_HOLD_SHORT_NO_DRAW = 6
      };
      /** @brief type declaration. */
      Type type_{};
      /** @brief class declaration. */
      enum class Orientation : int32_t {
         /** @brief FORWARD = 0, operation. */
         FORWARD = 0,
         /** @brief REVERSE = 1, operation. */
         REVERSE = 1,
      };
      /** @brief orientation declaration. */
      Orientation orientation_{};
      /** @brief x declaration. */
      float x_{};  // meters offset from airport reference point
      /** @brief y declaration. */
      float y_{};  // meters offset from airport reference point

      using ProcessorImpl::GetProcessor;
      /** @brief MEMBERS declaration. */
      static constexpr auto MEMBERS = std::make_tuple(
        MemberEntry("TYPE", &TaxiPoint::type_),
        MemberEntry("ORIENTATION", &TaxiPoint::orientation_),
        MemberEntry("BIAS_X", &TaxiPoint::x_),
        MemberEntry("BIAS_Z", &TaxiPoint::y_)
      );
   };
   /** @brief Member declaration. */
   std::vector<TaxiPoint> taxi_points_{};

   /** @brief TaxiParking declaration. */
   struct TaxiParking : ProcessorImpl<TaxiParking> {
      /** @brief class declaration. */
      enum class ParkingType : int32_t {
         /** @brief NONE            = 0, operation. */
         NONE = 0,
         /** @brief RAMP_GA         = 1, operation. */
         RAMP_GA = 1,
         /** @brief RAMP_GA_SMALL   = 2, operation. */
         RAMP_GA_SMALL = 2,
         /** @brief RAMP_GA_MEDIUM  = 3, operation. */
         RAMP_GA_MEDIUM = 3,
         /** @brief RAMP_GA_LARGE   = 4, operation. */
         RAMP_GA_LARGE = 4,
         /** @brief RAMP_CARGO      = 5, operation. */
         RAMP_CARGO = 5,
         /** @brief RAMP_MIL_CARGO  = 6, operation. */
         RAMP_MIL_CARGO = 6,
         /** @brief RAMP_MIL_COMBAT = 7, operation. */
         RAMP_MIL_COMBAT = 7,
         /** @brief GATE_SMALL      = 8, operation. */
         GATE_SMALL = 8,
         /** @brief GATE_MEDIUM     = 9, operation. */
         GATE_MEDIUM = 9,
         /** @brief GATE_HEAVY      = 10, operation. */
         GATE_HEAVY = 10,
         /** @brief DOCK_GA         = 11, operation. */
         DOCK_GA = 11,
         /** @brief FUEL            = 12, operation. */
         FUEL = 12,
         /** @brief VEHICLE         = 13, operation. */
         VEHICLE = 13,
         /** @brief RAMP_GA_EXTRA   = 14, operation. */
         RAMP_GA_EXTRA = 14,
         /** @brief GATE_EXTRA      = 15 operation. */
         GATE_EXTRA = 15
      };
      /** @brief parking_type declaration. */
      ParkingType parking_type_{};

      /** @brief class declaration. */
      enum class Type : int32_t {
         /** @brief NONE                   = 0, operation. */
         NONE = 0,
         /** @brief NORMAL                 = 1, operation. */
         NORMAL = 1,
         /** @brief HOLD_SHORT             = 2, operation. */
         HOLD_SHORT = 2,
         /** @brief ILS_HOLD_SHORT         = 4, operation. */
         ILS_HOLD_SHORT = 4,
         /** @brief HOLD_SHORT_NO_DRAW     = 5, operation. */
         HOLD_SHORT_NO_DRAW = 5,
         /** @brief ILS_HOLD_SHORT_NO_DRAW = 6 operation. */
         ILS_HOLD_SHORT_NO_DRAW = 6
      };
      /** @brief type declaration. */
      Type type_{};

      /** @brief class declaration. */
      enum class Orientation : int32_t {
         /** @brief FORWARD = 0, operation. */
         FORWARD = 0,
         /** @brief REVERSE = 1, operation. */
         REVERSE = 1,
      };
      /** @brief orientation declaration. */
      Orientation orientation_{};

      /** @brief name declaration. */
      int32_t name_{};
      /** @brief suffix declaration. */
      int32_t suffix_{};
      /** @brief number declaration. */
      uint32_t number_{};

      /** @brief heading declaration. */
      float heading_{};
      /** @brief x declaration. */
      float x_{};  // meters offset from airport reference point
      /** @brief y declaration. */
      float y_{};  // meters offset from airport reference point

      using ProcessorImpl::GetProcessor;
      /** @brief MEMBERS declaration. */
      static constexpr auto MEMBERS = std::make_tuple(
        MemberEntry("TYPE", &TaxiParking::parking_type_),
        MemberEntry("TAXI_POINT_TYPE", &TaxiParking::type_),
        MemberEntry("ORIENTATION", &TaxiParking::orientation_),
        MemberEntry("HEADING", &TaxiParking::heading_),
        MemberEntry("BIAS_X", &TaxiParking::x_),
        MemberEntry("BIAS_Z", &TaxiParking::y_),
        MemberEntry("NAME", &TaxiParking::name_),
        MemberEntry("SUFFIX", &TaxiParking::suffix_),
        MemberEntry("NUMBER", &TaxiParking::number_)
      );
   };
   /** @brief Member declaration. */
   std::vector<TaxiParking> taxi_parkings_{};

   /** @brief Return the taxi point nearest to a geographic position.
    *
    * @param position Geographic position to compare against.
    * @return Iterator to the closest taxi point, or end() when none exists. */
   [[nodiscard]] std::vector<TaxiPoint>::const_iterator FindClosestTaxiPoint(
     Coords<2> position
   ) const noexcept;
   /** @brief Return the taxi parking spot nearest to a geographic position.
    *
    * @param position Geographic position to compare against.
    * @return Iterator to the closest parking spot, or end() when none exists. */
   [[nodiscard]] std::vector<TaxiParking>::const_iterator FindClosestParkingPoint(
     Coords<2> position
   ) const noexcept;
   /** @brief Find the shortest navigable taxi route between two taxi points.
    *
    * @param from Iterator to the starting taxi point.
    * @param to Iterator to the destination taxi point.
    * @return Geographic coordinates along the route, or an empty vector when no route exists.
    * @throws std::out_of_range If SimConnect provided a taxi path or route node with an
    * out-of-range point index. */
   [[nodiscard]] std::vector<Coords<2>> GetTaxiPath(
     std::vector<TaxiPoint>::const_iterator from,
     std::vector<TaxiPoint>::const_iterator to
   ) const noexcept(false);

   using ProcessorImpl::GetProcessor;

   /** @brief lat declaration. */
   double lat_{};
   /** @brief lon declaration. */
   double lon_{};
   /** @brief altitude declaration. */
   double altitude_{};

   /** @brief MEMBERS declaration. */
   static constexpr auto MEMBERS = std::make_tuple(
     MemberEntry("LATITUDE", &AirportData::lat_),
     MemberEntry("LONGITUDE", &AirportData::lon_),
     MemberEntry("ALTITUDE", &AirportData::altitude_)
   );
   /** @brief SECTIONS declaration. */
   static constexpr auto SECTIONS = std::make_tuple(
     MemberEntry("RUNWAY", &AirportData::runways_),
     MemberEntry("TAXI_POINT", &AirportData::taxi_points_),
     MemberEntry("TAXI_PARKING", &AirportData::taxi_parkings_),
     MemberEntry("TAXI_NAME", &AirportData::taxi_names_),
     MemberEntry("TAXI_PATH", &AirportData::taxi_paths_)
   );
};

/** @brief Airport declaration. */
struct Airport : ProcessorImpl<Airport> {
   /** @brief data declaration. */
   AirportData data_{};

   using ProcessorImpl::GetProcessor;
   /** @brief SECTIONS declaration. */
   static constexpr auto SECTIONS = std::make_tuple(MemberEntry("AIRPORT", &Airport::data_));
};

}  // namespace smc::facility
