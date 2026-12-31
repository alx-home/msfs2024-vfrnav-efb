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
#include <utility>
#include <vector>

namespace ws::msg {

/** @brief VorProperty declaration. */
struct VorProperty {
   /** @brief Member declaration. */
   std::string ident_{};
   /** @brief freq declaration. */
   double freq_{};
   /** @brief obs declaration. */
   double obs_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"ident", &VorProperty::ident_},
     js::_{"freq", &VorProperty::freq_},
     js::_{"obs", &VorProperty::obs_},
   };
};

/** @brief WindProperty declaration. */
struct WindProperty {
   /** @brief direction declaration. */
   double direction_{};
   /** @brief speed declaration. */
   double speed_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"direction", &WindProperty::direction_},
     js::_{"speed", &WindProperty::speed_},
   };
};

/** @brief Duration declaration. */
struct Duration {
   /** @brief days declaration. */
   double days_{};
   /** @brief hours declaration. */
   double hours_{};
   /** @brief minutes declaration. */
   double minutes_{};
   /** @brief seconds declaration. */
   double seconds_{};
   /** @brief full declaration. */
   double full_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"days", &Duration::days_},
     js::_{"hours", &Duration::hours_},
     js::_{"minutes", &Duration::minutes_},
     js::_{"seconds", &Duration::seconds_},
     js::_{"full", &Duration::full_},
   };
};

/** @brief NavProperties declaration. */
struct NavProperties {
   /** @brief active declaration. */
   bool active_{};

   /** @brief altitude declaration. */
   double altitude_{};
   /** @brief vor declaration. */
   VorProperty vor_{};
   /** @brief wind declaration. */
   WindProperty wind_{};
   /** @brief ias declaration. */
   double ias_{};
   /** @brief oat declaration. */
   double oat_{};
   /** @brief dist declaration. */
   double dist_{};
   /** @brief dur declaration. */
   Duration dur_{};
   /** @brief tc declaration. */
   double tc_{};
   /** @brief ch declaration. */
   double ch_{};
   /** @brief mh declaration. */
   double mh_{};
   /** @brief dev declaration. */
   double dev_{};
   /** @brief gs declaration. */
   double gs_{};
   /** @brief tas declaration. */
   double tas_{};
   /** @brief ata declaration. */
   double ata_{};
   /** @brief conso declaration. */
   double conso_{};
   /** @brief cur_fuel declaration. */
   double cur_fuel_{};
   /** @brief mag_var declaration. */
   double mag_var_{};
   /** @brief Member declaration. */
   std::string remark_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"active", &NavProperties::active_},
     js::_{"altitude", &NavProperties::altitude_},
     js::_{"vor", &NavProperties::vor_},
     js::_{"wind", &NavProperties::wind_},
     js::_{"ias", &NavProperties::ias_},
     js::_{"oat", &NavProperties::oat_},
     js::_{"dist", &NavProperties::dist_},
     js::_{"dur", &NavProperties::dur_},
     js::_{"TC", &NavProperties::tc_},
     js::_{"CH", &NavProperties::ch_},
     js::_{"MH", &NavProperties::mh_},
     js::_{"dev", &NavProperties::dev_},
     js::_{"GS", &NavProperties::gs_},
     js::_{"tas", &NavProperties::tas_},
     js::_{"ata", &NavProperties::ata_},
     js::_{"conso", &NavProperties::conso_},
     js::_{"curFuel", &NavProperties::cur_fuel_},
     js::_{"magVar", &NavProperties::mag_var_},
     js::_{"remark", &NavProperties::remark_},
   };
};

/** @brief NavData declaration. */
struct NavData {
   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief Member declaration. */
   std::string name_{};
   /** @brief Member declaration. */
   std::string short_name_{};
   /** @brief Member declaration. */
   std::size_t order_{};
   /** @brief Member declaration. */
   std::optional<bool> active_{};
   /** @brief Member declaration. */
   std::vector<std::array<double, 2>> coords_{};
   /** @brief Member declaration. */
   std::vector<NavProperties> properties_{};
   /** @brief Member declaration. */
   std::vector<std::string> waypoints_{};
   /** @brief loaded_fuel declaration. */
   double loaded_fuel_{};
   /** @brief departure_time declaration. */
   double departure_time_{};
   /** @brief taxi_time declaration. */
   double taxi_time_{};
   /** @brief taxi_conso declaration. */
   double taxi_conso_{};
   /** @brief Member declaration. */
   std::string link_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"id", &NavData::id_},
     js::_{"name", &NavData::name_},
     js::_{"shortName", &NavData::short_name_},
     js::_{"order", &NavData::order_},
     js::_{"active", &NavData::active_},
     js::_{"coords", &NavData::coords_},
     js::_{"properties", &NavData::properties_},
     js::_{"waypoints", &NavData::waypoints_},
     js::_{"loadedFuel", &NavData::loaded_fuel_},
     js::_{"departureTime", &NavData::departure_time_},
     js::_{"taxiTime", &NavData::taxi_time_},
     js::_{"taxiConso", &NavData::taxi_conso_},
     js::_{"link", &NavData::link_},
   };
};

/** @brief FuelCurve declaration. */
struct FuelCurve {
   /** @brief alt declaration. */
   uint16_t alt_{};
   /** @brief Member declaration. */
   std::vector<std::pair<int16_t, uint16_t>> values_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"alt", &FuelCurve::alt_},
     js::_{"values", &FuelCurve::values_},
   };
};

/** @brief FuelCurves declaration. */
struct FuelCurves {
   /** @brief thrust declaration. */
   uint16_t thrust_{};
   /** @brief Member declaration. */
   std::vector<FuelCurve> curves_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"thrust", &FuelCurves::thrust_},
     js::_{"curves", &FuelCurves::curves_},
   };
};

/** @brief ExportNav declaration. */
struct ExportNav {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::vector<NavData> data_{};
   /** @brief Member declaration. */
   std::vector<std::array<double, 2>> deviation_curve_{};
   /** @brief Member declaration. */
   std::string deviation_preset_{};
   /** @brief Member declaration. */
   std::vector<FuelCurves> fuel_curve_{};
   /** @brief Member declaration. */
   std::string fuel_preset_{};
   /** @brief js declaration. */
   js::Enum<"gal", "liter"> fuel_unit_{"gal"};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__EXPORT_NAV__", &ExportNav::header_},
     js::_{"data", &ExportNav::data_},
     js::_{"deviationCurve", &ExportNav::deviation_curve_},
     js::_{"deviationPreset", &ExportNav::deviation_preset_},
     js::_{"fuelUnit", &ExportNav::fuel_unit_},
     js::_{"fuelCurve", &ExportNav::fuel_curve_},
     js::_{"fuelPreset", &ExportNav::fuel_preset_},
   };
};

/** @brief ImportNav declaration. */
struct ImportNav {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__IMPORT_NAV__", &ImportNav::header_},
   };
};

}  // namespace ws::msg

extern template void js::JsonImpl<ws::msg::Duration>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::NavData>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::FuelCurves>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::ImportNav>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::VorProperty>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::WindProperty>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::NavProperties>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::FuelCurve>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::ExportNav>(); ///< @brief Explicit central JSON instantiation declaration.
