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

#include "State.h"
#include "Ini.h"
#include <array>
#include <filesystem>
#include <string>
#include <vector>

namespace tablet {
/** @brief Build guarded patch plans from aircraft presets and resolved dependencies. */
class Planner {
public:
   /** @brief Inspect modular presets and collect a guarded aircraft patch plan.
    *
    * @param root Source container root.
    * @param aircraft Aircraft directory to inspect.
    * @param roots Dependency search roots.
    * @param mode Discovery mode.
    * @param output Managed package output directory.
    *
    * @return Aircraft patch plan and diagnostics.
    * @throws FleetError If the container or preset metadata cannot be read.
    * @throws std::filesystem::filesystem_error If filesystem inspection fails.
    * @throws std::bad_alloc If the plan cannot be allocated. */
   static Plan Inspect(
     std::filesystem::path const&              root,
     std::filesystem::path const&              aircraft,
     std::vector<std::filesystem::path> const& roots,
     std::string const&                        mode,
     std::filesystem::path const&              output
   ) noexcept(false);

   /** @brief Compare source and generator metadata without mistaking mounted overlays.
    *
    * @param plan Current aircraft plan.
    * @param owner Installed ownership metadata.
    * @param deep Whether the source is a VFS projection that may expose mounted overlays.
    *
    * @return Whether the stock source or generator changed.
    * @throws FleetError If a generator resource or source hash cannot be read.
    * @throws std::bad_alloc If temporary metadata cannot be allocated. */
   static bool StockChanged(Plan const& plan, Ownership const& owner, bool deep) noexcept(false);

   /** @brief Record source hashes while recovering stock text beneath owned overlays.
    *
    * @param plan Plan receiving source hashes.
    * @param file Source file to read.
    * @param roots Dependency search roots.
    *
    * @return Recovered source text.
    * @throws FleetError If the source lies outside roots or cannot be read.
    * @throws std::bad_alloc If stored source data cannot be allocated. */
   static std::string Track(
     Plan&                                     plan,
     std::filesystem::path const&              file,
     std::vector<std::filesystem::path> const& roots
   ) noexcept(false);

   /** @brief Resolve the directory that owns an attachment's model and configuration.
    *
    * Supports both the single-file `attachment` reference and the modular
    * `attachment_root`/`attachment_file` reference where the file may be `model\model.xml`
    * or `attachment.cfg`.
    *
    * @param sec Attachment section containing the reference.
    * @param roots Dependency search roots.
    *
    * @return Resolved attachment root directory.
    * @throws FleetError If the referenced attachment is unsafe or unreadable.
    * @throws std::filesystem::filesystem_error If path inspection fails. */
   static std::filesystem::path AttachmentRoot(
     Section const&                            sec,
     std::vector<std::filesystem::path> const& roots
   ) noexcept(false);

   /** @brief Recognize an attachment belonging to this generator.
    *
    * @param sec Attachment section to inspect.
    *
    * @return Whether the attachment belongs to the generator.
    * @throws std::bad_alloc If comparison strings cannot be allocated. */
   static bool OwnRig(Section const& sec) noexcept(false);

   /** @brief Detect tablet attachments and reject unsafe multifunction replacements.
    *
    * @param sec Attachment section to inspect.
    * @param roots Dependency search roots.
    * @param plan Plan receiving diagnostics.
    *
    * @return Whether the attachment is a supported tablet.
    * @throws FleetError If the attachment cannot be resolved or misuses a multi-function EFB.
    * @throws std::filesystem::filesystem_error If path inspection fails. */
   static bool IsTablet(
     Section const&                            sec,
     std::vector<std::filesystem::path> const& roots,
     Plan&                                     plan
   ) noexcept(false);

   /** @brief Replace tablet attachments with a single managed rig.
    *
    * @param cfg Attachment configuration to update.
    * @param roots Dependency search roots.
    * @param plan Plan receiving diagnostics.
    * @param rigPlaced Tracks whether a managed rig has already been placed.
    *
    * @return Whether the configuration changed.
    * @throws FleetError If an attachment cannot be inspected or replaced.
    * @throws std::filesystem::filesystem_error If path inspection fails. */
   static bool ReplaceTabletsWithRig(
     Ini&                                      cfg,
     std::vector<std::filesystem::path> const& roots,
     Plan&                                     plan,
     bool&                                     rigPlaced
   ) noexcept(false);

   /** @brief Estimate a tablet pose from the pilot camera with a warned fallback.
    *
    * @param plan Plan receiving source metadata and warnings.
    * @param preset Preset to inspect.
    * @param roots Dependency search roots.
    *
    * @return Estimated three-dimensional offset.
    * @throws std::bad_alloc If warnings or temporary paths cannot be allocated. */
   static std::array<double, 3> PilotOffset(
     Plan&                                     plan,
     std::filesystem::path const&              preset,
     std::vector<std::filesystem::path> const& roots
   ) noexcept(false);

   /** @brief Plan a preset overlay including supported nested attachments.
    *
    * @param plan Plan receiving overlay changes and diagnostics.
    * @param preset Preset to patch.
    * @param roots Dependency search roots.
    * @throws FleetError If the preset configuration or attachment is invalid.
    * @throws std::filesystem::filesystem_error If path inspection fails. */
   static void PatchPreset(
     Plan&                                     plan,
     std::filesystem::path const&              preset,
     std::vector<std::filesystem::path> const& roots
   ) noexcept(false);

private:
   /** @brief Preserve an existing tablet mount when replacing its rig.
    *
    * @param sec Attachment section to adjust.
    * @throws FleetError If attach_offset is invalid or non-finite.
    * @throws std::bad_alloc If formatting the updated offset fails. */
   static void CompensateRigDefaultPose(Section& sec) noexcept(false);

   /** @brief Configure a section to reference the compiled tablet rig.
    *
    * @param sec Attachment section to configure.
    * @param rigRoot Path to the generated rig resources.
    * @param rigAlias Alias for the generated rig.
    * @param compensateDefaultPose Whether to preserve the existing mount's default pose.
    * @throws FleetError If the existing mount pose is invalid. */
   static void ConfigureRigAttachment(
     Section&           sec,
     std::string const& rigRoot,
     std::string const& rigAlias,
     bool               compensateDefaultPose = false
   ) noexcept(false);

   /** @brief Add the first unused attachment index with the requested pose.
    *
    * @param attachments Attachment configuration to update.
    * @param rigRoot Path to the generated rig resources.
    * @param rigAlias Alias for the generated rig.
    * @param x X offset.
    * @param y Y offset.
    * @param z Z offset.
    * @throws FleetError If the generated attachment configuration is invalid.
    * @throws std::invalid_argument If an existing attachment suffix cannot be parsed.
    * @throws std::bad_alloc If section metadata cannot be allocated. */
   static void AddRigAttachment(
     Ini&               attachments,
     std::string const& rigRoot,
     std::string const& rigAlias,
     double             x,
     double             y,
     double             z
   ) noexcept(false);
};
}  // namespace tablet
