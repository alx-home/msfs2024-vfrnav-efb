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

#include <MSFS/MSFS.h>
#include <MSFS/MSFS_CommBus.h>

#include <deque>
#include <fstream>
#include <memory>
#include <iostream>
#include <string>
#include <optional>
#include <string_view>

/** @brief STORE_FLIGHTS_EVENT declaration. */
inline constexpr char const* STORE_FLIGHTS_EVENT{"VFRNAV_STORE_FLIGHTS"};
/** @brief GET_FLIGHTS_EVENT declaration. */
inline constexpr char const* GET_FLIGHTS_EVENT{"VFRNAV_GET_FLIGHTS"};

/** @brief GET_LAST_SAVED_BLOB_ID_EVENT declaration. */
inline constexpr char const* GET_LAST_SAVED_BLOB_ID_EVENT{"VFRNAV_GET_LAST_SAVED_BLOB_ID"};
/** @brief STORE_LAST_SAVED_BLOB_ID_EVENT declaration. */
inline constexpr char const* STORE_LAST_SAVED_BLOB_ID_EVENT{"VFRNAV_STORE_LAST_SAVED_BLOB_ID"};
/** @brief GET_CURRENT_BLOB_ID_EVENT declaration. */
inline constexpr char const* GET_CURRENT_BLOB_ID_EVENT{"VFRNAV_GET_CURRENT_BLOB_ID"};
/** @brief STORE_CURRENT_BLOB_ID_EVENT declaration. */
inline constexpr char const* STORE_CURRENT_BLOB_ID_EVENT{"VFRNAV_STORE_CURRENT_BLOB_ID"};
/** @brief CommBus requests for the persisted cockpit-tablet input bindings. */
inline constexpr char const* GET_TABLET_SHORTCUT_EVENT{"VFRNAV_GET_TABLET_SHORTCUT"};
/** @brief SET_TABLET_SHORTCUT_EVENT declaration. */
inline constexpr char const* SET_TABLET_SHORTCUT_EVENT{"VFRNAV_SET_TABLET_SHORTCUT"};
/** @brief TABLET_JOYSTICK_EVENT declaration. */
inline constexpr char const* TABLET_JOYSTICK_EVENT{"VFRNAV_TABLET_JOYSTICK"};
/** @brief GET_PORT_EVENT declaration. */
inline constexpr char const* GET_PORT_EVENT{"VFRNAV_GET_PORT"};

/** @brief STORE_BLOB_EVENT declaration. */
inline constexpr char const* STORE_BLOB_EVENT{"VFRNAV_STORE_BLOB"};
/** @brief DELETE_BLOB_EVENT declaration. */
inline constexpr char const* DELETE_BLOB_EVENT{"VFRNAV_DELETE_BLOB"};
/** @brief GET_BLOB_EVENT declaration. */
inline constexpr char const* GET_BLOB_EVENT{"VFRNAV_GET_BLOB"};
/** @brief RESPONSE_EVENT declaration. */
inline constexpr char const* RESPONSE_EVENT{"VFRNAV_WASM_RESPONSE"};
/** @brief WASM_INIT declaration. */
inline constexpr char const* WASM_INIT{"VFRNAV_WASM_INIT"};
/** @brief OUTPUT_FOLDER declaration. */
inline constexpr char const* OUTPUT_FOLDER{"/work"};

/** @brief OnEvent declaration. */
void OnEvent(char const* buffer, unsigned int size, void* ctx);
/** @brief OnWasmInit declaration. */
void OnWasmInit(char const* buffer, unsigned int size, void* ctx);

/** @brief Payload declaration. */
struct Payload {
   /** @brief Member declaration. */
   std::string_view key_;
   /** @brief Member declaration. */
   std::string_view data_;
};

class WasmHandler;
/** @brief Callback type for CommBus events. */
using WasmCallback =
  std::optional<std::string> (WasmHandler::*)(std::string_view, std::string_view);
/** @brief Type alias. */
using Context = std::pair<WasmHandler*, WasmCallback>;
/** @brief WASM CommBus event handler. */
class WasmHandler {
public:
   /** @brief WasmHandler declaration. */
   WasmHandler();
   /** @brief WasmHandler declaration. */
   virtual ~WasmHandler();
   WasmHandler(WasmHandler const&)            = delete;
   WasmHandler& operator=(WasmHandler const&) = delete;
   /** @brief WasmHandler declaration. */
   WasmHandler(WasmHandler&&) = default;
   /** @brief operator declaration. */
   WasmHandler& operator=(WasmHandler&&) = default;

   /** @brief StoreBlobContext declaration. */
   Context& StoreBlobContext();
   /** @brief DeleteBlobContext declaration. */
   Context& DeleteBlobContext();
   /** @brief GetBlobContext declaration. */
   Context& GetBlobContext();

   /** @brief StoreFlightsContext declaration. */
   Context& StoreFlightsContext();
   /** @brief GetFlightsContext declaration. */
   Context& GetFlightsContext();

   /** @brief GetLastSavedBlobIdContext declaration. */
   Context& GetLastSavedBlobIdContext();
   /** @brief StoreLastSavedBlobIdContext declaration. */
   Context& StoreLastSavedBlobIdContext();
   /** @brief GetCurrentBlobIdContext declaration. */
   Context& GetCurrentBlobIdContext();
   /** @brief StoreCurrentBlobIdContext declaration. */
   Context& StoreCurrentBlobIdContext();
   /** @brief Return the CommBus callback context for querying the shortcut.
    *
    * @return Shortcut query callback context. */
   Context& GetTabletShortcutContext();
   /** @brief Return the CommBus callback context for changing the shortcut.
    *
    * @return Shortcut update callback context. */
   Context& SetTabletShortcutContext();
   /** @brief Return the CommBus callback context for joystick binding operations.
    *
    * @return Joystick binding callback context. */
   Context& TabletJoystickContext();
   /** @brief GetPortContext declaration. */
   Context& GetPortContext();

   /** @brief WasmInitContext declaration. */
   Context& WasmInitContext();

   /** @brief Initialize simulator input and pose synchronization. */
   void InitializeSimulator();
   /** @brief Flush simulator state and close its connection. */
   void ShutdownSimulator();

   /** @brief Member declaration. */
   std::optional<Payload> ParsePayload(std::string_view payload);
   /** @brief Member declaration. */
   std::string BuildPayload(std::string_view key, std::string_view data);

   /** @brief CommBus event callback allowed to access handler internals.
    *
    * @param buffer Event payload data.
    * @param size Event payload size in bytes.
    * @param ctx Registered callback context. */
   friend void OnEvent(char const* buffer, unsigned int size, void* ctx);
   /** @brief WASM initialization callback allowed to access handler internals.
    *
    * @param buffer Initialization payload data.
    * @param size Initialization payload size in bytes.
    * @param ctx Registered callback context. */
   friend void OnWasmInit(char const* buffer, unsigned int size, void* ctx);

private:
   /** @brief Member declaration. */
   std::deque<Context> contexts_{};
   /** @brief Member declaration. */
   std::size_t request_id_counter_ = 0;
   /** @brief Member declaration. */
   std::size_t last_saved_blob_id_ = [] {
      std::ifstream stream(std::string{OUTPUT_FOLDER} + "/last_saved_blob_id.txt");
      if (stream.is_open()) {
         std::size_t id = 0;
         stream >> id;
         return id;
      } else {
         std::cerr
           << "Warning: Could not open last_saved_blob_id.txt for reading, starting with id 0"
           << std::endl;
         return 0ul;
      }
   }();
   /** @brief Member declaration. */
   std::size_t current_blob_id_ = [this]() {
      std::ifstream stream(std::string{OUTPUT_FOLDER} + "/current_blob_id.txt");
      if (stream.is_open()) {
         std::size_t id = 0;
         stream >> id;
         return id;
      } else {
         std::cerr << "Warning: Could not open current_blob_id.txt for reading, starting with id 0"
                   << std::endl;
         return last_saved_blob_id_ + 1;
      }
   }();

   /** @brief MakeContext declaration. */
   template <WasmCallback MEMBER_POINTER>
   Context& MakeContext() {
      if (
        auto it = std::find_if(
          contexts_.begin(),
          contexts_.end(),
          [](Context const& ctx) {
             return ctx.second == MEMBER_POINTER;
          }
        );
        it != contexts_.end()
      ) {
         return *it;
      }

      return contexts_.emplace_back(this, MEMBER_POINTER);
   }

   /** @brief Member declaration. */
   std::string SaveBlobEntry(Payload const& payload);
   /** @brief Member declaration. */
   std::string_view DeleteBlobEntry(std::string_view key);
   /** @brief Member declaration. */
   std::string LoadBlobEntry(std::string_view key);

   /** @brief OnStoreBlobEvent declaration. */
   std::optional<std::string>
   OnStoreBlobEvent(std::string_view request_id, std::string_view buffer);
   /** @brief OnDeleteBlobEvent declaration. */
   std::optional<std::string>
   OnDeleteBlobEvent(std::string_view request_id, std::string_view buffer);
   /** @brief Member declaration. */
   std::optional<std::string> OnGetBlobEvent(std::string_view request_id, std::string_view buffer);

   /** @brief Member declaration. */
   std::optional<std::string> OnWasmInitEvent(std::string_view request_id, std::string_view buffer);

   /** @brief OnStoreFlightsEvent declaration. */
   std::optional<std::string>
   OnStoreFlightsEvent(std::string_view request_id, std::string_view buffer);
   /** @brief OnGetFlightsEvent declaration. */
   std::optional<std::string>
   OnGetFlightsEvent(std::string_view request_id, std::string_view buffer);

   /** @brief OnGetLastSavedBlobIdEvent declaration. */
   std::optional<std::string>
   OnGetLastSavedBlobIdEvent(std::string_view request_id, std::string_view buffer);
   /** @brief OnGetCurrentBlobIdEvent declaration. */
   std::optional<std::string>
   OnGetCurrentBlobIdEvent(std::string_view request_id, std::string_view buffer);
   /** @brief OnStoreCurrentBlobIdEvent declaration. */
   std::optional<std::string>
   OnStoreCurrentBlobIdEvent(std::string_view request_id, std::string_view buffer);
   /** @brief OnStoreLastSavedBlobIdEvent declaration. */
   std::optional<std::string>
   OnStoreLastSavedBlobIdEvent(std::string_view request_id, std::string_view buffer);
   /** @brief OnGetTabletShortcutEvent declaration. */
   std::optional<std::string>
   OnGetTabletShortcutEvent(std::string_view request_id, std::string_view buffer);
   /** @brief OnSetTabletShortcutEvent declaration. */
   std::optional<std::string>
   OnSetTabletShortcutEvent(std::string_view request_id, std::string_view buffer);
   /** @brief OnTabletJoystickEvent declaration. */
   std::optional<std::string>
   OnTabletJoystickEvent(std::string_view request_id, std::string_view buffer);
   /** @brief Member declaration. */
   std::optional<std::string> OnGetPortEvent(std::string_view request_id, std::string_view buffer);

   /** @brief SendResponse declaration. */
   void SendResponse(std::string_view request_id, std::string_view data);

   struct Simulator;
   /** @brief Member declaration. */
   std::unique_ptr<Simulator> simulator_{};
   /** @brief Member declaration. */
   std::string shortcut_{"Ctrl+T"};
};
