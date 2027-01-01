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

#include <cstddef>
#include <vector>

namespace ws::msg {
/** @brief HelloWorld declaration. */
struct HelloWorld {
   /** @brief js declaration. */
   js::Enum<"EFB", "Web", "Server"> type_{"Server"};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__HELLO_WORLD__", &HelloWorld::type_},
   };
};

/** @brief ByeBye declaration. */
struct ByeBye {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__BYE_BYE__", &ByeBye::header_},
   };
};

/** @brief SetId declaration. */
struct SetId {
   /** @brief Member declaration. */
   std::size_t id_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__SET_ID__", &SetId::id_},
   };
};

/** @brief ServerState declaration. */
struct ServerState {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief state declaration. */
   bool state_{false};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__SERVER_STATE__", &ServerState::header_},
     js::_{"state", &ServerState::state_},
   };
};

/** @brief GetServerState declaration. */
struct GetServerState {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__GET_SERVER_STATE__", &GetServerState::header_},
   };
};

/** @brief EFBState declaration. */
struct EFBState {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief state declaration. */
   bool state_{false};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__EFB_STATE__", &EFBState::header_},
     js::_{"state", &EFBState::state_},
   };
};

/** @brief GetEFBState declaration. */
struct GetEFBState {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__GET_EFB_STATE__", &GetEFBState::header_},
   };
};

}  // namespace ws::msg

#include "Facilities.h"
#include "Files.h"
#include "Fuel.h"
#include "GetMetar.h"
#include "NavData.h"
#include "Pdfs.h"
#include "PlanePos.h"
#include "Records.h"
#include "Settings.h"
#include "Date.h"
#include "ATCId.h"
#include "Panel.h"
#include "Lang.h"

namespace ws {

/** @brief Type alias. */
using Message = std::variant<
  msg::ATCId,
  msg::ByeBye,
  msg::Date,
  msg::EditRecord,
  msg::EFBState,
  msg::ExportNav,
  msg::ExportPdfs,
  msg::Facilities,
  msg::Facility,
  msg::FileBlob,
  msg::FileExists,
  msg::FileExistsResponse,
  msg::Fuel,
  msg::GetATCId,
  msg::GetDate,
  msg::GetEFBState,
  msg::GetFacilities,
  msg::GetFacility,
  msg::GetFile,
  msg::GetFileResponse,
  msg::GetFuel,
  msg::GetIcaos,
  msg::GetLatLon,
  msg::GetMetar,
  msg::GetPlaneBlob,
  msg::GetRecords,
  msg::GetServerState,
  msg::GetSettings,
  msg::HelloWorld,
  msg::Icaos,
  msg::ImportNav,
  msg::lang::GetLang,
  msg::lang::GetLangResponse,
  msg::lang::SetLang,
  msg::lang::WatchLang,
  msg::LatLon,
  msg::Metar,
  msg::OpenFile,
  msg::OpenFileResponse,
  msg::PdfBlob,
  msg::PdfProcessed,
  msg::SaveFile,
  msg::SaveFileResponse,
  msg::PlaneBlob,
  msg::PlanePos,
  msg::Records,
  msg::RemoveRecord,
  msg::ServerState,
  msg::SetId,
  msg::SetSettings,
  msg::Settings,
  msg::SetPanelSize,
  msg::GetPanelSize,
  msg::settings::SyncSettings,
  msg::settings::SyncedSettings>;

/** @brief Proxy declaration. */
struct Proxy {
   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief content declaration. */
   Message content_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"id", &Proxy::id_},
     js::_{"content", &Proxy::content_},
   };
};

}  // namespace ws

extern template void js::JsonImpl<ws::msg::SetId>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::GetServerState>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::GetEFBState>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::HelloWorld>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::ByeBye>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::ServerState>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::EFBState>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::Proxy>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::Message>(); ///< @brief Explicit central JSON instantiation declaration.
