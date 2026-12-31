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

/** @brief SetPanelSize declaration. */
struct SetPanelSize {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief enabled declaration. */
   bool enabled_{};
   /** @brief x declaration. */
   double x_{};
   /** @brief y declaration. */
   double y_{};
   /** @brief width declaration. */
   double width_{};
   /** @brief height declaration. */
   double height_{};
   /** @brief border_scale declaration. */
   double border_scale_{};
   /** @brief dpi_scale declaration. */
   double dpi_scale_{};
   /** @brief menu_dpi_scale declaration. */
   double menu_dpi_scale_{};
   /** @brief caption_bar declaration. */
   bool caption_bar_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__SET_PANEL_SIZE__", &SetPanelSize::header_},

     js::_{"enabled", &SetPanelSize::enabled_},
     js::_{"x", &SetPanelSize::x_},
     js::_{"y", &SetPanelSize::y_},
     js::_{"width", &SetPanelSize::width_},
     js::_{"height", &SetPanelSize::height_},
     js::_{"borderScale", &SetPanelSize::border_scale_},
     js::_{"dpiScale", &SetPanelSize::dpi_scale_},
     js::_{"menuDpiScale", &SetPanelSize::menu_dpi_scale_},
     js::_{"captionBar", &SetPanelSize::caption_bar_},
   };
};

/** @brief GetPanelSize declaration. */
struct GetPanelSize {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__GET_PANEL_SIZE__", &GetPanelSize::header_},
   };
};

}  // namespace ws::msg

extern template void js::JsonImpl<ws::msg::SetPanelSize>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::GetPanelSize>(); ///< @brief Explicit central JSON instantiation declaration.
