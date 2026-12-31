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

#include <json/json.h>

#include <algorithm>
#include <array>
#include <filesystem>
#include <optional>
#include <utility>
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
      constexpr std::array<std::pair<Code, std::string_view>, 57> KEYS{{
        {Code::MSFS_NOT_FOUND, "msfsNotFound"},
        {Code::COMMUNITY_FROM_CFG_NOT_FOUND, "communityFromCfgNotFound"},
        {Code::INVALID_OPERATION, "invalidOperation"},
        {Code::OPERATION_RUNNING, "operationRunning"},
        {Code::COMMUNITY_MISSING, "communityMissing"},
        {Code::SELECTION_NOT_ARRAY, "selectionNotArray"},
        {Code::SELECTION_IDS_NOT_STRINGS, "selectionIdsNotStrings"},
        {Code::MANAGED_PACKAGE_WRONG_AIRCRAFT, "managedPackageWrongAircraft"},
        {Code::SHA256_INIT_FAILED, "sha256InitFailed"},
        {Code::REPARSE_PATH_UNSUPPORTED, "reparsePathUnsupported"},
        {Code::CANNOT_READ_FILE, "cannotReadFile"},
        {Code::READ_FAILED, "readFailed"},
        {Code::INVALID_UTF16_FILE, "invalidUtf16File"},
        {Code::INVALID_UTF16_CONFIG, "invalidUtf16Config"},
        {Code::SHA256_FAILED, "sha256Failed"},
        {Code::EMPTY_VIRTUAL_PATH, "emptyVirtualPath"},
        {Code::ABSOLUTE_ATTACHMENT_PATH, "absoluteAttachmentPath"},
        {Code::ATTACHMENT_TRAVERSAL, "attachmentTraversal"},
        {Code::DEPENDENCY_NOT_READABLE, "dependencyNotReadable"},
        {Code::CANNOT_WRITE_PATCH_FILE, "cannotWritePatchFile"},
        {Code::MALFORMED_INI_SECTION, "malformedIniSection"},
        {Code::DUPLICATE_INI_SECTION, "duplicateIniSection"},
        {Code::INVALID_TEMPLATE_REPLACEMENT, "invalidTemplateReplacement"},
        {Code::MISSING_TEMPLATE_REPLACEMENT, "missingTemplateReplacement"},
        {Code::UNUSED_TEMPLATE_REPLACEMENT, "unusedTemplateReplacement"},
        {Code::RIG_DESTINATION_EXISTS, "rigDestinationExists"},
        {Code::CANNOT_WATCH_VFS, "cannotWatchVfs"},
        {Code::VFS_WATCHER_FAILED, "vfsWatcherFailed"},
        {Code::CANNOT_REARM_VFS_WATCHER, "cannotRearmVfsWatcher"},
        {Code::VFS_WATCH_DIR_NOT_FOUND, "vfsWatchDirNotFound"},
        {Code::INVALID_OWNERSHIP_METADATA, "invalidOwnershipMetadata"},
        {Code::INVALID_OWNERSHIP_FILE_LIST, "invalidOwnershipFileList"},
        {Code::EMPTY_OWNERSHIP_FILE_LIST, "emptyOwnershipFileList"},
        {Code::PACKAGE_MODIFIED, "packageModified"},
        {Code::PACKAGE_INCOMPLETE, "packageIncomplete"},
        {Code::MISSING_GENERATOR_RESOURCE, "missingGeneratorResource"},
        {Code::INVALID_GENERATOR_RESOURCE, "invalidGeneratorResource"},
        {Code::INVALID_ATTACH_OFFSET, "invalidAttachOffset"},
        {Code::NON_FINITE_ATTACH_OFFSET, "nonFiniteAttachOffset"},
        {Code::SOURCE_OUTSIDE_ROOTS, "sourceOutsideRoots"},
        {Code::UNREADABLE_TABLET_ATTACHMENT, "unreadableTabletAttachment"},
        {Code::MULTIFUNCTION_COCKPIT_EFB, "multifunctionCockpitEfb"},
        {Code::INVALID_CAMERA_COORDINATES, "invalidCameraCoordinates"},
        {Code::MISSING_CAMERA_EYEPOINT, "missingCameraEyepoint"},
        {Code::NON_FINITE_CAMERA_POSITION, "nonFiniteCameraPosition"},
        {Code::NO_READABLE_ATTACHED_OBJECTS, "noReadableAttachedObjects"},
        {Code::TABLET_NESTED_TOO_DEEP, "tabletNestedTooDeep"},
        {Code::CANNOT_DETERMINE_NESTED_PATH, "cannotDetermineNestedPath"},
        {Code::NO_MODULAR_PRESETS, "noModularPresets"},
        {Code::NO_SELECTABLE_MODULAR_PRESETS, "noSelectableModularPresets"},
        {Code::DEPENDENCY_REQUIRES_DEEP_SCAN, "dependencyRequiresDeepScan"},
        {Code::RIG_PATH_MUST_BE_RELATIVE, "rigPathMustBeRelative"},
        {Code::RIG_PATH_TRAVERSAL, "rigPathTraversal"},
        {Code::RIG_FRAGMENT_TERMINAL_LF, "rigFragmentTerminalLf"},
        {Code::UNKNOWN_AIRCRAFT_SELECTION, "unknownAircraftSelection"},
        {Code::CANNOT_PATCH_AIRCRAFT, "cannotPatchAircraft"},
        {Code::UNABLE_TO_ALLOCATE_STAGING, "unableToAllocateStaging"},
      }};

      for (auto const& [candidate, key] : KEYS) {
         if (candidate == code) {
            return key;
         }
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
      /** @brief Maps one error code to its stable wire key. */
      struct Entry {
         /** @brief Error code represented by this entry. */
         Code code_;
         /** @brief Stable wire key for the error code. */
         std::string_view key_;
      };

      constexpr std::array<Entry, 14> ENTRIES{{
        {.code_ = Code::VFS_MONITORING_STOPPED, .key_ = "vfsMonitoringStopped"},
        {.code_ = Code::PACKAGE_REMOVED, .key_ = "packageRemoved"},
        {.code_ = Code::DUPLICATE_CONTAINER, .key_ = "duplicateContainer"},
        {.code_ = Code::VFS_MASK_STOCK_UPDATES, .key_ = "vfsMaskStockUpdates"},
        {.code_ = Code::CANNOT_INSPECT_MANIFEST, .key_ = "cannotInspectManifest"},
        {.code_ = Code::CANNOT_VERIFY_OVERLAY, .key_ = "cannotVerifyOverlay"},
        {.code_ = Code::NON_OWNED_OVERLAY, .key_ = "nonOwnedOverlay"},
        {.code_ = Code::LEGACY_MANAGED_PACKAGE, .key_ = "legacyManagedPackage"},
        {.code_ = Code::INSTALLED_VERIFIED_LOCALLY, .key_ = "installedVerifiedLocally"},
        {.code_ = Code::CANNOT_READ_PILOT_CAMERA, .key_ = "cannotReadPilotCamera"},
        {.code_ = Code::POSITION_ESTIMATED, .key_ = "positionEstimated"},
        {.code_ = Code::CANNOT_RECOVER_STOCK_METADATA, .key_ = "cannotRecoverStockMetadata"},
        {.code_ = Code::PRESET_NO_FLTSIM0, .key_ = "presetNoFltsim0"},
        {.code_ = Code::PRESET_AIRCRAFT_CFG_UNREADABLE, .key_ = "presetAircraftCfgUnreadable"},
      }};

      auto const it = std::ranges::find(ENTRIES, code, &Entry::code_);
      return it == ENTRIES.end() ? std::string_view{"unknown"} : it->key_;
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

extern template void js::JsonImpl<tablet::FleetDiagnostic>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<tablet::VfsStatusJson>(); ///< @brief Explicit central JSON instantiation declaration.
