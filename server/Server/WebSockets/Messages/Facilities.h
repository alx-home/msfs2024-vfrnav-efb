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
#include <string>
#include <vector>

namespace ws::msg {

struct GetFacilities {
   bool header_{true};

   std::size_t id_{};
   double      lat_{};
   double      lon_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"__GET_FACILITIES__", &GetFacilities::header_},

     js::_{"id", &GetFacilities::id_},
     js::_{"lat", &GetFacilities::lat_},
     js::_{"lon", &GetFacilities::lon_},
   };
};

struct GetIcaos {
   bool header_{true};

   std::size_t id_{};
   std::string icao_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"__GET_ICAOS__", &GetIcaos::header_},

     js::_{"id", &GetIcaos::id_},
     js::_{"icao", &GetIcaos::icao_},
   };
};

struct GetLatLon {
   bool header_{true};

   std::size_t id_{};
   std::string icao_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"__GET_LAT_LON__", &GetLatLon::header_},

     js::_{"id", &GetLatLon::id_},
     js::_{"icao", &GetLatLon::icao_},
   };
};

struct LatLonResult {
   std::string icao_{};
   double      lat_{};
   double      lon_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"icao", &LatLonResult::icao_},
     js::_{"lat", &LatLonResult::lat_},
     js::_{"lon", &LatLonResult::lon_},
   };
};

struct LatLon {
   bool header_{true};

   std::size_t   id_{};
   LatLonResult result_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"__LAT_LON__", &LatLon::header_},

     js::_{"id", &LatLon::id_},
     js::_{"result", &LatLon::result_},
   };
};

struct Frequency {
   std::string name_{};
   std::string icao_{};
   double      value_{};
   std::size_t type_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"name", &Frequency::name_},
     js::_{"icao", &Frequency::icao_},
     js::_{"value", &Frequency::value_},
     js::_{"type", &Frequency::type_},
   };
};

struct Runway {
   std::string designation_{};
   double      length_{};
   double      width_{};
   double      direction_{};
   double      elevation_{};
   std::size_t surface_{};
   double      latitude_{};
   double      longitude_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"designation", &Runway::designation_},
     js::_{"length", &Runway::length_},
     js::_{"width", &Runway::width_},
     js::_{"direction", &Runway::direction_},
     js::_{"elevation", &Runway::elevation_},
     js::_{"surface", &Runway::surface_},
     js::_{"latitude", &Runway::latitude_},
     js::_{"longitude", &Runway::longitude_},
   };
};

struct GetFacility {
   bool header_{true};

   std::size_t id_{};
   std::string icao_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"__GET_FACILITY__", &GetFacility::header_},

     js::_{"id", &GetFacility::id_},
     js::_{"icao", &GetFacility::icao_},
   };
};

struct Facility {
   bool header_{true};

   std::size_t id_{};

   std::string
     result_{};  //@todo improve json parser performance to avoid stringifying the whole object

   static constexpr js::Proto PROTOTYPE{
     js::_{"__FACILITY__", &Facility::header_},

     js::_{"id", &Facility::id_},
     js::_{"result", &Facility::result_},
   };
};

struct Facilities {
   bool header_{true};

   std::size_t              id_{};
   std::vector<std::string> facilities_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"__FACILITIES__", &Facilities::header_},

     js::_{"id", &Facilities::id_},
     js::_{"result", &Facilities::facilities_},
   };
};

struct Icaos {
   bool header_{true};

   std::size_t              id_{};
   std::vector<std::string> result_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"__ICAOS__", &Icaos::header_},

     js::_{"id", &Icaos::id_},
     js::_{"result", &Icaos::result_},
   };
};

}  // namespace ws::msg
