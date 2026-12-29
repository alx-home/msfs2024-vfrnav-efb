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

#include <windows/Registry/Registry.h>

namespace registry {

template <Store STORE, class PARENT>
class Settings : public Key<STORE, "MSFS2024 VFRNav' Server", PARENT, true> {
public:
   Settings() = default;

   /** @brief Member declaration. */
   Value<std::string, Settings, "LaunchMode">             launch_mode_;
   /** @brief Member declaration. */
   Value<std::string, Settings, "Community">              community_;
   /** @brief Member declaration. */
   Value<std::string, Settings, "Addon">                  addon_;
   /** @brief Member declaration. */
   Value<std::string, Settings, "Install">                destination_;
   /** @brief Member declaration. */
   Value<std::string, Settings, "DefaultPuelPreset">      default_fuel_preset_;
   /** @brief Member declaration. */
   Value<std::string, Settings, "DefaultDeviationPreset"> default_deviation_preset_;
   /** @brief auto_start_server declaration. */
   Value<bool, Settings, "AutoStartServer">               auto_start_server_;
   /** @brief server_port declaration. */
   Value<uint16_t, Settings, "ServerPort">                server_port_;
   /** @brief career_notice_dismissed declaration. */
   Value<bool, Settings, "CareerNoticeDismissed">         career_notice_dismissed_;
   /** @brief restart_notice_dismissed declaration. */
   Value<bool, Settings, "RestartNoticeDismissed">        restart_notice_dismissed_;

   /** @brief Member declaration. */
   Value<std::string, Settings, "Lang">     lang_;
   /** @brief Member declaration. */
   Value<std::size_t, Settings, "LangDate"> lang_date_;

   /** @brief VALUES declaration. */
   static constexpr Values VALUES{
     &Settings::launch_mode_,
     &Settings::community_,
     &Settings::addon_,
     &Settings::destination_,
     &Settings::default_fuel_preset_,
     &Settings::default_deviation_preset_,
     &Settings::auto_start_server_,
     &Settings::server_port_,
     &Settings::career_notice_dismissed_,
     &Settings::restart_notice_dismissed_,
     &Settings::lang_,
     &Settings::lang_date_,
   };
   /** @brief KEYS declaration. */
   static constexpr KeysPtr<> KEYS{};
};

}  // namespace registry
