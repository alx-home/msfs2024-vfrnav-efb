/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright © 2026 Alexandre GARCIN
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

#include "Simulator.h"

#include <algorithm>
#include <cstdio>
#include <cstring>
#include <limits>
#include <span>
#include <sstream>

namespace {

constexpr unsigned int JOYSTICK_CAPTURE_TIMEOUT_SECONDS{8};
constexpr unsigned int BUTTON_EVENT_STATE_COUNT{2};

std::span<char>
DeviceNameSpan(SIMCONNECT_CONTROLLER_ITEM& controller) {
   return std::span<char>{controller.DeviceName};
}

std::span<char const>
DeviceNameSpan(SIMCONNECT_CONTROLLER_ITEM const& controller) {
   return std::span<char const>{controller.DeviceName};
}

bool
SameController(SIMCONNECT_CONTROLLER_ITEM const& left, SIMCONNECT_CONTROLLER_ITEM const& right) {
   return left.ProductId == right.ProductId && left.CompositeID == right.CompositeID
          && std::strncmp(
               DeviceNameSpan(left).data(),
               DeviceNameSpan(right).data(),
               DeviceNameSpan(left).size()
             ) == 0;
}
}  // namespace

std::string
WasmHandler::Simulator::JoystickLabel() const {
   if (!joystick_) {
      return {};
   }

   return std::string{DeviceNameSpan(joystick_->controller_).data()} + " - Button "
          + std::to_string(joystick_->button_ + 1);
}

bool
WasmHandler::Simulator::ReadJoystickBinding(
  std::ifstream&   input,
  JoystickBinding& binding
) noexcept(false) {
   std::string name{};
   if (!(input >> binding.controller_.ProductId >> binding.controller_.CompositeID
         >> binding.button_)) {
      return false;
   }

   if (
     !input.ignore() || !std::getline(input, name) || name.empty()
     || name.size() >= sizeof(binding.controller_.DeviceName)
     || binding.button_ >= JOYSTICK_BUTTON_COUNT
   ) {
      return false;
   }

   std::copy( // NOLINT(modernize-use-ranges)
     name.begin(), name.end(), DeviceNameSpan(binding.controller_).begin()
   );
   return true;
}

void
WasmHandler::Simulator::LoadJoystick() noexcept(false) {
   std::ifstream input{JOYSTICK_FILE};
   if (!input.is_open()) {
      input.clear();
      input.open(std::string{JOYSTICK_FILE} + ".bak");
      if (input.is_open()) {
         std::cerr << "WASM: Recovering tablet joystick settings from the previous save"
                   << std::endl;
      }
   }

   if (!input.is_open() || input.peek() == std::ifstream::traits_type::eof()) {
      return;
   }

   JoystickBinding binding{};
   if (!ReadJoystickBinding(input, binding)) {
      std::cerr << "WASM: Invalid saved tablet joystick binding; capture a button again"
                << std::endl;
      return;
   }

   joystick_ = binding;
}

bool
WasmHandler::Simulator::SaveJoystick(
  std::optional<JoystickBinding> const& binding,
  std::string&                          error
) {
   std::ostringstream output{};
   if (binding) {
      output << binding->controller_.ProductId << ' ' << binding->controller_.CompositeID << ' '
             << binding->button_ << '\n'
             << DeviceNameSpan(binding->controller_).data() << '\n';
   }

   return SaveSettings(JOYSTICK_FILE, output.str(), error);
}

bool
WasmHandler::Simulator::TrackJoystickCall(HRESULT result, std::vector<DWORD>& send_ids) {
   if (result != S_OK) {
      return false;
   }

   DWORD send_id{};
   if (SimConnect_GetLastSentPacketID(connection_, &send_id) != S_OK) {
      return false;
   }

   send_ids.push_back(send_id);
   return true;
}

bool
WasmHandler::Simulator::MapJoystick(
  std::optional<JoystickBinding> const& binding,
  std::vector<DWORD>&                   send_ids
) {
   if (joystick_group_created_) {
      auto const cleared{SimConnect_ClearInputGroup(connection_, JOYSTICK_INPUT_GROUP)};
      if (cleared == S_OK) {
         joystick_group_created_ = false;
      }

      if (!TrackJoystickCall(cleared, send_ids)) {
         return false;
      }
   }

   if (!binding) {
      return true;
   }

   auto const definition{
     "joystick:" + std::to_string(binding->controller_.DeviceId)
     + ":button:" + std::to_string(binding->button_)
   };

   auto const mapped{SimConnect_MapInputEventToClientEvent_EX1(
     connection_,
     JOYSTICK_INPUT_GROUP,
     definition.c_str(),
     JOYSTICK_TOGGLE_EVENT,
     0,
     static_cast<SIMCONNECT_CLIENT_EVENT_ID>(SIMCONNECT_UNUSED),
     0,
     FALSE
   )};

   // SimConnect creates an input group when its first mapping is submitted, not when it is cleared.
   if (mapped == S_OK) {
      joystick_group_created_ = true;
   }

   return TrackJoystickCall(mapped, send_ids)
          && TrackJoystickCall(
            SimConnect_SetInputGroupPriority(
              connection_, JOYSTICK_INPUT_GROUP, SIMCONNECT_GROUP_PRIORITY_LOWEST
            ),
            send_ids
          )
          && TrackJoystickCall(
            SimConnect_SetInputGroupState(connection_, JOYSTICK_INPUT_GROUP, SIMCONNECT_STATE_ON),
            send_ids
          );
}

void
WasmHandler::Simulator::RestoreJoystick() {
   joystick_initial_send_ids_.clear();

   if (!MapJoystick(joystick_resolved_ ? joystick_ : std::nullopt, joystick_initial_send_ids_)) {
      std::cerr << "WASM: Unable to restore the previous tablet joystick binding" << std::endl;
   }
}

bool
WasmHandler::Simulator::EnumerateJoysticks() {
   controllers_.clear();
   joystick_initial_send_ids_.clear();
   enumerating_joysticks_         = true;
   joystick_enumeration_deadline_ = std::chrono::steady_clock::now() + std::chrono::seconds{3};

   auto& send_ids{joystick_capture_ ? joystick_capture_->send_ids_ : joystick_initial_send_ids_};
   if (!TrackJoystickCall(SimConnect_EnumerateControllers(connection_), send_ids)) {
      enumerating_joysticks_ = false;
      return false;
   }

   return true;
}

bool
WasmHandler::Simulator::CanStartJoystickOperation() const noexcept {
   return !joystick_capture_ && !joystick_change_ && !enumerating_joysticks_;
}

std::optional<std::string>
WasmHandler::Simulator::EnsureJoystickConnection() noexcept(false) {
   if (connection_) {
      return std::nullopt;
   }

   TryOpen();
   if (!connection_) {
      return "error:SimConnect is not connected";
   }

   if (enumerating_joysticks_) {
      return "error:Controllers are initializing; try again";
   }

   return std::nullopt;
}

std::string
WasmHandler::Simulator::CancelJoystickOperation() noexcept(false) {
   if (joystick_capture_ || joystick_change_) {
      auto const was_enumerating{enumerating_joysticks_};
      FailJoystick("Joystick capture cancelled");
      enumerating_joysticks_ = was_enumerating;
   }

   return "data:" + JoystickLabel();
}

std::optional<std::string>
WasmHandler::Simulator::ClearJoystick(std::string_view request_id) noexcept(false) {
   if (!joystick_) {
      return "data:";
   }

   joystick_change_ = JoystickChange{
     .request_id_ = std::string{request_id},
     .deadline_   = std::chrono::steady_clock::now() + SHORTCUT_ACK_TIMEOUT,
   };

   if (!MapJoystick(std::nullopt, joystick_change_->send_ids_)) {
      FailJoystick("Unable to clear the joystick binding");
   }

   return std::nullopt;
}

std::optional<std::string>
WasmHandler::Simulator::CaptureJoystick(std::string_view request_id) noexcept(false) {
   joystick_capture_ = JoystickCapture{
     .request_id_ = std::string{request_id},
     .deadline_ =
       std::chrono::steady_clock::now() + std::chrono::seconds{JOYSTICK_CAPTURE_TIMEOUT_SECONDS},
   };

   if (!EnumerateJoysticks()) {
      FailJoystick("Unable to enumerate joystick controllers");
   }

   return std::nullopt;
}

std::optional<std::string>
WasmHandler::Simulator::JoystickRequest(
  std::string_view request_id,
  std::string_view action
) noexcept(false) {
   if (action == "get") {
      return "data:" + JoystickLabel();
   }

   if (action == "cancel") {
      return CancelJoystickOperation();
   }

   if (action != "capture" && action != "clear") {
      return "error:Unknown tablet joystick action";
   }

   if (!CanStartJoystickOperation()) {
      return "error:Another joystick operation is still pending; try again";
   }

   if (auto error{EnsureJoystickConnection()}) {
      return error;
   }

   if (action == "clear") {
      return ClearJoystick(request_id);
   }

   return CaptureJoystick(request_id);
}

void
WasmHandler::Simulator::ResolveSavedJoystick() noexcept(false) {
   if (!joystick_) {
      return;
   }

   auto matches{0u};
   for (auto const& controller : controllers_) {
      if (SameController(controller, joystick_->controller_)) {
         joystick_->controller_ = controller;
         ++matches;
      }
   }

   joystick_resolved_ = matches == 1;

   if (matches == 1) {
      if (!joystick_capture_) {
         RestoreJoystick();
      }
      return;
   }

   std::cerr << "WASM: Saved tablet joystick is disconnected or ambiguous; "
                "connect the device and capture a button again"
             << std::endl;
}

void
WasmHandler::Simulator::BeginJoystickCapture() noexcept(false) {
   if (controllers_.empty()) {
      FailJoystick("No joystick controllers are connected");
   } else if (!StartJoystickScan()) {
      FailJoystick("Unable to start joystick button capture");
   }
}

void
WasmHandler::Simulator::OnControllers(SIMCONNECT_RECV_CONTROLLERS_LIST const& list) noexcept(
  false
) {
   if (!enumerating_joysticks_) {
      return;
   }

   auto const* const                                 items{&list.rgData[0]};
   std::span<SIMCONNECT_CONTROLLER_ITEM const> const controllers{
     items, static_cast<std::size_t>(list.dwArraySize)
   };
   for (auto const& item : controllers) {
      auto controller{item};
      DeviceNameSpan(controller).back() = '\0';
      controllers_.push_back(controller);
   }

   if (list.dwEntryNumber + 1 < list.dwOutOf) {
      return;
   }

   enumerating_joysticks_ = false;

   if (joystick_) {
      ResolveSavedJoystick();
   }

   if (joystick_capture_) {
      BeginJoystickCapture();
   }
}

bool
WasmHandler::Simulator::StartJoystickScan() {
   if (!joystick_capture_) {
      return false;
   }

   auto& capture{*joystick_capture_};
   joystick_cleanup_send_ids_.clear();
   for (std::size_t device{0}; device < controllers_.size(); ++device) {
      auto const group{static_cast<SIMCONNECT_INPUT_GROUP_ID>(JOYSTICK_SCAN_GROUP_BASE + device)};
      capture.groups_.push_back(group);
      auto const& controller{controllers_.at(device)};

      for (unsigned int button{0}; button < JOYSTICK_BUTTON_COUNT; ++button) {
         auto const index{static_cast<DWORD>(capture.buttons_.size())};
         auto const definition{
           "joystick:" + std::to_string(controller.DeviceId) + ":button:" + std::to_string(button)
         };

         if (!TrackJoystickCall(
               SimConnect_MapInputEventToClientEvent_EX1(
                 connection_,
                 group,
                 definition.c_str(),
                 JOYSTICK_SCAN_EVENT,
                 index * 2,
                 JOYSTICK_SCAN_EVENT,
                 index * 2 + 1,
                 FALSE
               ),
               capture.send_ids_
             )) {
            return false;
         }

         capture.buttons_.push_back(
           JoystickCapture::Button{
             .binding_ = JoystickBinding{.controller_ = controller, .button_ = button},
             .packet_  = capture.send_ids_.back(),
             .group_   = group,
           }
         );
      }
   }

   capture.arm_at_ = std::chrono::steady_clock::now() + SHORTCUT_ACK_TIMEOUT;
   return true;
}

bool
WasmHandler::Simulator::HasJoystickScanButtons(SIMCONNECT_INPUT_GROUP_ID group) const {
   return joystick_capture_
          && std::any_of(
            joystick_capture_->buttons_.begin(),
            joystick_capture_->buttons_.end(),
            [group](auto const& button) {
               return button.group_ == group && !button.rejected_;
            }
          );
}

bool
WasmHandler::Simulator::ArmJoystickScan() {
   if (!joystick_capture_) {
      return false;
   }

   auto&      capture{*joystick_capture_};
   auto const rejected{
     std::count_if(capture.buttons_.begin(), capture.buttons_.end(), [](auto const& button) {
        return button.rejected_;
     })
   };

   std::cout << "WASM: Joystick capture: " << capture.buttons_.size() - rejected
             << " usable button mappings; " << rejected
             << " candidate definitions rejected by SimConnect" << std::endl;
   if (static_cast<std::size_t>(rejected) == capture.buttons_.size()) {
      FailJoystick("SimConnect found no usable joystick buttons. Check the connected controllers.");
      return false;
   }

   for (auto const group : capture.groups_) {
      if (!HasJoystickScanButtons(group)) {
         continue;
      }

      if (
        !TrackJoystickCall(
          SimConnect_SetInputGroupPriority(connection_, group, SIMCONNECT_GROUP_PRIORITY_HIGHEST),
          capture.send_ids_
        )
        || !TrackJoystickCall(
          SimConnect_SetInputGroupState(connection_, group, SIMCONNECT_STATE_ON), capture.send_ids_
        )
      ) {
         FailJoystick("Unable to enable joystick button capture");
         return false;
      }
   }

   capture.armed_ = true;
   return true;
}

bool
WasmHandler::Simulator::StopJoystickScan() {
   if (!joystick_capture_) {
      return true;
   }

   bool                                   success{true};
   std::vector<SIMCONNECT_INPUT_GROUP_ID> remaining{};
   auto&                                  capture{*joystick_capture_};

   for (auto const group : capture.groups_) {
      if (!HasJoystickScanButtons(group)) {
         continue;
      }

      auto const disabled{TrackJoystickCall(
        SimConnect_SetInputGroupState(connection_, group, SIMCONNECT_STATE_OFF),
        joystick_cleanup_send_ids_
      )};

      auto const cleared{TrackJoystickCall(
        SimConnect_ClearInputGroup(connection_, group), joystick_cleanup_send_ids_
      )};

      if (!cleared) {
         remaining.push_back(group);
      }

      if (!disabled || !cleared) {
         success = false;
         std::cerr << "WASM: Unable to stop tablet joystick scan group " << group << std::endl;
      }
   }

   capture.groups_ = std::move(remaining);
   return success;
}

void
WasmHandler::Simulator::OnJoystickButton(DWORD value) {
   if (
     !joystick_capture_ || !joystick_capture_->armed_
     || value / BUTTON_EVENT_STATE_COUNT >= joystick_capture_->buttons_.size()
     || joystick_capture_->buttons_.at(value / BUTTON_EVENT_STATE_COUNT).rejected_
   ) {
      return;
   }

   auto&      capture{*joystick_capture_};
   auto const event_index{value / BUTTON_EVENT_STATE_COUNT};
   if (value % BUTTON_EVENT_STATE_COUNT == 0) {
      capture.pressed_ = event_index;
      return;
   }

   // Only accept a full press/release, not an already-held switch or a repeated down event.
   if (capture.pressed_ != event_index) {
      return;
   }

   auto const binding{capture.buttons_.at(event_index).binding_};
   if (
     std::count_if(
       controllers_.begin(),
       controllers_.end(),
       [&](auto const& controller) {
          return SameController(controller, binding.controller_);
       }
     )
     != 1
   ) {
      FailJoystick(
        "Identical controllers cannot be distinguished safely; disconnect the duplicate"
      );
      return;
   }

   if (!StopJoystickScan()) {
      FailJoystick("Unable to stop joystick button capture");
      return;
   }

   joystick_change_ = JoystickChange{
     .request_id_ = std::move(capture.request_id_),
     .requested_  = binding,
     .send_ids_   = std::move(capture.send_ids_),
     .deadline_   = std::chrono::steady_clock::now() + SHORTCUT_ACK_TIMEOUT,
   };

   joystick_capture_.reset();

   if (!MapJoystick(binding, joystick_change_->send_ids_)) {
      FailJoystick("Unable to map the captured joystick button");
   }
}

void
WasmHandler::Simulator::FailJoystick(std::string const& error) {
   enumerating_joysticks_ = false;

   if (joystick_capture_) {
      auto& capture{*joystick_capture_};
      StopJoystickScan();
      auto request_id{std::move(capture.request_id_)};
      joystick_capture_.reset();
      RestoreJoystick();
      handler_->SendResponse(request_id, "error:" + error);
   }

   if (joystick_change_) {
      auto request_id{std::move(joystick_change_->request_id_)};
      joystick_change_.reset();
      RestoreJoystick();
      handler_->SendResponse(request_id, "error:" + error);
   }

   std::cerr << "WASM: " << error << std::endl;
}

void
WasmHandler::Simulator::ArmJoystickIfReady(std::chrono::steady_clock::time_point now) noexcept(
  false
) {
   if (
     joystick_capture_ && !enumerating_joysticks_ && !joystick_capture_->armed_
     && now >= joystick_capture_->arm_at_
   ) {
      ArmJoystickScan();
   }
}

void
WasmHandler::Simulator::CommitJoystickChange(std::chrono::steady_clock::time_point now) noexcept(
  false
) {
   if (!joystick_change_ || now < joystick_change_->deadline_) {
      return;
   }

   auto&       change{*joystick_change_};
   std::string error{};
   if (!SaveJoystick(change.requested_, error)) {
      FailJoystick(error);
      return;
   }

   joystick_          = change.requested_;
   joystick_resolved_ = joystick_.has_value();
   auto request_id{std::move(change.request_id_)};
   joystick_change_.reset();
   joystick_initial_send_ids_.clear();
   handler_->SendResponse(request_id, "data:" + JoystickLabel());
}

void
WasmHandler::Simulator::UpdateJoystick() noexcept(false) {
   auto const now{std::chrono::steady_clock::now()};
   if (enumerating_joysticks_ && now >= joystick_enumeration_deadline_) {
      FailJoystick("Timed out enumerating joystick controllers");
   }

   if (joystick_capture_ && now >= joystick_capture_->deadline_) {
      FailJoystick(
        "No button captured. Press and release a joystick button during a loaded flight."
      );
   }

   ArmJoystickIfReady(now);
   CommitJoystickChange(now);
}

bool
WasmHandler::Simulator::RejectJoystickMappingException(
  SIMCONNECT_RECV_EXCEPTION const& exception
) noexcept {
   if (
     !joystick_capture_ || exception.dwException != SIMCONNECT_EXCEPTION_ERROR
     || exception.dwIndex != (std::numeric_limits<DWORD>::max)()
   ) {
      return false;
   }

   auto& buttons{joystick_capture_->buttons_};
   auto const button{std::find_if( // NOLINT(modernize-use-ranges)
     buttons.begin(), buttons.end(), [&](auto const& candidate) {
        return candidate.packet_ == exception.dwSendID;
     }
   )};
   if (button == buttons.end()) {
      return false;
   }

   // Enumeration includes keyboard/mouse and provides no per-device button count.
   button->rejected_ = true;
   return true;
}

bool
WasmHandler::Simulator::HasActiveJoystickPacket(DWORD send_id) const noexcept {
   auto const contains{[send_id](std::vector<DWORD> const& ids) {
      return std::find( // NOLINT(modernize-use-ranges)
               ids.begin(), ids.end(), send_id
             ) != ids.end();
   }};

   return (joystick_capture_ && contains(joystick_capture_->send_ids_))
          || (joystick_change_ && contains(joystick_change_->send_ids_))
          || contains(joystick_cleanup_send_ids_) || contains(joystick_initial_send_ids_);
}

bool
WasmHandler::Simulator::OnJoystickException(SIMCONNECT_RECV_EXCEPTION const& exception) noexcept(
  false
) {
   auto const error{
     SimConnectExceptionMessage(exception) + " (joystick packet "
     + std::to_string(exception.dwSendID) + ", parameter " + std::to_string(exception.dwIndex) + ")"
   };

   if (RejectJoystickMappingException(exception)) {
      return true;
   }

   if (!HasActiveJoystickPacket(exception.dwSendID)) {
      return false;
   }

   auto const contains{[&](std::vector<DWORD> const& ids) {
      return std::find( // NOLINT(modernize-use-ranges)
               ids.begin(), ids.end(), exception.dwSendID
             ) != ids.end();
   }};

   if (contains(joystick_cleanup_send_ids_)) {
      FailJoystick("Unable to clean up joystick capture: " + error);
      return true;
   }

   if (contains(joystick_initial_send_ids_)) {
      enumerating_joysticks_ = false;
      joystick_initial_send_ids_.clear();
      std::cerr << "WASM: " << error << std::endl;
      return true;
   }

   FailJoystick(error);
   return true;
}
