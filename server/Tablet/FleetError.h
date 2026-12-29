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

#pragma once

#include "VfsWatcher.h"

#ifndef NOMINMAX
#   define NOMINMAX
#endif

#include <json/json.inl>

#include <filesystem>
#include <optional>
#include <stdexcept>
#include <string>
#include <string_view>

namespace tablet {

/** @brief FleetDiagnostic declaration. */
struct FleetDiagnostic {
   /** @brief Member declaration. */
   std::optional<std::string> path_{};
   /** @brief Member declaration. */
   std::optional<std::string> name_{};
   /** @brief Member declaration. */
   std::optional<std::string> error_{};
   /** @brief Member declaration. */
   std::string code_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"path", &FleetDiagnostic::path_},
     js::_{"name", &FleetDiagnostic::name_},
     js::_{"error", &FleetDiagnostic::error_},
     js::_{"code", &FleetDiagnostic::code_},
   };
};

/** @brief VfsStatusJson declaration. */
struct VfsStatusJson {
   /** @brief available declaration. */
   bool available_{};
   /** @brief state declaration. */
   int state_{};
   /** @brief Member declaration. */
   std::string detail_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"available", &VfsStatusJson::available_},
     js::_{"status", &VfsStatusJson::state_},
     js::_{"detail", &VfsStatusJson::detail_},
   };
};

/** @brief FleetError declaration. */
class FleetError : public std::runtime_error {
public:
   /** @brief class declaration. */
   enum class Code {
      // Fleet
      /** @brief Error code MSFS_NOT_FOUND. */
      MSFS_NOT_FOUND,
      /** @brief Error code COMMUNITY_FROM_CFG_NOT_FOUND. */
      COMMUNITY_FROM_CFG_NOT_FOUND,
      /** @brief Error code INVALID_OPERATION. */
      INVALID_OPERATION,
      /** @brief Error code OPERATION_RUNNING. */
      OPERATION_RUNNING,
      /** @brief Error code COMMUNITY_MISSING. */
      COMMUNITY_MISSING,
      /** @brief Error code SELECTION_NOT_ARRAY. */
      SELECTION_NOT_ARRAY,
      /** @brief Error code SELECTION_IDS_NOT_STRINGS. */
      SELECTION_IDS_NOT_STRINGS,
      /** @brief Error code MANAGED_PACKAGE_WRONG_AIRCRAFT. */
      MANAGED_PACKAGE_WRONG_AIRCRAFT,

      // FileSystem
      /** @brief Error code SHA256_INIT_FAILED. */
      SHA256_INIT_FAILED,
      /** @brief Error code REPARSE_PATH_UNSUPPORTED. */
      REPARSE_PATH_UNSUPPORTED,
      /** @brief Error code CANNOT_READ_FILE. */
      CANNOT_READ_FILE,
      /** @brief Error code READ_FAILED. */
      READ_FAILED,
      /** @brief Error code INVALID_UTF16_FILE. */
      INVALID_UTF16_FILE,
      /** @brief Error code INVALID_UTF16_CONFIG. */
      INVALID_UTF16_CONFIG,
      /** @brief Error code SHA256_FAILED. */
      SHA256_FAILED,
      /** @brief Error code EMPTY_VIRTUAL_PATH. */
      EMPTY_VIRTUAL_PATH,
      /** @brief Error code ABSOLUTE_ATTACHMENT_PATH. */
      ABSOLUTE_ATTACHMENT_PATH,
      /** @brief Error code ATTACHMENT_TRAVERSAL. */
      ATTACHMENT_TRAVERSAL,
      /** @brief Error code DEPENDENCY_NOT_READABLE. */
      DEPENDENCY_NOT_READABLE,
      /** @brief Error code CANNOT_WRITE_PATCH_FILE. */
      CANNOT_WRITE_PATCH_FILE,

      // INI
      /** @brief Error code MALFORMED_INI_SECTION. */
      MALFORMED_INI_SECTION,
      /** @brief Error code DUPLICATE_INI_SECTION. */
      DUPLICATE_INI_SECTION,

      // Template
      /** @brief Error code INVALID_TEMPLATE_REPLACEMENT. */
      INVALID_TEMPLATE_REPLACEMENT,
      /** @brief Error code MISSING_TEMPLATE_REPLACEMENT. */
      MISSING_TEMPLATE_REPLACEMENT,
      /** @brief Error code UNUSED_TEMPLATE_REPLACEMENT. */
      UNUSED_TEMPLATE_REPLACEMENT,

      // Rig
      /** @brief Error code RIG_DESTINATION_EXISTS. */
      RIG_DESTINATION_EXISTS,

      // VFS
      /** @brief Error code CANNOT_WATCH_VFS. */
      CANNOT_WATCH_VFS,
      /** @brief Error code VFS_WATCHER_FAILED. */
      VFS_WATCHER_FAILED,
      /** @brief Error code CANNOT_REARM_VFS_WATCHER. */
      CANNOT_REARM_VFS_WATCHER,
      /** @brief Error code VFS_WATCH_DIR_NOT_FOUND. */
      VFS_WATCH_DIR_NOT_FOUND,

      // Package
      /** @brief Error code INVALID_OWNERSHIP_METADATA. */
      INVALID_OWNERSHIP_METADATA,
      /** @brief Error code INVALID_OWNERSHIP_FILE_LIST. */
      INVALID_OWNERSHIP_FILE_LIST,
      /** @brief Error code EMPTY_OWNERSHIP_FILE_LIST. */
      EMPTY_OWNERSHIP_FILE_LIST,
      /** @brief Error code PACKAGE_MODIFIED. */
      PACKAGE_MODIFIED,
      /** @brief Error code PACKAGE_INCOMPLETE. */
      PACKAGE_INCOMPLETE,
      /** @brief Error code MISSING_GENERATOR_RESOURCE. */
      MISSING_GENERATOR_RESOURCE,
      /** @brief Error code INVALID_GENERATOR_RESOURCE. */
      INVALID_GENERATOR_RESOURCE,

      // Planer
      /** @brief Error code INVALID_ATTACH_OFFSET. */
      INVALID_ATTACH_OFFSET,
      /** @brief Error code NON_FINITE_ATTACH_OFFSET. */
      NON_FINITE_ATTACH_OFFSET,
      /** @brief Error code SOURCE_OUTSIDE_ROOTS. */
      SOURCE_OUTSIDE_ROOTS,
      /** @brief Error code UNREADABLE_TABLET_ATTACHMENT. */
      UNREADABLE_TABLET_ATTACHMENT,
      /** @brief Error code MULTIFUNCTION_COCKPIT_EFB. */
      MULTIFUNCTION_COCKPIT_EFB,
      /** @brief Error code INVALID_CAMERA_COORDINATES. */
      INVALID_CAMERA_COORDINATES,
      /** @brief Error code MISSING_CAMERA_EYEPOINT. */
      MISSING_CAMERA_EYEPOINT,
      /** @brief Error code NON_FINITE_CAMERA_POSITION. */
      NON_FINITE_CAMERA_POSITION,
      /** @brief Error code NO_READABLE_ATTACHED_OBJECTS. */
      NO_READABLE_ATTACHED_OBJECTS,
      /** @brief Error code TABLET_NESTED_TOO_DEEP. */
      TABLET_NESTED_TOO_DEEP,
      /** @brief Error code CANNOT_DETERMINE_NESTED_PATH. */
      CANNOT_DETERMINE_NESTED_PATH,
      /** @brief Error code NO_MODULAR_PRESETS. */
      NO_MODULAR_PRESETS,
      /** @brief Error code NO_SELECTABLE_MODULAR_PRESETS. */
      NO_SELECTABLE_MODULAR_PRESETS,
      /** @brief Error code DEPENDENCY_REQUIRES_DEEP_SCAN. */
      DEPENDENCY_REQUIRES_DEEP_SCAN,

      // Rig path
      /** @brief Error code RIG_PATH_MUST_BE_RELATIVE. */
      RIG_PATH_MUST_BE_RELATIVE,
      /** @brief Error code RIG_PATH_TRAVERSAL. */
      RIG_PATH_TRAVERSAL,
      /** @brief Error code RIG_FRAGMENT_TERMINAL_LF. */
      RIG_FRAGMENT_TERMINAL_LF,

      // Transaction
      /** @brief Error code UNKNOWN_AIRCRAFT_SELECTION. */
      UNKNOWN_AIRCRAFT_SELECTION,
      /** @brief Error code CANNOT_PATCH_AIRCRAFT. */
      CANNOT_PATCH_AIRCRAFT,
      /** @brief Error code UNABLE_TO_ALLOCATE_STAGING. */
      UNABLE_TO_ALLOCATE_STAGING,
   };

   /** @brief Member declaration. */
   static constexpr std::string_view ToKey(Code code) noexcept {
      switch (code) {
         case Code::MSFS_NOT_FOUND:
            return "msfsNotFound";
         case Code::COMMUNITY_FROM_CFG_NOT_FOUND:
            return "communityFromCfgNotFound";
         case Code::INVALID_OPERATION:
            return "invalidOperation";
         case Code::OPERATION_RUNNING:
            return "operationRunning";
         case Code::COMMUNITY_MISSING:
            return "communityMissing";
         case Code::SELECTION_NOT_ARRAY:
            return "selectionNotArray";
         case Code::SELECTION_IDS_NOT_STRINGS:
            return "selectionIdsNotStrings";
         case Code::MANAGED_PACKAGE_WRONG_AIRCRAFT:
            return "managedPackageWrongAircraft";
         case Code::SHA256_INIT_FAILED:
            return "sha256InitFailed";
         case Code::REPARSE_PATH_UNSUPPORTED:
            return "reparsePathUnsupported";
         case Code::CANNOT_READ_FILE:
            return "cannotReadFile";
         case Code::READ_FAILED:
            return "readFailed";
         case Code::INVALID_UTF16_FILE:
            return "invalidUtf16File";
         case Code::INVALID_UTF16_CONFIG:
            return "invalidUtf16Config";
         case Code::SHA256_FAILED:
            return "sha256Failed";
         case Code::EMPTY_VIRTUAL_PATH:
            return "emptyVirtualPath";
         case Code::ABSOLUTE_ATTACHMENT_PATH:
            return "absoluteAttachmentPath";
         case Code::ATTACHMENT_TRAVERSAL:
            return "attachmentTraversal";
         case Code::DEPENDENCY_NOT_READABLE:
            return "dependencyNotReadable";
         case Code::CANNOT_WRITE_PATCH_FILE:
            return "cannotWritePatchFile";

         case Code::MALFORMED_INI_SECTION:
            return "malformedIniSection";
         case Code::DUPLICATE_INI_SECTION:
            return "duplicateIniSection";

         case Code::INVALID_TEMPLATE_REPLACEMENT:
            return "invalidTemplateReplacement";
         case Code::MISSING_TEMPLATE_REPLACEMENT:
            return "missingTemplateReplacement";
         case Code::UNUSED_TEMPLATE_REPLACEMENT:
            return "unusedTemplateReplacement";

         case Code::RIG_DESTINATION_EXISTS:
            return "rigDestinationExists";

         case Code::CANNOT_WATCH_VFS:
            return "cannotWatchVfs";
         case Code::VFS_WATCHER_FAILED:
            return "vfsWatcherFailed";
         case Code::CANNOT_REARM_VFS_WATCHER:
            return "cannotRearmVfsWatcher";
         case Code::VFS_WATCH_DIR_NOT_FOUND:
            return "vfsWatchDirNotFound";

         case Code::INVALID_OWNERSHIP_METADATA:
            return "invalidOwnershipMetadata";
         case Code::INVALID_OWNERSHIP_FILE_LIST:
            return "invalidOwnershipFileList";
         case Code::EMPTY_OWNERSHIP_FILE_LIST:
            return "emptyOwnershipFileList";
         case Code::PACKAGE_MODIFIED:
            return "packageModified";
         case Code::PACKAGE_INCOMPLETE:
            return "packageIncomplete";
         case Code::MISSING_GENERATOR_RESOURCE:
            return "missingGeneratorResource";
         case Code::INVALID_GENERATOR_RESOURCE:
            return "invalidGeneratorResource";

         case Code::INVALID_ATTACH_OFFSET:
            return "invalidAttachOffset";
         case Code::NON_FINITE_ATTACH_OFFSET:
            return "nonFiniteAttachOffset";
         case Code::SOURCE_OUTSIDE_ROOTS:
            return "sourceOutsideRoots";
         case Code::UNREADABLE_TABLET_ATTACHMENT:
            return "unreadableTabletAttachment";
         case Code::MULTIFUNCTION_COCKPIT_EFB:
            return "multifunctionCockpitEfb";
         case Code::INVALID_CAMERA_COORDINATES:
            return "invalidCameraCoordinates";
         case Code::MISSING_CAMERA_EYEPOINT:
            return "missingCameraEyepoint";
         case Code::NON_FINITE_CAMERA_POSITION:
            return "nonFiniteCameraPosition";
         case Code::NO_READABLE_ATTACHED_OBJECTS:
            return "noReadableAttachedObjects";
         case Code::TABLET_NESTED_TOO_DEEP:
            return "tabletNestedTooDeep";
         case Code::CANNOT_DETERMINE_NESTED_PATH:
            return "cannotDetermineNestedPath";
         case Code::NO_MODULAR_PRESETS:
            return "noModularPresets";
         case Code::NO_SELECTABLE_MODULAR_PRESETS:
            return "noSelectableModularPresets";
         case Code::DEPENDENCY_REQUIRES_DEEP_SCAN:
            return "dependencyRequiresDeepScan";

         case Code::RIG_PATH_MUST_BE_RELATIVE:
            return "rigPathMustBeRelative";
         case Code::RIG_PATH_TRAVERSAL:
            return "rigPathTraversal";
         case Code::RIG_FRAGMENT_TERMINAL_LF:
            return "rigFragmentTerminalLf";

         case Code::UNKNOWN_AIRCRAFT_SELECTION:
            return "unknownAircraftSelection";
         case Code::CANNOT_PATCH_AIRCRAFT:
            return "cannotPatchAircraft";
         case Code::UNABLE_TO_ALLOCATE_STAGING:
            return "unableToAllocateStaging";
      }
      return "unknown";
   }

   /** @brief FleetError declaration. */
   explicit FleetError(Code code)
      : std::runtime_error(Format(code, {}))
      , code_{code} {}

   /** @brief FleetError declaration. */
   FleetError(Code code, std::filesystem::path const& path)
      : std::runtime_error(Format(code, {.path_ = path.string()}))
      , code_{code}
      , path_{path} {}

   /** @brief FleetError declaration. */
   FleetError(Code code, std::filesystem::path const& path, std::string_view detail)
      : std::runtime_error(Format(code, {.path_ = path.string(), .error_ = std::string{detail}}))
      , code_{code}
      , path_{path} {}

   /** @brief FleetError declaration. */
   explicit FleetError(VfsStatus const& status)
      : std::runtime_error(
          "VFS_STATUS:"
          + js::Stringify(
            VfsStatusJson{
              .available_ = status.available_,
              .state_     = static_cast<int>(status.state_),
              .detail_    = status.detail_
            }
          )
        ) {}

   /** @brief WithName declaration. */
   static FleetError WithName(Code code, std::string_view name) {
      return FleetError{Format(code, {.name_ = std::string{name}})};
   }

   /** @brief WithDetail declaration. */
   static FleetError WithDetail(Code code, std::string_view detail) {
      return FleetError{Format(code, {.error_ = std::string{detail}})};
   }

   /** @brief GetCode declaration. */
   [[nodiscard]] Code GetCode() const noexcept { return code_; }
   /** @brief Member declaration. */
   [[nodiscard]] std::filesystem::path const& GetPath() const noexcept { return path_; }

private:
   Code                  code_{Code::INVALID_OPERATION};
   std::filesystem::path path_{};

   explicit FleetError(std::string const& message)
      : std::runtime_error(message) {}

   static std::string Format(Code code, FleetDiagnostic payload) {
      payload.code_ = ToKey(code);
      return "FLEET_ERR:" + js::Stringify(payload);
   }
};

/** @brief FleetMessage declaration. */
class FleetMessage {
public:
   /** @brief class declaration. */
   enum class Code {
      /** @brief Error code PACKAGE_REMOVED. */
      PACKAGE_REMOVED,
      /** @brief Error code DUPLICATE_CONTAINER. */
      DUPLICATE_CONTAINER,
      /** @brief Error code VFS_MASK_STOCK_UPDATES. */
      VFS_MASK_STOCK_UPDATES,
      /** @brief Error code CANNOT_INSPECT_MANIFEST. */
      CANNOT_INSPECT_MANIFEST,
      /** @brief Error code CANNOT_VERIFY_OVERLAY. */
      CANNOT_VERIFY_OVERLAY,
      /** @brief Error code NON_OWNED_OVERLAY. */
      NON_OWNED_OVERLAY,
      /** @brief Error code LEGACY_MANAGED_PACKAGE. */
      LEGACY_MANAGED_PACKAGE,
      /** @brief Error code INSTALLED_VERIFIED_LOCALLY. */
      INSTALLED_VERIFIED_LOCALLY,
      /** @brief Error code VFS_MONITORING_STOPPED. */
      VFS_MONITORING_STOPPED,

      // Planer
      /** @brief Error code CANNOT_READ_PILOT_CAMERA. */
      CANNOT_READ_PILOT_CAMERA,
      /** @brief Error code POSITION_ESTIMATED. */
      POSITION_ESTIMATED,
      /** @brief Error code CANNOT_RECOVER_STOCK_METADATA. */
      CANNOT_RECOVER_STOCK_METADATA,
      /** @brief Error code PRESET_NO_FLTSIM0. */
      PRESET_NO_FLTSIM0,
      /** @brief Error code PRESET_AIRCRAFT_CFG_UNREADABLE. */
      PRESET_AIRCRAFT_CFG_UNREADABLE,
   };

   /** @brief Member declaration. */
   static constexpr std::string_view ToKey(Code code) noexcept {
      switch (code) {
         case Code::PACKAGE_REMOVED:
            return "packageRemoved";
         case Code::DUPLICATE_CONTAINER:
            return "duplicateContainer";
         case Code::VFS_MASK_STOCK_UPDATES:
            return "vfsMaskStockUpdates";
         case Code::CANNOT_INSPECT_MANIFEST:
            return "cannotInspectManifest";
         case Code::CANNOT_VERIFY_OVERLAY:
            return "cannotVerifyOverlay";
         case Code::NON_OWNED_OVERLAY:
            return "nonOwnedOverlay";
         case Code::LEGACY_MANAGED_PACKAGE:
            return "legacyManagedPackage";
         case Code::INSTALLED_VERIFIED_LOCALLY:
            return "installedVerifiedLocally";

         case Code::VFS_MONITORING_STOPPED:
            return "vfsMonitoringStopped";

         case Code::CANNOT_READ_PILOT_CAMERA:
            return "cannotReadPilotCamera";
         case Code::POSITION_ESTIMATED:
            return "positionEstimated";
         case Code::CANNOT_RECOVER_STOCK_METADATA:
            return "cannotRecoverStockMetadata";
         case Code::PRESET_NO_FLTSIM0:
            return "presetNoFltsim0";
         case Code::PRESET_AIRCRAFT_CFG_UNREADABLE:
            return "presetAircraftCfgUnreadable";
      }
      return "unknown";
   }

   /** @brief Member declaration. */
   static std::string Make(Code code) { return Format(code, {}); }

   /** @brief Member declaration. */
   static std::string Make(Code code, std::filesystem::path const& path) {
      return Format(code, {.path_ = path.string()});
   }

   /** @brief Member declaration. */
   static std::string Make(Code code, std::filesystem::path const& path, std::string_view detail) {
      return Format(code, {.path_ = path.string(), .error_ = std::string{detail}});
   }

   /** @brief Member declaration. */
   static std::string MakeWithName(Code code, std::string_view name, std::string_view detail = {}) {
      FleetDiagnostic payload{.name_ = std::string{name}};
      if (!detail.empty()) {
         payload.error_ = detail;
      }
      return Format(code, std::move(payload));
   }

private:
   static std::string Format(Code code, FleetDiagnostic payload) {
      payload.code_ = ToKey(code);
      return "FLEET_MSG:" + js::Stringify(payload);
   }
};

}  // namespace tablet
