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

#include "CommWasm.h"
#include "Simulator.h"

#include <algorithm>
#include <MSFS/MSFS_Vars.h>
#include <MSFS/MSFS_WindowsTypes.h>
#include <SimConnect.h>

namespace {

constexpr std::size_t      ERROR_PREFIX_LENGTH{6};
constexpr std::string_view ERROR_RESPONSE_PREFIX{"error:"};

std::unique_ptr<WasmHandler>&
Handler() {
   static std::unique_ptr<WasmHandler> s__handler{};
   return s__handler;
}

std::size_t
ParseRequestId(std::string_view key) {
   return std::stoull(std::string{key});
}

}  // namespace

WasmHandler::WasmHandler() {
   {
      std::ifstream input{WasmHandler::Simulator::TABLET_SHORTCUT_FILE};
      std::string   saved{};
      if (input >> saved) {
         if (auto parsed{WasmHandler::Simulator::ParseShortcut(saved)}; parsed) {
            shortcut_ = std::move(parsed->label_);
         } else {
            std::cerr << "WASM: Invalid saved tablet shortcut; using Ctrl+T" << std::endl;
         }
      }
   }

   simulator_ = std::make_unique<Simulator>(*this);
   for (std::size_t id{last_saved_blob_id_ + 1}; id < current_blob_id_; ++id) {
      std::cout << "Deleting leftover blob file with id " << id << std::endl;
      auto const result = DeleteBlobEntry("blob-" + std::to_string(id));

      if (result.starts_with(ERROR_RESPONSE_PREFIX)) {
         std::cerr << "Warning: Failed to delete leftover blob file with id " << id << ": "
                   << result.substr(ERROR_PREFIX_LENGTH) << std::endl;
      }
   }

   OnStoreCurrentBlobIdEvent("", std::to_string(last_saved_blob_id_ + 1));

   fsCommBusRegister(WASM_INIT, OnWasmInit, &this->WasmInitContext());
   fsCommBusRegister(STORE_BLOB_EVENT, OnEvent, &this->StoreBlobContext());
   fsCommBusRegister(DELETE_BLOB_EVENT, OnEvent, &this->DeleteBlobContext());
   fsCommBusRegister(GET_BLOB_EVENT, OnEvent, &this->GetBlobContext());

   fsCommBusRegister(STORE_FLIGHTS_EVENT, OnEvent, &this->StoreFlightsContext());
   fsCommBusRegister(GET_FLIGHTS_EVENT, OnEvent, &this->GetFlightsContext());

   fsCommBusRegister(GET_LAST_SAVED_BLOB_ID_EVENT, OnEvent, &this->GetLastSavedBlobIdContext());
   fsCommBusRegister(STORE_LAST_SAVED_BLOB_ID_EVENT, OnEvent, &this->StoreLastSavedBlobIdContext());
   fsCommBusRegister(GET_CURRENT_BLOB_ID_EVENT, OnEvent, &this->GetCurrentBlobIdContext());
   fsCommBusRegister(STORE_CURRENT_BLOB_ID_EVENT, OnEvent, &this->StoreCurrentBlobIdContext());
   fsCommBusRegister(GET_TABLET_SHORTCUT_EVENT, OnEvent, &this->GetTabletShortcutContext());
   fsCommBusRegister(SET_TABLET_SHORTCUT_EVENT, OnEvent, &this->SetTabletShortcutContext());
   fsCommBusRegister(TABLET_JOYSTICK_EVENT, OnEvent, &this->TabletJoystickContext());
   fsCommBusRegister(GET_PORT_EVENT, OnEvent, &this->GetPortContext());
}

WasmHandler::~WasmHandler() {
   ShutdownSimulator();
   fsCommBusUnregisterAll();
}

void
WasmHandler::InitializeSimulator() {
   simulator_->Initialize();
}

void
WasmHandler::ShutdownSimulator() {
   if (simulator_) {
      simulator_->Shutdown();
   }
}

Context&
WasmHandler::GetTabletShortcutContext() {
   return MakeContext<&WasmHandler::OnGetTabletShortcutEvent>();
}

Context&
WasmHandler::SetTabletShortcutContext() {
   return MakeContext<&WasmHandler::OnSetTabletShortcutEvent>();
}

Context&
WasmHandler::TabletJoystickContext() {
   return MakeContext<&WasmHandler::OnTabletJoystickEvent>();
}

Context&
WasmHandler::GetPortContext() {
   return MakeContext<&WasmHandler::OnGetPortEvent>();
}

std::optional<std::string>
WasmHandler::OnGetPortEvent(std::string_view, std::string_view) {
   if (!simulator_->RequestServerPort()) {
      return "error:Unable to request the server port through SimConnect";
   }

   return "data:";
}

std::optional<std::string>
WasmHandler::OnTabletJoystickEvent(std::string_view request_id, std::string_view buffer) {
   return simulator_->JoystickRequest(request_id, buffer);
}

Context&
WasmHandler::WasmInitContext() {
   return MakeContext<&WasmHandler::OnWasmInitEvent>();
}

std::optional<std::string>
WasmHandler::OnGetTabletShortcutEvent(std::string_view, std::string_view) {
   return "data:" + shortcut_;
}

std::optional<std::string>
WasmHandler::OnSetTabletShortcutEvent(std::string_view request_id, std::string_view buffer) {
   auto parsed = WasmHandler::Simulator::ParseShortcut(buffer);
   if (!parsed) {
      return "error:Use Ctrl, Shift, or Alt plus one letter or digit (for example Ctrl+T)";
   }
   return simulator_->SetShortcut(request_id, parsed->label_);
}

void
WasmHandler::SendResponse(std::string_view request_id, std::string_view data) {
   auto const payload = BuildPayload(request_id, data);
   fsCommBusCall(RESPONSE_EVENT, payload.data(), payload.size(), FsCommBusBroadcast_JS);
}

std::optional<std::string>
WasmHandler::OnWasmInitEvent(std::string_view, std::string_view) {
   return "data:" + std::to_string(request_id_counter_);
}

std::string
WasmHandler::BuildPayload(std::string_view key, std::string_view data) {
   std::string payload;
   payload.reserve(key.size() + 1 + data.size());
   payload.append(key.data(), key.size());
   payload.push_back(':');
   payload.append(data.data(), data.size());

   return payload;
}

std::optional<Payload>
WasmHandler::ParsePayload(std::string_view payload) {
   if (payload.empty()) {
      return std::nullopt;
   }

   if (auto const pos = payload.find_first_of(':'); pos == std::string_view::npos) {
      // Invalid payload format
      return std::nullopt;
   } else {
      return Payload{
        .key_  = payload.substr(0, pos),
        .data_ = payload.size() > pos + 1 ? payload.substr(pos + 1) : std::string_view{},
      };
   }
}

void
OnEvent(char const* buffer, unsigned int size, void* ctx) {
   std::string_view data{buffer, size - 1};  // Exclude null terminator
   auto [handler, pointer] = *static_cast<Context*>(ctx);

   if (auto const payload = handler->ParsePayload(data); payload.has_value()) {
      handler->request_id_counter_ =
        std::max<std::size_t>(handler->request_id_counter_, ParseRequestId(payload->key_));

      auto const response = (handler->*pointer)(payload->key_, payload->data_);

      if (response.has_value()) {
         auto const response_payload = handler->BuildPayload(payload->key_, *response);
         fsCommBusCall(
           RESPONSE_EVENT, response_payload.data(), response_payload.size(), FsCommBusBroadcast_JS
         );
      }
   }
}

void
OnWasmInit(char const* buffer, unsigned int size, void* ctx) {
   std::string_view data{buffer, size - 1};  // Exclude null terminator
   auto [handler, pointer] = *static_cast<Context*>(ctx);

   if (auto const payload = handler->ParsePayload(data); payload.has_value()) {
      handler->request_id_counter_ =
        std::max<std::size_t>(handler->request_id_counter_, ParseRequestId(payload->key_));

      auto const response = (handler->*pointer)(payload->key_, payload->data_);

      if (response.has_value()) {
         fsCommBusCall(WASM_INIT, response->data(), response->size(), FsCommBusBroadcast_JS);
      }
   }
}

extern "C" MSFS_CALLBACK void
module_init(void) {
   Handler() = std::make_unique<WasmHandler>();
   Handler()->InitializeSimulator();
}

extern "C" MSFS_CALLBACK void
module_deinit(void) {
   Handler().reset();
}
