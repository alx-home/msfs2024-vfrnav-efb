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
#include <vector>

namespace ws::msg {

struct GetFuel {
   bool header_{true};

   std::size_t id_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"__GET_FUEL__", &GetFuel::header_},

     js::_{"id", &GetFuel::id_},
   };
};

struct Tank {
   std::size_t capacity_{};
   std::size_t value_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"capacity", &Tank::capacity_},
     js::_{"value", &Tank::value_},
   };
};

struct Fuel {
   bool header_{true};

   std::size_t       id_{};
   std::vector<Tank> result_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"__FUEL__", &Fuel::header_},

     js::_{"id", &Fuel::id_},
     js::_{"result", &Fuel::result_},
   };
};

namespace fuel {
struct Preset {
   std::string name_{};
   std::size_t date_{};
   bool        remove_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"name", &Preset::name_},
     js::_{"date", &Preset::date_},
     js::_{"remove", &Preset::remove_},
   };
};

struct Presets {
   bool header_{true};

   std::vector<Preset> data_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"__FUEL_PRESETS__", &Presets::header_},

     js::_{"data", &Presets::data_},
   };
};

struct DeletePreset {
   bool header_{true};

   std::string name_{};
   std::size_t date_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"__DELETE_FUEL_PRESET__", &DeletePreset::header_},

     js::_{"name", &DeletePreset::name_},
     js::_{"date", &DeletePreset::date_},
   };
};

struct GetPresets {
   bool header_{true};

   static constexpr js::Proto PROTOTYPE{
     js::_{"__GET_FUEL_PRESETS__", &GetPresets::header_},
   };
};

struct Points {
   int16_t                                 alt_{};
   std::vector<std::tuple<int16_t, float>> values_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"alt", &Points::alt_},
     js::_{"values", &Points::values_},
   };
};

struct Curve {
   std::size_t         thrust_;
   std::vector<Points> points_;

   static constexpr js::Proto PROTOTYPE{
     js::_{"thrust", &Curve::thrust_},
     js::_{"points", &Curve::points_},
   };
};

struct Curves {
   bool header_{true};

   std::string        name_{};
   std::size_t        date_{};
   std::vector<Curve> curve_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"__FUEL_CURVE__", &Curves::header_},

     js::_{"name", &Curves::name_},
     js::_{"date", &Curves::date_},
     js::_{"curve", &Curves::curve_},
   };
};

struct GetCurve {
   bool header_{true};

   std::string name_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"__GET_FUEL_CURVE__", &GetCurve::header_},

     js::_{"name", &GetCurve::name_},
   };
};

struct DefaultPreset {
   bool header_{true};

   std::string name_{};
   std::size_t date_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"__DEFAULT_FUEL_PRESET__", &DefaultPreset::header_},

     js::_{"name", &DefaultPreset::name_},
     js::_{"date", &DefaultPreset::date_},
   };
};

}  // namespace fuel
}  // namespace ws::msg
