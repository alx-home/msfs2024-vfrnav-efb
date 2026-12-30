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
#include <cerrno>
#include <cctype>
#include <cmath>
#include <iomanip>
#include <span>
#include <sstream>

namespace {
constexpr std::array<double, 8> DEFAULT_POSE{0, .35, 1.2, 0, 0, 0, 1, 1};

constexpr std::size_t POSITION_VALUE_COUNT{3};
constexpr std::size_t ROTATION_END_INDEX{6};
constexpr std::size_t WIDTH_INDEX{6};
constexpr std::size_t HEIGHT_INDEX{7};
constexpr double      POSITION_RANGE{20.0};
constexpr double      ROTATION_RANGE{180.0};
constexpr double      SCALE_MIN{0.25};
constexpr double      SCALE_MAX{3.0};
constexpr auto        POSE_SAVE_DEBOUNCE{std::chrono::milliseconds{500}};
constexpr auto        POSE_SAVE_INTERVAL{std::chrono::seconds{5}};
constexpr int         POSE_PRECISION{17};
}  // namespace

void
WasmHandler::Simulator::InitializePose() {
   pose_variables_ = {
     fsVarsRegisterLVar("VFRNAV_EFB_X"),
     fsVarsRegisterLVar("VFRNAV_EFB_Y"),
     fsVarsRegisterLVar("VFRNAV_EFB_Z"),
     fsVarsRegisterLVar("VFRNAV_EFB_PITCH"),
     fsVarsRegisterLVar("VFRNAV_EFB_BANK"),
     fsVarsRegisterLVar("VFRNAV_EFB_HEADING"),
     fsVarsRegisterLVar("VFRNAV_EFB_WIDTH"),
     fsVarsRegisterLVar("VFRNAV_EFB_HEIGHT")
   };

   pose_instance_variable_ = fsVarsRegisterLVar("VFRNAV_EFB_INSTANCE");
   pose_ready_variable_    = fsVarsRegisterLVar("VFRNAV_EFB_READY");
   pose_mode_variable_     = fsVarsRegisterLVar("VFRNAV_EFB_MODE");
   pose_cancel_variable_   = fsVarsRegisterLVar("VFRNAV_EFB_DRAG_CANCEL");

   LoadPoses();
}

bool
WasmHandler::Simulator::ValidPose(TabletPose const& pose) noexcept {
   std::size_t index{0};
   for (double const value : pose) {
      auto const minimum{
        index < POSITION_VALUE_COUNT ? -POSITION_RANGE
        : index < ROTATION_END_INDEX ? -ROTATION_RANGE
                                     : SCALE_MIN
      };
      auto const maximum{
        index < POSITION_VALUE_COUNT ? POSITION_RANGE
        : index < ROTATION_END_INDEX ? ROTATION_RANGE
                                     : SCALE_MAX
      };

      if (!std::isfinite(value) || value < minimum || value > maximum) {
         return false;
      }

      ++index;
   }

   return std::get<WIDTH_INDEX>(pose) == std::get<HEIGHT_INDEX>(pose);
}

WasmHandler::Simulator::PoseLoadResult
WasmHandler::Simulator::ReadPoseFile(
  std::string const&                 path,
  std::map<std::string, TabletPose>& loaded
) noexcept(false) {
   errno = 0;

   std::ifstream input{path};
   if (!input.is_open()) {
      auto const error{errno};
      return MissingSettingsFile(path, error) ? PoseLoadResult::MISSING : PoseLoadResult::INVALID;
   }

   std::string header{};
   std::getline(input, header);
   bool valid{header == "VFRNAV_TABLET_POSES 1"};

   for (std::string line{}; valid && std::getline(input, line);) {
      valid = ParsePoseLine(line, loaded);
   }

   return valid && input.eof() ? PoseLoadResult::LOADED : PoseLoadResult::INVALID;
}

bool
WasmHandler::Simulator::ParsePoseLine(
  std::string const&                 line,
  std::map<std::string, TabletPose>& loaded
) noexcept(false) {
   std::istringstream row{line};
   std::string        aircraft{};
   TabletPose         pose{};

   row >> std::quoted(aircraft);
   for (auto& value : pose) {
      row >> value;
   }

   bool valid{!row.fail() && !aircraft.empty() && aircraft.size() < MAX_PATH && ValidPose(pose)};
   row >> std::ws;
   return valid && row.eof() && loaded.emplace(aircraft, pose).second;
}

void
WasmHandler::Simulator::LoadPoses() noexcept(false) {
   bool invalid{false};

   for (auto const& path : {std::string{POSES_FILE}, std::string{POSES_FILE} + ".bak"}) {
      std::map<std::string, TabletPose> loaded{};
      auto const                        result{ReadPoseFile(path, loaded)};
      if (result == PoseLoadResult::LOADED) {
         poses_ = std::move(loaded);

         if (path.ends_with(".bak")) {
            std::cerr << "WASM: Recovered tablet poses from the previous save" << std::endl;
         }

         return;
      }

      if (result == PoseLoadResult::MISSING) {
         continue;
      }

      invalid = true;
      errno   = 0;
      if (path.ends_with(".bak")) {
         std::cerr << "WASM: Invalid saved tablet poses: " << path << std::endl;
      } else {
         std::cerr << "WASM: Unable to read tablet poses: " << path << std::endl;
      }
   }

   pose_storage_writable_ = !invalid;

   if (invalid) {
      std::cerr << "WASM: Tablet pose saving disabled to preserve unreadable settings" << std::endl;
   }
}

bool
WasmHandler::Simulator::ReadPoseVariable(FsLVarId id, double& value) noexcept {
   if (
     id == FS_VAR_INVALID_ID || number_unit_ == FS_INVALID_UNIT
     || fsVarsLVarGet(id, number_unit_, &value) != FS_VAR_ERROR_NONE || !std::isfinite(value)
   ) {
      if (!pose_read_error_) {
         std::cerr << "WASM: Unable to read tablet pose local variables" << std::endl;
         pose_read_error_ = true;
      }

      return false;
   }

   return true;
}

void
WasmHandler::Simulator::ChangeAircraft() {
   SavePose();

   pose_aircraft_.clear();
   pose_instance_         = -1;
   pose_restored_         = false;
   pose_request_pending_  = false;
   pose_request_deadline_ = {};
   ++pose_request_id_;
}

void
WasmHandler::Simulator::OnAircraftState(SIMCONNECT_RECV_SYSTEM_STATE const& state) {
   if (!pose_request_pending_ || state.dwRequestID != pose_request_id_) {
      return;
   }

   pose_request_pending_ = false;
   auto const  text{std::span{state.szString}};
   std::string path{text.data(), text.size()};
   auto const  nul{std::find( // NOLINT(modernize-use-ranges)
     path.begin(), path.end(), '\0'
   )};

   if (nul != path.end()) {
      path.erase(nul, path.end());
   }

   if (path.empty() || path.size() >= MAX_PATH) {
      std::cerr << "WASM: SimConnect returned an invalid aircraft path for tablet placement"
                << std::endl;
      return;
   }

   std::transform( // NOLINT(modernize-use-ranges)
     path.begin(), path.end(), path.begin(), [](unsigned char ch) {
        return ch == '/' ? '\\' : static_cast<char>(std::tolower(ch));
     }
   );

   pose_aircraft_ = std::move(path);
}

void
WasmHandler::Simulator::RefreshAircraftIdentity(std::chrono::steady_clock::time_point now) noexcept(
  false
) {
   if (!pose_aircraft_.empty()) {
      return;
   }

   if (!pose_request_pending_ && now >= pose_request_deadline_) {
      ++pose_request_id_;
      pose_request_deadline_ = now + std::chrono::seconds{3};

      if (SimConnect_RequestSystemState(connection_, pose_request_id_, "AircraftLoaded") == S_OK) {
         pose_request_pending_ = true;
      } else {
         std::cerr << "WASM: Unable to request aircraft identity for tablet placement; retrying"
                   << std::endl;
      }
   }
}

bool
WasmHandler::Simulator::ReadCurrentPose(TabletPose& pose) noexcept {
   std::span<FsLVarId> variables{pose_variables_};
   std::span<double>   values{pose};
   while (!variables.empty()) {
      if (!ReadPoseVariable(variables.front(), values.front())) {
         return false;
      }

      variables = variables.subspan(1);
      values    = values.subspan(1);
   }

   return true;
}

bool
WasmHandler::Simulator::RestorePose() noexcept(false) {
   if (pose_restored_) {
      return true;
   }

   auto const saved{poses_.find(pose_aircraft_)};
   pose_current_ = saved == poses_.end() ? DEFAULT_POSE : saved->second;

   std::span<FsLVarId> variables{pose_variables_};
   std::span<double>   values{pose_current_};
   while (!variables.empty()) {
      if (fsVarsLVarSet(variables.front(), number_unit_, values.front()) != FS_VAR_ERROR_NONE) {
         std::cerr << "WASM: Unable to restore the saved tablet pose; retrying" << std::endl;
         return false;
      }

      variables = variables.subspan(1);
      values    = values.subspan(1);
   }

   WriteVariable(pose_mode_variable_, 0);

   double cancel{};
   if (!ReadPoseVariable(pose_cancel_variable_, cancel)) {
      return false;
   }

   WriteVariable(pose_cancel_variable_, cancel + 1);
   pose_restored_ = true;
   return true;
}

void
WasmHandler::Simulator::TrackPose(
  std::chrono::steady_clock::time_point now,
  TabletPose const&                     current
) noexcept(false) {
   if (!ValidPose(current)) {
      if (!pose_read_error_) {
         std::cerr << "WASM: Invalid tablet pose; not saving placement" << std::endl;
         pose_read_error_ = true;
      }

      return;
   }

   pose_read_error_ = false;
   if (current != pose_current_) {
      pose_current_          = current;
      poses_[pose_aircraft_] = current;
      pose_dirty_            = true;
      pose_save_at_          = now + POSE_SAVE_DEBOUNCE;
   }

   if (pose_dirty_ && now >= pose_save_at_) {
      SavePose();
      pose_save_at_ = now + POSE_SAVE_INTERVAL;
   }
}

void
WasmHandler::Simulator::TimeoutAircraftIdentity(std::chrono::steady_clock::time_point now) noexcept(
  false
) {
   if (pose_request_pending_ && now >= pose_request_deadline_) {
      std::cerr << "WASM: Timed out reading the aircraft identity for tablet placement; retrying"
                << std::endl;
      pose_request_pending_ = false;
   }
}

bool
WasmHandler::Simulator::SynchronizePoseAircraft() noexcept(false) {
   double instance{}, ready{};
   if (
     !ReadPoseVariable(pose_instance_variable_, instance)
     || !ReadPoseVariable(pose_ready_variable_, ready)
   ) {
      return false;
   }

   if (instance != pose_instance_) {
      // Discard pending identity responses from the previous aircraft instance.
      ChangeAircraft();
      pose_instance_ = instance;
   }

   return instance > 0 && ready == 1;
}

void
WasmHandler::Simulator::UpdatePose() noexcept(false) {
   if (!SynchronizePoseAircraft()) {
      return;
   }

   auto const now{std::chrono::steady_clock::now()};
   TimeoutAircraftIdentity(now);

   if (pose_aircraft_.empty()) {
      RefreshAircraftIdentity(now);
      return;
   }

   if (!RestorePose()) {
      return;
   }

   TabletPose current{};
   if (ReadCurrentPose(current)) {
      TrackPose(now, current);
   }
}

void
WasmHandler::Simulator::SavePose() {
   if (!pose_dirty_ || !pose_storage_writable_) {
      return;
   }

   std::ostringstream output{};
   output << "VFRNAV_TABLET_POSES 1\n" << std::setprecision(POSE_PRECISION);

   for (auto const& [aircraft, pose] : poses_) {
      output << std::quoted(aircraft);

      for (auto value : pose) {
         output << ' ' << value;
      }

      output << '\n';
   }

   std::string error{};
   if (SaveSettings(POSES_FILE, output.str(), error)) {
      pose_dirty_ = false;
   }
}
