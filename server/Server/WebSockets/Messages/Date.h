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

namespace ws::msg {

struct GetDate {
   bool header_{true};

   std::size_t id_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"__GET_DATE__", &GetDate::header_},

     js::_{"id", &GetDate::id_}
   };
};

struct Date {
   bool header_{true};

   std::size_t id_{};

   struct Result {
      std::size_t date_{};
      int64_t     timezone_{};

      static constexpr js::Proto PROTOTYPE{
        js::_{"date", &Result::date_},
        js::_{"timezone", &Result::timezone_},
      };
   } result_;

   static constexpr js::Proto PROTOTYPE{
     js::_{"__DATE_RESPONSE__", &Date::header_},

     js::_{"id", &Date::id_},
     js::_{"result", &Date::result_},
   };
};

}  // namespace ws::msg
