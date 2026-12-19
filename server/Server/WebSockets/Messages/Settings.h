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
#include <cstdint>
#include <optional>
#include <string>
#include <tuple>
#include <vector>

namespace ws::msg {

struct Color {
   uint8_t red_{};
   uint8_t green_{};
   uint8_t blue_{};
   uint8_t alpha_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"red", &Color::red_},
     js::_{"green", &Color::green_},
     js::_{"blue", &Color::blue_},
     js::_{"alpha", &Color::alpha_},
   };
};

struct LayerSetting {
   bool                  active_{};
   bool                  enabled_{};
   std::optional<double> min_zoom_{};
   std::optional<double> max_zoom_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"active", &LayerSetting::active_},
     js::_{"enabled", &LayerSetting::enabled_},
     js::_{"minZoom", &LayerSetting::min_zoom_},
     js::_{"maxZoom", &LayerSetting::max_zoom_},
   };
};

struct AirportsSetting : LayerSetting {
   bool hard_runway_{};
   bool soft_runway_{};
   bool water_runway_{};
   bool private_{};
   bool helipads_{};

   static constexpr js::Proto PROTOTYPE{js::Extend{
     LayerSetting::PROTOTYPE,

     js::_{"hardRunway", &AirportsSetting::hard_runway_},
     js::_{"softRunway", &AirportsSetting::soft_runway_},
     js::_{"waterRunway", &AirportsSetting::water_runway_},
     js::_{"private", &AirportsSetting::private_},
     js::_{"helipads", &AirportsSetting::helipads_},
   }};
};

/** @brief How one row travels: through the server, or to the instances of this client. */
struct SyncChoice {
   /** @brief Setting or leaf path the choice applies to, such as `azba` or `azba.minZoom`. */
   std::string name_{};
   bool        global_{};
   bool        local_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"name", &SyncChoice::name_},
     js::_{"global", &SyncChoice::global_},
     js::_{"local", &SyncChoice::local_},
   };
};

/**
 * @brief One point of a consumption chart.
 *
 * A pair of the altitude and the consumption at each temperature, which is how the clients
 * keep it. The server only relays it: the meaning of the numbers is owned by the clients.
 */
using FuelPoint = std::tuple<double, std::vector<std::tuple<double, double>>>;

/** @brief One thrust line of a consumption chart: its thrust and its points. */
using FuelLine = std::tuple<double, std::vector<FuelPoint>>;

/** @brief Consumption chart saved by the clients under a name the user chooses. */
struct FuelPreset {
   std::string           name_{};
   std::vector<FuelLine> curve_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"name", &FuelPreset::name_},
     js::_{"curve", &FuelPreset::curve_},
   };
};

/** @brief Deviation chart saved by the clients under a name the user chooses. */
struct DeviationPreset {
   std::string                             name_{};
   std::vector<std::tuple<double, double>> curve_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"name", &DeviationPreset::name_},
     js::_{"curve", &DeviationPreset::curve_},
   };
};

struct SettingsResult {
   double      default_speed_{};
   std::string sia_auth_{};
   std::string sia_addr_{};
   std::string sia_azba_addr_{};
   std::string sia_azba_date_addr_{};

   LayerSetting    azba_{};
   LayerSetting    plane_{};
   AirportsSetting airports_{};

   LayerSetting oaci_{};
   LayerSetting germany_{};
   LayerSetting openaipmaps_{};
   LayerSetting openflightmaps_{};
   LayerSetting openflightmaps_base_{};
   LayerSetting us_sectional_{};
   LayerSetting us_ifr_high_{};
   LayerSetting us_ifr_low_{};
   LayerSetting opentopo_{};
   LayerSetting mapforfree_{};
   LayerSetting googlemap_{};
   LayerSetting openstreet_{};

   struct Map {
      struct Text {
         double max_size_{};
         double min_size_{};
         double border_size_{};
         Color  color_{};
         Color  border_color_{};

         static constexpr js::Proto PROTOTYPE{
           js::_{"maxSize", &Text::max_size_},
           js::_{"minSize", &Text::min_size_},
           js::_{"borderSize", &Text::border_size_},
           js::_{"color", &Text::color_},
           js::_{"borderColor", &Text::border_color_},
         };
      };
      Text text_{};

      struct Azba {
         Color  inactive_high_color_{};
         Color  inactive_low_color_{};
         Color  active_high_color_{};
         Color  active_low_color_{};
         double range_{};

         static constexpr js::Proto PROTOTYPE{
           js::_{"inactiveHighColor", &Azba::inactive_high_color_},
           js::_{"inactiveLowColor", &Azba::inactive_low_color_},
           js::_{"activeHighColor", &Azba::active_high_color_},
           js::_{"activeLowColor", &Azba::active_low_color_},
           js::_{"range", &Azba::range_},
         };
      };
      Azba azba_{};

      double marker_size_{};

      static constexpr js::Proto PROTOTYPE{
        js::_{"text", &Map::text_},
        js::_{"azba", &Map::azba_},
        js::_{"markerSize", &Map::marker_size_},
      };
   };

   Map map_{};

   /* The charts of the aircraft, exchanged like the other settings. They are optional so a
    * settings document written by an older release, or sent by an older client, still
    * parses: the server only relays them, the clients own their meaning. */
   std::optional<std::vector<FuelPreset>>                 fuel_presets_{};
   std::optional<std::string>                             fuel_preset_{};
   std::optional<std::vector<FuelLine>>                   fuel_curve_{};
   std::optional<std::vector<DeviationPreset>>            deviation_presets_{};
   std::optional<std::string>                             deviation_preset_{};
   std::optional<std::vector<std::tuple<double, double>>> deviation_curve_{};

   /* How each row travels, by setting or leaf path: always exchanged, so every client agrees
    * on what is shared. */
   std::vector<SyncChoice> sync_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"defaultSpeed", &SettingsResult::default_speed_},
     js::_{"SIAAuth", &SettingsResult::sia_auth_},
     js::_{"SIAAddr", &SettingsResult::sia_addr_},
     js::_{"SIAAZBAAddr", &SettingsResult::sia_azba_addr_},
     js::_{"SIAAZBADateAddr", &SettingsResult::sia_azba_date_addr_},
     js::_{"azba", &SettingsResult::azba_},
     js::_{"plane", &SettingsResult::plane_},
     js::_{"airports", &SettingsResult::airports_},
     js::_{"OACI", &SettingsResult::oaci_},
     js::_{"germany", &SettingsResult::germany_},
     js::_{"openaipmaps", &SettingsResult::openaipmaps_},
     js::_{"openflightmaps", &SettingsResult::openflightmaps_},
     js::_{"openflightmapsBase", &SettingsResult::openflightmaps_base_},
     js::_{"USSectional", &SettingsResult::us_sectional_},
     js::_{"USIFRHigh", &SettingsResult::us_ifr_high_},
     js::_{"USIFRLow", &SettingsResult::us_ifr_low_},
     js::_{"opentopo", &SettingsResult::opentopo_},
     js::_{"mapforfree", &SettingsResult::mapforfree_},
     js::_{"googlemap", &SettingsResult::googlemap_},
     js::_{"openstreet", &SettingsResult::openstreet_},
     js::_{"map", &SettingsResult::map_},
     js::_{"fuelPresets", &SettingsResult::fuel_presets_},
     js::_{"fuelPreset", &SettingsResult::fuel_preset_},
     js::_{"fuelCurve", &SettingsResult::fuel_curve_},
     js::_{"deviationPresets", &SettingsResult::deviation_presets_},
     js::_{"deviationPreset", &SettingsResult::deviation_preset_},
     js::_{"deviationCurve", &SettingsResult::deviation_curve_},
     js::_{"sync", &SettingsResult::sync_},
   };
};

struct Settings {
   bool header_{true};

   std::size_t id_{};

   SettingsResult result_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"__SETTINGS__", &Settings::header_},

     js::_{"id", &Settings::id_},
     js::_{"result", &Settings::result_},
   };
};

struct SetSettings {
   bool header_{true};

   SettingsResult value_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"__SET_SETTINGS__", &SetSettings::header_},

     js::_{"value", &SetSettings::value_},
   };
};

struct GetSettings {
   bool header_{true};

   std::size_t id_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"__GET_SETTINGS__", &GetSettings::header_},

     js::_{"id", &GetSettings::id_},
   };
};
}  // namespace ws::msg

namespace ws::msg::settings {

/**
 * @brief One synchronised leaf setting, with the timestamp of its last change.
 *
 * Settings shared between the embedded EFB, the web EFB and the app EFB are merged leaf
 * by leaf, so `name` is the dotted path of a single leaf ("map.azba.range") rather than a
 * whole subtree. Every leaf carries its own timestamp: the server keeps the most recent
 * value per path and relays the changes, so clients edited while disconnected are merged
 * instead of overwriting each other.
 *
 * `value` is transported as a string; its type is owned by the clients, which decode it
 * from their local defaults. An array leaf is sent as its JSON text and replaced as a
 * whole, so its elements are never merged. `date` is in milliseconds and the higher value
 * wins.
 */
struct Entry {
   std::string name_{};
   std::string value_{};
   std::size_t date_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"name", &Entry::name_},
     js::_{"value", &Entry::value_},
     js::_{"date", &Entry::date_},
   };
};

/**
 * @brief Publish the leaves this client changed, or request the current state.
 *
 * An empty `entries_` is a pull request: the server answers with everything newer than
 * `since_`, which is the date of the last sync of the requester. A `since_` of 0 therefore asks
 * for the whole state, which is what a client that just started sends, and the others keep the
 * answer small enough to be sent on every reconnection.
 */
struct SyncSettings {
   bool header_{true};

   std::vector<Entry> entries_{};

   /** @brief Date of the last sync: only the leaves newer than it are sent back.
    *
    * Optional so a client built before it existed is still served the whole state, which is
    * what a missing watermark means.
    */
   std::optional<std::size_t> since_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"__SYNC_SETTINGS__", &SyncSettings::header_},

     js::_{"entries", &SyncSettings::entries_},
     js::_{"since", &SyncSettings::since_},
   };
};

/**
 * @brief Relay accepted leaves to every client, or hand the caller what it must adopt.
 *
 * The same message acknowledges a sender: a client stops republishing an entry once it
 * has seen it come back with at least its own timestamp, so a rejected value cannot
 * overwrite a more recent one.
 */
struct SyncedSettings {
   bool header_{true};

   std::vector<Entry> entries_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"__SYNCED_SETTINGS__", &SyncedSettings::header_},

     js::_{"entries", &SyncedSettings::entries_},
   };
};

}  // namespace ws::msg::settings
