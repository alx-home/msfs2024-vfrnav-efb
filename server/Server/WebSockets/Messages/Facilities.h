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

/** @brief GetFacilities declaration. */
struct GetFacilities {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief lat declaration. */
   double lat_{};
   /** @brief lon declaration. */
   double lon_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__GET_FACILITIES__", &GetFacilities::header_},

     js::_{"id", &GetFacilities::id_},
     js::_{"lat", &GetFacilities::lat_},
     js::_{"lon", &GetFacilities::lon_},
   };
};

/** @brief GetIcaos declaration. */
struct GetIcaos {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief Member declaration. */
   std::string icao_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__GET_ICAOS__", &GetIcaos::header_},

     js::_{"id", &GetIcaos::id_},
     js::_{"icao", &GetIcaos::icao_},
   };
};

/** @brief GetLatLon declaration. */
struct GetLatLon {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief Member declaration. */
   std::string icao_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__GET_LAT_LON__", &GetLatLon::header_},

     js::_{"id", &GetLatLon::id_},
     js::_{"icao", &GetLatLon::icao_},
   };
};

/** @brief LatLonResult declaration. */
struct LatLonResult {
   /** @brief Member declaration. */
   std::string icao_{};
   /** @brief lat declaration. */
   double lat_{};
   /** @brief lon declaration. */
   double lon_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"icao", &LatLonResult::icao_},
     js::_{"lat", &LatLonResult::lat_},
     js::_{"lon", &LatLonResult::lon_},
   };
};

/** @brief LatLon declaration. */
struct LatLon {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief result declaration. */
   LatLonResult result_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__LAT_LON__", &LatLon::header_},

     js::_{"id", &LatLon::id_},
     js::_{"result", &LatLon::result_},
   };
};

/** @brief Frequency declaration. */
struct Frequency {
   /** @brief Member declaration. */
   std::string name_{};
   /** @brief Member declaration. */
   std::string icao_{};
   /** @brief value declaration. */
   double value_{};
   /** @brief Member declaration. */
   std::size_t type_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"name", &Frequency::name_},
     js::_{"icao", &Frequency::icao_},
     js::_{"value", &Frequency::value_},
     js::_{"type", &Frequency::type_},
   };
};

/** @brief Runway declaration. */
struct Runway {
   /** @brief Member declaration. */
   std::string designation_{};
   /** @brief length declaration. */
   double length_{};
   /** @brief width declaration. */
   double width_{};
   /** @brief direction declaration. */
   double direction_{};
   /** @brief elevation declaration. */
   double elevation_{};
   /** @brief Member declaration. */
   std::size_t surface_{};
   /** @brief latitude declaration. */
   double latitude_{};
   /** @brief longitude declaration. */
   double longitude_{};

   /** @brief JSON prototype metadata for this message type. */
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

/** @brief GetFacility declaration. */
struct GetFacility {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief Member declaration. */
   std::string icao_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__GET_FACILITY__", &GetFacility::header_},

     js::_{"id", &GetFacility::id_},
     js::_{"icao", &GetFacility::icao_},
   };
};

/** @brief Facility declaration. */
struct Facility {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};

   /** @brief Serialized airport facility JSON payload relayed to clients. */
   std::string result_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__FACILITY__", &Facility::header_},

     js::_{"id", &Facility::id_},
     js::_{"result", &Facility::result_},
   };
};

/** @brief Facilities declaration. */
struct Facilities {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief Member declaration. */
   std::vector<std::string> facilities_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__FACILITIES__", &Facilities::header_},

     js::_{"id", &Facilities::id_},
     js::_{"result", &Facilities::facilities_},
   };
};

/** @brief Icaos declaration. */
struct Icaos {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief Member declaration. */
   std::vector<std::string> result_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__ICAOS__", &Icaos::header_},

     js::_{"id", &Icaos::id_},
     js::_{"result", &Icaos::result_},
   };
};

}  // namespace ws::msg

extern template void js::JsonImpl<ws::msg::GetLatLon>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::LatLon>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::Runway>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::Facility>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::Icaos>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::GetFacilities>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::GetIcaos>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::LatLonResult>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::Frequency>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::GetFacility>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::Facilities>(); ///< @brief Explicit central JSON instantiation declaration.
