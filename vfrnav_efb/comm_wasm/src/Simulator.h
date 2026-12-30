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

#include "CommWasm.h"

#include <chrono>
#include <array>
#include <map>
#include <MSFS/MSFS_Vars.h>
#include <MSFS/MSFS_WindowsTypes.h>
#include <vector>
#include <SimConnect.h>

/** @brief Bridge tablet input and per-aircraft placement to SimConnect and simulator variables. */
struct WasmHandler::Simulator {
   /** @brief DEFAULT_TABLET_SHORTCUT declaration. */
   static constexpr char const* DEFAULT_TABLET_SHORTCUT{"Ctrl+T"};
   /** @brief TABLET_SHORTCUT_FILE declaration. */
   static constexpr char const* TABLET_SHORTCUT_FILE{"/work/tablet-shortcut.txt"};

   /** @brief TABLET_INPUT_GROUP declaration. */
   static constexpr SIMCONNECT_INPUT_GROUP_ID TABLET_INPUT_GROUP{0x10000};
   /** @brief SHIFT_INPUT_GROUP declaration. */
   static constexpr SIMCONNECT_INPUT_GROUP_ID SHIFT_INPUT_GROUP{0x10001};
   /** @brief JOYSTICK_INPUT_GROUP declaration. */
   static constexpr SIMCONNECT_INPUT_GROUP_ID JOYSTICK_INPUT_GROUP{0x10002};
   /** @brief JOYSTICK_SCAN_GROUP_BASE declaration. */
   static constexpr SIMCONNECT_INPUT_GROUP_ID JOYSTICK_SCAN_GROUP_BASE{0x20000};
   /** @brief INPUT_NOTIFICATION_GROUP declaration. */
   static constexpr SIMCONNECT_NOTIFICATION_GROUP_ID INPUT_NOTIFICATION_GROUP{0x10000};

   /** @brief SHORTCUT_ACK_TIMEOUT declaration. */
   static constexpr auto SHORTCUT_ACK_TIMEOUT{std::chrono::milliseconds{500}};

   /** @brief Canonical shortcut label and SimConnect input definitions. */
   struct ParsedShortcut {
      /** @brief Member declaration. */
      std::string label_;
      /** @brief Member declaration. */
      std::vector<std::string> definitions_;
   };

   /** @brief Member declaration. */
   static std::string_view Trim(std::string_view value);

   /** @brief Validate a modifier-plus-letter/digit shortcut and build its input definitions.
    *
    * @param value Shortcut label to parse.
    *
    * @return Parsed shortcut, or an empty optional if invalid.
    *
    * @throws std::bad_alloc If token or definition string allocation fails.
    * @note The WASM target is built with exceptions disabled (`-fno-exceptions`); the parsing
    *       logic avoids throwing container access and returns std::nullopt for invalid input. */
   static std::optional<ParsedShortcut> ParseShortcut(std::string_view value);

   /** @brief Member declaration. */
   static std::string SimConnectExceptionMessage(
     SIMCONNECT_RECV_EXCEPTION const& exception
   ) noexcept(false);
   /** @brief Parse and uppercase one shortcut key token. */
   static std::optional<std::string> ParseShortcutToken(std::string_view part) noexcept(false);
   /** @brief Add one parsed modifier to the shortcut state. */
   static bool
   AddShortcutModifier(std::string const& token, bool& control, bool& shift, bool& alt) noexcept;
   /** @brief Record the non-modifier key token. */
   static bool AddShortcutKey(std::string const& token, std::string& key) noexcept;
   /** @brief Consume one shortcut token. */
   static bool ParseShortcutPart(
     std::string const& part,
     bool&              control,
     bool&              shift,
     bool&              alt,
     std::string&       key
   ) noexcept(false);
   /** @brief Build the canonical display label for parsed modifiers and key. */
   static std::string
   BuildShortcutLabel(bool control, bool shift, bool alt, std::string const& key) noexcept(false);
   /** @brief Build the SimConnect input definitions for parsed modifiers and key. */
   static std::vector<std::string> BuildShortcutDefinitions(
     bool               control,
     bool               shift,
     bool               alt,
     std::string const& key
   ) noexcept(false);
   /** @brief Expand modifier alternatives into shortcut definitions. */
   static std::vector<std::string> ExpandShortcutDefinitions(
     std::vector<std::vector<std::string>> const& modifier_options,
     std::string const&                           key
   ) noexcept(false);

   /** @brief TABLET_TOGGLE_EVENT declaration. */
   static constexpr SIMCONNECT_CLIENT_EVENT_ID TABLET_TOGGLE_EVENT{
     static_cast<SIMCONNECT_CLIENT_EVENT_ID>(0x10000)
   };
   /** @brief LEFT_SHIFT_DOWN_EVENT declaration. */
   static constexpr SIMCONNECT_CLIENT_EVENT_ID LEFT_SHIFT_DOWN_EVENT{
     static_cast<SIMCONNECT_CLIENT_EVENT_ID>(0x10001)
   };
   /** @brief LEFT_SHIFT_UP_EVENT declaration. */
   static constexpr SIMCONNECT_CLIENT_EVENT_ID LEFT_SHIFT_UP_EVENT{
     static_cast<SIMCONNECT_CLIENT_EVENT_ID>(0x10002)
   };
   /** @brief RIGHT_SHIFT_DOWN_EVENT declaration. */
   static constexpr SIMCONNECT_CLIENT_EVENT_ID RIGHT_SHIFT_DOWN_EVENT{
     static_cast<SIMCONNECT_CLIENT_EVENT_ID>(0x10003)
   };
   /** @brief RIGHT_SHIFT_UP_EVENT declaration. */
   static constexpr SIMCONNECT_CLIENT_EVENT_ID RIGHT_SHIFT_UP_EVENT{
     static_cast<SIMCONNECT_CLIENT_EVENT_ID>(0x10004)
   };
   /** @brief FRAME_EVENT declaration. */
   static constexpr SIMCONNECT_CLIENT_EVENT_ID FRAME_EVENT{
     static_cast<SIMCONNECT_CLIENT_EVENT_ID>(0x10005)
   };
   /** @brief JOYSTICK_SCAN_EVENT declaration. */
   static constexpr SIMCONNECT_CLIENT_EVENT_ID JOYSTICK_SCAN_EVENT{
     static_cast<SIMCONNECT_CLIENT_EVENT_ID>(0x10006)
   };
   /** @brief JOYSTICK_TOGGLE_EVENT declaration. */
   static constexpr SIMCONNECT_CLIENT_EVENT_ID JOYSTICK_TOGGLE_EVENT{
     static_cast<SIMCONNECT_CLIENT_EVENT_ID>(0x10007)
   };
   /** @brief GET_PORT_EVENT declaration. */
   static constexpr SIMCONNECT_CLIENT_EVENT_ID GET_PORT_EVENT{
     static_cast<SIMCONNECT_CLIENT_EVENT_ID>(0x10009)
   };

   /** @brief Simulator declaration. */
   explicit Simulator(WasmHandler& handler);

   /** @brief Track a remapping until SimConnect acknowledges it or reports an exception. */
   struct PendingShortcut {
      /** @brief Member declaration. */
      std::string request_id_;
      /** @brief Member declaration. */
      std::string requested_;
      /** @brief Member declaration. */
      std::string previous_;
      /** @brief Member declaration. */
      std::vector<DWORD> send_ids_;
      /** @brief Member declaration. */
      std::chrono::steady_clock::time_point deadline_{};
   };

   /** @brief Register simulator variables, restore settings, and open SimConnect. */
   void Initialize();

   /** @brief Advance pending input changes and aircraft pose synchronization. */
   void Update();

   /** @brief Persist the current pose and close the simulator connection. */
   void Shutdown();

   /** @brief Ask the server to republish its port. */
   bool RequestServerPort();

   /** @brief Request a shortcut change; return an immediate result or defer the response.
    *
    * @param request_id Correlation ID for a deferred response.
    * @param label Requested shortcut.
    *
    * @return Immediate response, or an empty optional if the response is deferred. */
   std::optional<std::string> SetShortcut(std::string_view request_id, std::string_view label);
   /** @brief Get, capture, cancel, or clear a joystick binding.
    *
    * @param request_id Correlation ID for a deferred response.
    * @param action Requested joystick operation.
    *
    * @return Immediate response, or an empty optional if the response is deferred. */
   std::optional<std::string> JoystickRequest(std::string_view request_id, std::string_view action);

private:
   static constexpr char const*                POSES_FILE{"/work/tablet-poses.txt"};
   static constexpr SIMCONNECT_CLIENT_EVENT_ID AIRCRAFT_LOADED_EVENT{
     static_cast<SIMCONNECT_CLIENT_EVENT_ID>(0x10008)
   };

   static constexpr std::size_t TABLET_POSE_VALUES = 8;
   static constexpr DWORD       DEFAULT_POSE_REQUEST_ID{0x30000};

   /** @brief Serialized tablet placement values associated with an aircraft identity. */
   using TabletPose = std::array<double, TABLET_POSE_VALUES>;

   /** @brief Result of reading one saved tablet pose file. */
   enum class PoseLoadResult {
      /** @brief Pose file was loaded successfully. */
      LOADED,
      /** @brief Pose file does not exist. */
      MISSING,
      /** @brief Pose file exists but is invalid. */
      INVALID
   };

   /** @brief Report a failed settings write. */
   static bool
   SaveFailure(std::string& error, std::string_view path, char const* operation) noexcept(false);
   /** @brief Remove a temporary settings file, reporting unexpected failures. */
   static void RemoveTemporarySettings(std::string const& temporary) noexcept(false);
   /** @brief Open, write, and close a temporary settings file. */
   static bool WriteTemporarySettings(
     std::string const& path,
     std::string const& temporary,
     std::string_view   contents,
     std::string&       error
   ) noexcept(false);
   /** @brief Back up an existing settings file before replacing it. */
   static bool BackupSettings(
     std::string const& path,
     std::string const& temporary,
     std::string const& backup,
     bool&              had_previous,
     std::string&       error
   ) noexcept(false);
   /** @brief Commit a temporary settings file, restoring the backup on failure. */
   static bool CommitSettings(
     std::string const& path,
     std::string const& temporary,
     std::string const& backup,
     bool               had_previous,
     std::string&       error
   ) noexcept(false);
   static bool
   SaveSettings(char const* path, std::string_view contents, std::string& error) noexcept(false);
   static bool MissingSettingsFile(std::string_view path, int error) noexcept;
   static bool ValidPose(TabletPose const& pose) noexcept;
   /** @brief Read and validate one saved pose file. */
   static PoseLoadResult
   ReadPoseFile(std::string const& path, std::map<std::string, TabletPose>& loaded) noexcept(false);
   /** @brief Parse and validate one pose line into loaded. */
   static bool ParsePoseLine(
     std::string const&                 line,
     std::map<std::string, TabletPose>& loaded
   ) noexcept(false);

   /** @brief Register placement variables and load previously saved aircraft poses. */
   void InitializePose() noexcept(false);
   void LoadPoses() noexcept(false);
   /** @brief Resolve the active aircraft, restore its pose, and track placement edits. */
   void UpdatePose() noexcept(false);
   void SavePose() noexcept(false);
   /** @brief Flush the old pose and invalidate pending identity requests on aircraft change. */
   void ChangeAircraft() noexcept(false);
   void OnAircraftState(SIMCONNECT_RECV_SYSTEM_STATE const& state) noexcept(false);
   bool ReadPoseVariable(FsLVarId id, double& value) noexcept;
   /** @brief Refresh or request the current aircraft identity when it is not yet known. */
   void RefreshAircraftIdentity(std::chrono::steady_clock::time_point now) noexcept(false);
   /** @brief Clear an expired pending aircraft identity request. */
   void TimeoutAircraftIdentity(std::chrono::steady_clock::time_point now) noexcept(false);
   /** @brief Read the instance/ready variables and reset state on instance change. */
   bool SynchronizePoseAircraft() noexcept(false);
   /** @brief Restore the saved placement for the resolved aircraft. */
   bool RestorePose() noexcept(false);
   /** @brief Read the current placement variables into pose. */
   bool ReadCurrentPose(TabletPose& pose) noexcept;
   /** @brief Validate, remember, and persist the current placement. */
   void TrackPose(std::chrono::steady_clock::time_point now, TabletPose const& current) noexcept(
     false
   );

   std::array<FsLVarId, TABLET_POSE_VALUES> pose_variables_{};
   FsLVarId                                 pose_instance_variable_{FS_VAR_INVALID_ID};
   FsLVarId                                 pose_ready_variable_{FS_VAR_INVALID_ID};
   FsLVarId                                 pose_mode_variable_{FS_VAR_INVALID_ID};
   FsLVarId                                 pose_cancel_variable_{FS_VAR_INVALID_ID};
   std::map<std::string, TabletPose>        poses_{};
   std::string                              pose_aircraft_{};
   TabletPose                               pose_current_{};
   double                                   pose_instance_{-1};
   bool                                     pose_restored_{false};
   bool                                     pose_dirty_{false};
   bool                                     pose_storage_writable_{true};
   bool                                     pose_read_error_{false};
   DWORD                                    pose_request_id_{DEFAULT_POSE_REQUEST_ID};
   bool                                     pose_request_pending_{false};
   std::chrono::steady_clock::time_point    pose_request_deadline_{};
   std::chrono::steady_clock::time_point    pose_save_at_{};

   static constexpr char const*  JOYSTICK_FILE{"/work/tablet-joystick.txt"};
   static constexpr unsigned int JOYSTICK_BUTTON_COUNT{128};

   struct JoystickBinding {
      SIMCONNECT_CONTROLLER_ITEM controller_{};
      unsigned int               button_{};
   };

   struct JoystickChange {
      std::string                           request_id_;
      std::optional<JoystickBinding>        requested_{};
      std::vector<DWORD>                    send_ids_{};
      std::chrono::steady_clock::time_point deadline_{};
   };

   /** @brief Track controller enumeration and temporary input groups during button capture. */
   struct JoystickCapture {
      struct Button {
         JoystickBinding           binding_{};
         DWORD                     packet_{};
         SIMCONNECT_INPUT_GROUP_ID group_{};
         bool                      rejected_{false};
      };
      std::string                            request_id_;
      std::vector<Button>                    buttons_{};
      std::vector<SIMCONNECT_INPUT_GROUP_ID> groups_{};
      std::vector<DWORD>                     send_ids_{};
      std::optional<DWORD>                   pressed_{};
      bool                                   armed_{false};
      std::chrono::steady_clock::time_point  arm_at_{};
      std::chrono::steady_clock::time_point  deadline_{};
   };

   [[nodiscard]] std::string JoystickLabel() const;
   bool ReadJoystickBinding(std::ifstream& input, JoystickBinding& binding) noexcept(false);
   void LoadJoystick() noexcept(false);
   bool SaveJoystick(std::optional<JoystickBinding> const& binding, std::string& error) noexcept(
     false
   );
   bool MapJoystick(
     std::optional<JoystickBinding> const& binding,
     std::vector<DWORD>&                   send_ids
   ) noexcept(false);
   bool TrackJoystickCall(HRESULT result, std::vector<DWORD>& send_ids) noexcept(false);
   [[nodiscard]] bool CanStartJoystickOperation() const noexcept;
   std::optional<std::string> EnsureJoystickConnection() noexcept(false);
   std::string                CancelJoystickOperation() noexcept(false);
   std::optional<std::string> ClearJoystick(std::string_view request_id) noexcept(false);
   std::optional<std::string> CaptureJoystick(std::string_view request_id) noexcept(false);
   void                       ResolveSavedJoystick() noexcept(false);
   void                       BeginJoystickCapture() noexcept(false);
   void ExpireJoystickTimeouts(std::chrono::steady_clock::time_point now) noexcept(false);
   void ArmJoystickIfReady(std::chrono::steady_clock::time_point now) noexcept(false);
   void CommitJoystickChange(std::chrono::steady_clock::time_point now) noexcept(false);
   bool RejectJoystickMappingException(SIMCONNECT_RECV_EXCEPTION const& exception) noexcept;
   bool HasActiveJoystickPacket(DWORD send_id) const noexcept;
   /** @brief Remove temporary controller input mappings and report cleanup failure.
    *
    * @return Whether cleanup succeeded. */
   bool StopJoystickScan();
   void FailJoystick(std::string const& error);
   void UpdateJoystick();
   void OnControllers(SIMCONNECT_RECV_CONTROLLERS_LIST const& controllers);
   /** @brief Accept a captured button only after the scan is armed and the button is released.
    *
    * @param value Encoded button event identifying the button and transition. */
   void               OnJoystickButton(DWORD value);
   bool               OnJoystickException(SIMCONNECT_RECV_EXCEPTION const& exception);
   void               RestoreJoystick();
   bool               EnumerateJoysticks();
   bool               StartJoystickScan();
   bool               ArmJoystickScan();
   [[nodiscard]] bool HasJoystickScanButtons(SIMCONNECT_INPUT_GROUP_ID group) const;

   /** @brief Route SimConnect events and exceptions to the owning simulator instance.
    *
    * @param data SimConnect event data.
    * @param context Owning simulator instance. */
   static void CALLBACK Dispatch(SIMCONNECT_RECV* data, DWORD, void* context);

   void WriteVariable(FsLVarId id, double value);

   void UpdateShift() noexcept;
   void HandleFrameEvent(SIMCONNECT_RECV const& data) noexcept(false);
   void HandleFilenameEvent(SIMCONNECT_RECV const& data) noexcept(false);
   void HandleClientEvent(SIMCONNECT_RECV_EVENT const& event) noexcept(false);
   bool HandleToggleEvent(SIMCONNECT_RECV_EVENT const& event) noexcept(false);
   bool HandleJoystickEvent(SIMCONNECT_RECV_EVENT const& event) noexcept(false);
   bool HandleShiftToggleEvent(DWORD event_id) noexcept;
   void HandleShiftEvent(DWORD event_id) noexcept;
   void HandleQuit() noexcept(false);
   void TryOpen() noexcept(false);
   bool RegisterSimConnectCallbacks() noexcept(false);
   bool RegisterClientEvents() noexcept(false);
   bool ConfigureInputNotificationGroup() noexcept(false);

   void ConfigureShiftGroup() noexcept(false);

   bool MapShortcut(
     ParsedShortcut const& shortcut,
     std::vector<DWORD>&   send_ids,
     std::string&          error
   ) noexcept(false);

   void ConfigureInitialShortcut() noexcept(false);

   bool RestoreShortcut(std::string const& label) noexcept(false);

   bool SaveShortcut(std::string const& label) noexcept(false);

   void OnException(SIMCONNECT_RECV_EXCEPTION const& exception) noexcept(false);
   bool HandlePendingShortcutException(SIMCONNECT_RECV_EXCEPTION const& exception) noexcept(false);
   void HandleInitialMappingException(SIMCONNECT_RECV_EXCEPTION const& exception) noexcept(false);

   WasmHandler*                            handler_;
   HANDLE                                  connection_{0};
   FsLVarId                                toggle_request_variable_{FS_VAR_INVALID_ID};
   FsLVarId                                shift_variable_{FS_VAR_INVALID_ID};
   FsUnitId                                number_unit_{FS_INVALID_UNIT};
   bool                                    left_shift_held_{false};
   bool                                    right_shift_held_{false};
   bool                                    shift_held_{false};
   std::vector<DWORD>                      initial_mapping_send_ids_{};
   std::optional<PendingShortcut>          pending_{};
   std::optional<JoystickBinding>          joystick_{};
   bool                                    joystick_resolved_{false};
   bool                                    joystick_group_created_{false};
   std::optional<JoystickChange>           joystick_change_{};
   std::optional<JoystickCapture>          joystick_capture_{};
   std::vector<SIMCONNECT_CONTROLLER_ITEM> controllers_{};
   std::vector<DWORD>                      joystick_initial_send_ids_{};
   std::vector<DWORD>                      joystick_cleanup_send_ids_{};
   bool                                    enumerating_joysticks_{false};
   std::chrono::steady_clock::time_point   joystick_enumeration_deadline_{};
};
