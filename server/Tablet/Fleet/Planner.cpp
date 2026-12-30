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

#include "Planner.h"
#include "FileSystem.h"
#include "Package.h"
#include <algorithm>
#include <array>
#include <climits>
#include <cmath>
#include <set>
#include <sstream>
#include <stdexcept>

namespace tablet {
namespace fs = std::filesystem;

namespace {
constexpr double                FEET_TO_METRES         = 0.3048;
constexpr double                DEFAULT_POSE_OFFSET_Y  = 0.35;
constexpr double                DEFAULT_POSE_OFFSET_Z  = 1.2;
constexpr double                EYE_OFFSET_Y           = 0.64;
constexpr double                EYE_OFFSET_Z           = 0.87;
constexpr std::array<double, 3> DEFAULT_EYE            = {0, 0.8, 0};
constexpr std::size_t           PACKAGE_ID_HASH_LENGTH = 20;

bool
NamedAsTablet(Section const& sec) noexcept(false) {
   auto reference{FileSystem::Lower(
     sec.Get("attachment") + " " + sec.Get("attachment_root") + " " + sec.Get("attachment_file")
   )};
   return reference.find("tablet") != std::string::npos
          || reference.find("efb") != std::string::npos;
}

bool
HasMfdMarkers(std::string const& text) noexcept {
   return text.find("vcockpit") != std::string::npos || text.find("[window0") != std::string::npos;
}

}  // namespace

void
Planner::CompensateRigDefaultPose(Section& sec) noexcept(false) {
   auto offset{sec.Get("attach_offset")};

   std::ranges::replace(offset, ',', ' ');

   std::istringstream input{offset};
   double             x{}, y{}, z{};
   if (!input.eof() && !(input >> x >> y >> z)) {
      throw FleetError(FleetError::Code::INVALID_ATTACH_OFFSET);
   }

   if (!std::isfinite(x) || !std::isfinite(y) || !std::isfinite(z)) {
      throw FleetError(FleetError::Code::NON_FINITE_ATTACH_OFFSET);
   }

   std::ostringstream corrected{};

   corrected << x << ", " << y - DEFAULT_POSE_OFFSET_Y << ", " << z - DEFAULT_POSE_OFFSET_Z;
   sec.Set("attach_offset", corrected.str());
}

void
Planner::ConfigureRigAttachment(
  Section&           sec,
  std::string const& rigRoot,
  std::string const& rigAlias,
  bool               compensateDefaultPose
) noexcept(false) {
   if (compensateDefaultPose) {
      Planner::CompensateRigDefaultPose(sec);
   }

   sec.Set("alias", FileSystem::QuoteIni(rigAlias));
   sec.Set("attachment", FileSystem::QuoteIni(rigRoot + "\\model\\model.xml"));
   sec.Remove("attachment_root");
   sec.Remove("attachment_file");
   if (sec.Get("attach_to_model").empty()) {
      sec.Set("attach_to_model", "\"interior\"");
   }

   if (sec.Get("attach_to_model_minsize").empty()) {
      sec.Set("attach_to_model_minsize", "0");
   }

   if (sec.Get("attach_scale").empty()) {
      sec.Set("attach_scale", "1");
   }

   sec.Set("always_execute_model_behavior", "1");
}

void
Planner::AddRigAttachment(
  Ini&               attachments,
  std::string const& rigRoot,
  std::string const& rigAlias,
  double             x,
  double             y,
  double             z
) noexcept(false) {
   if (std::ranges::none_of(IniAccess::Sections(attachments), [](auto const& sec) {
          return IniAccess::Name(sec) == "version";
       })) {
      auto& version{attachments.Get("version")};

      version.Set("major", "1");
      version.Set("minor", "0");
   }

   std::set<unsigned>         used{};
   constexpr std::string_view prefix{"sim_attachment."};

   for (auto const& sec : IniAccess::Sections(attachments)) {
      if (!IniAccess::Name(sec).starts_with(prefix)) {
         continue;
      }

      auto const tail{IniAccess::Name(sec).substr(prefix.size())};

      try {
         std::size_t parsed{};
         auto const  value{std::stoul(tail, &parsed)};
         if (parsed == tail.size() && value <= UINT_MAX) {
            used.insert(static_cast<unsigned>(value));
         }
      } catch (std::invalid_argument const&) {
         continue;
      } catch (std::out_of_range const&) {
         continue;
      }
   }

   unsigned next{0};

   while (used.contains(next) && next < UINT_MAX) {
      ++next;
   }

   auto& sec{attachments.Get("sim_attachment." + std::to_string(next))};

   Planner::ConfigureRigAttachment(sec, rigRoot, rigAlias);
   sec.Set("attach_to_model", "\"interior\"");
   sec.Set("attach_to_model_minsize", "0");

   std::ostringstream offset{};

   offset << x << ", " << y << ", " << z;
   sec.Set("attach_offset", offset.str());
   sec.Set("attach_pbh", "0, 0, 0");
}

std::string
Planner::Track(Plan& plan, fs::path const& file, std::vector<fs::path> const& roots) noexcept(
  false
) {
   auto        origin{file.lexically_normal()};
   std::string relative{};

   for (auto const& root : roots) {
      auto rel{origin.lexically_relative(root)};
      if (!rel.empty() && *rel.begin() != "..") {
         relative = rel.generic_string();
         break;
      }
   }

   if (relative.empty()) {
      throw FleetError(FleetError::Code::SOURCE_OUTSIDE_ROOTS);
   }

   auto bytes{FileSystem::ReadBytes(origin)};
   auto hash{FileSystem::Hash(bytes)};

   if (plan.previous_) {
      auto const& previous{*plan.previous_};
      auto        old{std::ranges::find_if(previous.stock_, [&](auto const& f) {
         return FileSystem::Lower(f.path_) == FileSystem::Lower(relative);
      })};
      bool        overlay{std::ranges::any_of(previous.files_, [&](auto const& f) {
         return FileSystem::Lower(f.path_) == FileSystem::Lower(relative) && f.hash_ == hash;
      })};
      if (overlay && old != previous.stock_.end()) {
         plan.stock_[FileSystem::Lower(relative)]         = *old;
         plan.stock_[FileSystem::Lower(relative)].origin_ = origin.string();
         return old->text_;
      }
   }

   auto text{FileSystem::Read(origin)};

   plan.stock_[FileSystem::Lower(relative)] = {
     .path_ = relative, .origin_ = origin.string(), .hash_ = hash, .text_ = text
   };
   return text;
}

fs::path
Planner::AttachmentRoot(Section const& sec, std::vector<fs::path> const& roots) noexcept(false) {
   if (!sec.Get("attachment").empty()) {
      // Single-file reference form: the model lives under <root>\model\model.xml.
      auto model{FileSystem::Resolve(roots, FileSystem::VirtualPath(sec.Get("attachment")))};
      return model.parent_path().parent_path();
   }

   if (!sec.Get("attachment_root").empty() && !sec.Get("attachment_file").empty()) {
      // Modular reference form: attachment_root names a directory while attachment_file is a
      // file inside it (model\model.xml or attachment.cfg). Resolve the directory itself rather
      // than deriving it from the file path, which would fail for attachment.cfg references.
      auto relative{FileSystem::VirtualPath(sec.Get("attachment_root"))};
      for (auto const& root : roots) {
         auto target{root / relative};

         FileSystem::SafePath(target);
         if (fs::is_directory(target)) {
            return target;
         }
      }

      throw FleetError(FleetError::Code::DEPENDENCY_NOT_READABLE, relative);
   }

   return {};
}

bool
Planner::OwnRig(Section const& sec) noexcept(false) {
   auto ref{FileSystem::Lower(sec.Get("attachment") + " " + sec.Get("attachment_root"))};

   std::ranges::replace(ref, '/', '\\');
   return FileSystem::Lower(sec.Get("alias")).starts_with("alexhome_efb_tablet")
          || ref.find(FileSystem::Lower(Package::RIG_ROOT)) != std::string::npos;
}

bool
Planner::IsTablet(Section const& sec, std::vector<fs::path> const& roots, Plan& plan) noexcept(
  false
) {
   if (Planner::OwnRig(sec)) {
      return false;
   }

   auto const named{NamedAsTablet(sec)};
   auto       model{Planner::AttachmentRoot(sec, roots)};
   if (model.empty()) {
      if (named) {
         throw FleetError(FleetError::Code::UNREADABLE_TABLET_ATTACHMENT);
      }

      return false;
   }

   auto const panel{model / "panel" / "panel.cfg"};
   if (!fs::is_regular_file(panel)) {
      return named;
   }

   auto const text{FileSystem::Lower(Planner::Track(plan, panel, roots))};
   auto const efb{text.find("[efb]") != std::string::npos};
   if ((named || efb) && HasMfdMarkers(text)) {
      throw FleetError(FleetError::Code::MULTIFUNCTION_COCKPIT_EFB);
   }

   return named || efb;
}

bool
Planner::ReplaceTabletsWithRig(
  Ini&                         cfg,
  std::vector<fs::path> const& roots,
  Plan&                        plan,
  bool&                        rigPlaced
) noexcept(false) {
   std::vector<std::string> remove{};
   bool                     changed{false};

   for (auto& sec : IniAccess::Sections(cfg)) {
      if (
        !IniAccess::Name(sec).starts_with("sim_attachment.") || !Planner::IsTablet(sec, roots, plan)
      ) {
         continue;
      }

      changed = true;
      if (!rigPlaced) {
         Planner::ConfigureRigAttachment(
           sec, Package::RigRoot(plan.info_.id_), Package::RigAlias(plan.info_.id_), true
         );
         rigPlaced = true;
      } else {
         remove.push_back(IniAccess::Name(sec));
      }
   }

   std::erase_if(IniAccess::Sections(cfg), [&](auto const& sec) {
      return std::ranges::find(remove, IniAccess::Name(sec)) != remove.end();
   });
   return changed;
}

namespace {

std::array<double, 3>
ParseCameraVector(std::string text) {
   std::ranges::replace(text, ',', ' ');
   std::istringstream    input{text};
   std::array<double, 3> position{};

   if (
     !(input >> position.at(0) >> position.at(1) >> position.at(2)) || !(input >> std::ws).eof()
     || !std::ranges::all_of(position, [](double value) {
           return std::isfinite(value);
        })
   ) {
      throw FleetError::WithName(FleetError::Code::INVALID_CAMERA_COORDINATES, text);
   }

   return position;
}

std::array<double, 3>
ResolvePilotEye(
  Plan&                        plan,
  Ini&                         cfg,
  fs::path const&              file,
  fs::path const&              common,
  std::vector<fs::path> const& roots
) {
   auto eye_text{cfg.Get("views").Get("eyepoint")};

   if (eye_text.empty() && file != common && fs::is_regular_file(common)) {
      Ini defaults{Planner::Track(plan, common, roots)};
      eye_text = defaults.Get("views").Get("eyepoint");
   }

   if (eye_text.empty()) {
      throw FleetError(FleetError::Code::MISSING_CAMERA_EYEPOINT);
   }

   return ParseCameraVector(eye_text);
}

std::optional<std::array<double, 3>>
FindPilotCamera(Ini& cfg, std::array<double, 3> const& eye) {
   for (auto const& sec : IniAccess::Sections(cfg)) {
      if (
        !IniAccess::Name(sec).starts_with("cameradefinition.")
        || FileSystem::Lower(sec.Get("title")) != "pilot"
      ) {
         continue;
      }

      auto text{sec.Get("initialxyz")};
      auto offset{text.empty() ? std::array<double, 3>{} : ParseCameraVector(text)};
      std::array<double, 3> position{
        eye.at(1) * FEET_TO_METRES + offset.at(0),
        eye.at(2) * FEET_TO_METRES + offset.at(1) - EYE_OFFSET_Y,
        eye.at(0) * FEET_TO_METRES + offset.at(2) - EYE_OFFSET_Z
      };

      if (!std::ranges::all_of(position, [](double value) {
             return std::isfinite(value);
          })) {
         throw FleetError(FleetError::Code::NON_FINITE_CAMERA_POSITION);
      }

      return position;
   }

   return std::nullopt;
}

}  // namespace

std::array<double, 3>
Planner::PilotOffset(
  Plan&                        plan,
  fs::path const&              preset,
  std::vector<fs::path> const& roots
) noexcept(false) {
   auto const common{plan.aircraft_ / "common" / "config" / "cameras.cfg"};
   std::optional<std::array<double, 3>> eye{};
   for (auto const& file : {preset / "config" / "cameras.cfg", common}) {
      if (!fs::is_regular_file(file)) {
         continue;
      }

      try {
         Ini cfg{Planner::Track(plan, file, roots)};

         if (!eye) {
            eye = ResolvePilotEye(plan, cfg, file, common, roots);
         }

         if (auto camera = FindPilotCamera(cfg, *eye); camera) {
            return *camera;
         }
      } catch (std::exception const& error) {
         plan.info_.warnings_.push_back(
           FleetMessage::Make(FleetMessage::Code::CANNOT_READ_PILOT_CAMERA, file, error.what())
         );
      }
   }

   plan.info_.warnings_.emplace_back(FleetMessage::Make(FleetMessage::Code::POSITION_ESTIMATED));
   return DEFAULT_EYE;
}

namespace {

bool
IsAttachmentSection(Section const& sec) {
   return IniAccess::Name(sec).starts_with("sim_attachment.") && !Planner::OwnRig(sec);
}

void
PatchDeeperNestedPresets(Plan& plan, Ini& child, std::vector<fs::path> const& roots) {
   for (auto const& part : IniAccess::Sections(child)) {
      if (!IsAttachmentSection(part)) {
         continue;
      }

      auto child_model{Planner::AttachmentRoot(part, roots)};
      if (child_model.empty()) {
         continue;
      }

      auto deeper{child_model / "config" / "attached_objects.cfg"};
      if (!fs::is_regular_file(deeper)) {
         continue;
      }

      Ini  grandchild{Planner::Track(plan, deeper, roots)};
      bool deeper_rig_placed{false};
      if (Planner::ReplaceTabletsWithRig(grandchild, roots, plan, deeper_rig_placed)) {
         throw FleetError(FleetError::Code::TABLET_NESTED_TOO_DEEP);
      }
   }
}

bool
HasTabletSection(Ini const& child, std::vector<fs::path> const& roots, Plan& plan) {
   return std::ranges::any_of(IniAccess::Sections(child), [&](auto const& part) {
      return IniAccess::Name(part).starts_with("sim_attachment.")
             && Planner::IsTablet(part, roots, plan);
   });
}

void
RecordNestedPatch(Plan& plan, Ini const& child, fs::path const& nested) {
   plan.info_.efb_ = "nested";

   auto stock{std::ranges::find_if(plan.stock_, [&](auto const& item) {
      return item.second.origin_ == nested.lexically_normal().string();
   })};
   if (stock == plan.stock_.end()) {
      throw FleetError(FleetError::Code::CANNOT_DETERMINE_NESTED_PATH);
   }

   plan.files_[stock->second.path_] = child.Text();
}

void
PatchNestedPresets(Plan& plan, Ini& cfg, std::vector<fs::path> const& roots, bool& rig_placed) {
   for (auto const& sec : IniAccess::Sections(cfg)) {
      if (!IsAttachmentSection(sec)) {
         continue;
      }

      auto model{Planner::AttachmentRoot(sec, roots)};
      if (model.empty()) {
         continue;
      }

      auto nested{model / "config" / "attached_objects.cfg"};
      if (!fs::is_regular_file(nested)) {
         continue;
      }

      Ini  child{Planner::Track(plan, nested, roots)};
      auto had_tablet{HasTabletSection(child, roots, plan)};
      auto child_changed{Planner::ReplaceTabletsWithRig(child, roots, plan, rig_placed)};

      PatchDeeperNestedPresets(plan, child, roots);

      if (child_changed && had_tablet) {
         RecordNestedPatch(plan, child, nested);
      }
   }
}

}  // namespace

void
Planner::PatchPreset(
  Plan&                        plan,
  fs::path const&              preset,
  std::vector<fs::path> const& roots
) noexcept(false) {
   auto attached{preset / "config" / "attached_objects.cfg"};
   if (!fs::is_regular_file(attached)) {
      attached = plan.aircraft_ / "common" / "config" / "attached_objects.cfg";
   }

   if (!fs::is_regular_file(attached)) {
      throw FleetError(FleetError::Code::NO_READABLE_ATTACHED_OBJECTS);
   }

   Ini  cfg{Planner::Track(plan, attached, roots)};
   bool rig_placed{false};
   if (
     Planner::ReplaceTabletsWithRig(cfg, roots, plan, rig_placed) && plan.info_.efb_ != "nested"
   ) {
      plan.info_.efb_ = "direct";
   }

   PatchNestedPresets(plan, cfg, roots, rig_placed);

   if (!rig_placed) {
      std::erase_if(IniAccess::Sections(cfg), [](auto const& sec) {
         return IniAccess::Name(sec).starts_with("sim_attachment.") && Planner::OwnRig(sec);
      });

      auto offset{Planner::PilotOffset(plan, preset, roots)};

      Planner::AddRigAttachment(
        cfg,
        Package::RigRoot(plan.info_.id_),
        Package::RigAlias(plan.info_.id_),
        offset.at(0),
        offset.at(1),
        offset.at(2)
      );
   }

   auto preset_relative{preset.lexically_relative(plan.root_)};

   plan.files_[(preset_relative / "config" / "attached_objects.cfg").generic_string()] = cfg.Text();
}

namespace {

void
LoadPresetMetadata(
  Plan&                        plan,
  fs::path const&              preset,
  std::vector<fs::path> const& roots,
  bool&                        selectable
) {
   try {
      Ini cfg{Planner::Track(plan, preset / "config" / "aircraft.cfg", roots)};
      if (std::ranges::none_of(IniAccess::Sections(cfg), [](auto const& sec) {
             return IniAccess::Name(sec) == "fltsim.0";
          })) {
         plan.info_.warnings_.push_back(
           FleetMessage::MakeWithName(
             FleetMessage::Code::PRESET_NO_FLTSIM0, preset.filename().string()
           )
         );
      }

      auto& fltsim{cfg.Get("fltsim.0")};
      selectable = fltsim.Get("isuserselectable") != "0";

      auto manufacturer{fltsim.Get("ui_manufacturer")};
      auto type{fltsim.Get("ui_type")};
      auto general{cfg.Get("general")};

      if (manufacturer.empty()) {
         manufacturer = general.Get("ui_manufacturer");
      }

      if (type.empty()) {
         type = general.Get("ui_type");
      }

      auto display{FileSystem::Trim(manufacturer + " " + type)};
      if (display.empty()) {
         display = fltsim.Get("ui_title");
      }

      if (display.empty()) {
         display = general.Get("ui_title");
      }

      if (
        !display.empty() && display.find('@') == std::string::npos
        && display.find("TT:") == std::string::npos
      ) {
         plan.info_.name_ = display;
      }
   } catch (std::exception const& error) {
      plan.info_.warnings_.push_back(
        FleetMessage::MakeWithName(
          FleetMessage::Code::PRESET_AIRCRAFT_CFG_UNREADABLE,
          preset.filename().string(),
          error.what()
        )
      );
   }
}

bool
IsSkippedVendor(std::filesystem::directory_entry const& vendor) {
   auto name{FileSystem::Lower(vendor.path().filename().string())};
   return !vendor.is_directory() || name == "alexhome_efb" || name == "vfrnav"
          || name == "alexhome";
}

void
ScanVendorPresets(Plan& plan, fs::path const& vendor, std::vector<fs::path> const& roots) {
   FileSystem::SafePath(vendor);
   for (auto const& preset : fs::directory_iterator{vendor}) {
      if (!preset.is_directory()) {
         continue;
      }

      FileSystem::SafePath(preset.path());
      bool selectable{true};
      LoadPresetMetadata(plan, preset.path(), roots, selectable);
      if (!selectable) {
         continue;
      }

      ++plan.info_.preset_count_;
      plan.info_.preset_names_.push_back(preset.path().filename().string());
      Planner::PatchPreset(plan, preset.path(), roots);
   }
}

void
ScanPresets(Plan& plan, fs::path const& aircraft, std::vector<fs::path> const& roots) {
   FileSystem::SafePath(aircraft);
   if (!fs::is_directory(aircraft / "presets")) {
      throw FleetError(FleetError::Code::NO_MODULAR_PRESETS);
   }

   for (auto const& vendor : fs::directory_iterator{aircraft / "presets"}) {
      if (!IsSkippedVendor(vendor)) {
         ScanVendorPresets(plan, vendor.path(), roots);
      }
   }

   if (!plan.info_.preset_count_) {
      throw FleetError(FleetError::Code::NO_SELECTABLE_MODULAR_PRESETS);
   }
}

void
FinalizePlan(Plan& plan) {
   std::ranges::sort(plan.info_.preset_names_);
   auto presets{std::ranges::unique(plan.info_.preset_names_)};

   plan.info_.preset_names_.erase(presets.begin(), presets.end());
   std::ranges::sort(plan.info_.warnings_);

   auto unique{std::ranges::unique(plan.info_.warnings_)};
   plan.info_.warnings_.erase(unique.begin(), unique.end());
}

}  // namespace

void
RecoverPreviousPlan(Plan& plan, std::string const& mode, fs::path const& output) {
   if (mode != "deep") {
      return;
   }

   auto const package{output / ("alexhome-efb-" + plan.info_.id_)};
   if (!fs::exists(package)) {
      return;
   }

   try {
      auto owner{Package::ReadOwner(package)};
      Package::VerifyOwned(package, owner);

      if (
        owner.schema_ == 3
        && FileSystem::Lower(owner.container_) == FileSystem::Lower(plan.info_.container_)
      ) {
         plan.previous_ = std::move(owner);
      }
   } catch (std::exception const& error) {
      plan.info_.warnings_.push_back(
        FleetMessage::Make(FleetMessage::Code::CANNOT_RECOVER_STOCK_METADATA, package, error.what())
      );
   }
}

void
RecordUnsupportedReason(Plan& plan, std::string const& mode, FleetError const& error) {
   plan.info_.status_ = "unsupported";

   if (mode == "standard" && error.GetCode() == FleetError::Code::DEPENDENCY_NOT_READABLE) {
      plan.info_.reason_ =
        FleetError(FleetError::Code::DEPENDENCY_REQUIRES_DEEP_SCAN, error.GetPath()).what();
   } else {
      plan.info_.reason_ = error.what();
   }
}

Plan
Planner::Inspect(
  fs::path const&              root,
  fs::path const&              aircraft,
  std::vector<fs::path> const& roots,
  std::string const&           mode,
  fs::path const&              output
) noexcept(false) {
   Plan plan{};
   plan.root_            = root;
   plan.aircraft_        = aircraft;
   plan.info_.container_ = aircraft.lexically_relative(root).generic_string();
   plan.info_.id_     = FileSystem::Hash("efb-patch-v1|" + FileSystem::Lower(plan.info_.container_))
                          .substr(0, PACKAGE_ID_HASH_LENGTH);
   plan.info_.name_   = FileSystem::Pretty(aircraft.filename().string());
   plan.info_.status_ = "available";
   plan.info_.efb_    = "none";

   RecoverPreviousPlan(plan, mode, output);

   try {
      ScanPresets(plan, aircraft, roots);
   } catch (FleetError const& error) {
      RecordUnsupportedReason(plan, mode, error);
   } catch (std::exception const& error) {
      plan.info_.status_ = "unsupported";
      plan.info_.reason_ = error.what();
   }

   FinalizePlan(plan);
   return plan;
}

namespace {

/** @brief Report whether the plan files no longer match the installed file hashes.
 *
 * @param plan Current aircraft plan.
 * @param owner Installed ownership metadata.
 * @return Whether any planned file is missing or has a different hash.
 * @throws FleetError If a planned file cannot be hashed.
 * @throws std::bad_alloc If temporary strings cannot be allocated. */
bool
PlanFilesChanged(Plan const& plan, Ownership const& owner) noexcept(false) {
   for (auto const& [path, bytes] : plan.files_) {
      auto lowered{FileSystem::Lower(path)};
      auto file{std::ranges::find_if(owner.files_, [&](auto const& installed) {
         return FileSystem::Lower(installed.path_) == lowered;
      })};
      if (file == owner.files_.end() || file->hash_ != FileSystem::Hash(bytes)) {
         return true;
      }
   }
   return false;
}

/** @brief Report whether a file is a stale SimObjects action or keyboard input.
 *
 * @param file Installed file metadata.
 * @return Whether the file is a generated action or keyboard input.
 * @throws std::bad_alloc If the normalized path cannot be allocated. */
bool
IsGeneratedInput(FileHash const& file) noexcept(false) {
   auto path{FileSystem::Lower(file.path_)};
   std::ranges::replace(path, '\\', '/');
   return path.starts_with("simobjects/")
          && (path.ends_with("/input/action.actiondb") || path.ends_with("/inputs/keyboard.xml"));
}

/** @brief Report whether the owned file list contains a stale generated input.
 *
 * @param owner Installed ownership metadata.
 * @return Whether any owned file is a generated action or keyboard input.
 * @throws std::bad_alloc If a path cannot be normalized. */
bool
HasGeneratedInput(Ownership const& owner) noexcept(false) {
   return std::ranges::any_of(owner.files_, [](auto const& file) {
      return IsGeneratedInput(file);
   });
}

/** @brief Report whether an owned overlay masks the given source path and hash.
 *
 * @param owner Installed ownership metadata.
 * @param lowered_path Lowercased source path.
 * @param hash Source file hash.
 * @return Whether an owned file matches both path and hash.
 * @throws std::bad_alloc If a path cannot be normalized. */
bool
HasMatchingOverlay(
  Ownership const&   owner,
  std::string const& lowered_path,
  std::string const& hash
) noexcept(false) {
   return std::ranges::any_of(owner.files_, [&](auto const& output) {
      return FileSystem::Lower(output.path_) == lowered_path && output.hash_ == hash;
   });
}

/** @brief Report whether recorded stock sources differ from the planned sources.
 *
 * @param plan Current aircraft plan.
 * @param owner Installed ownership metadata.
 * @param deep Whether the source is a VFS projection exposing mounted overlays.
 * @return Whether any recorded stock source is missing or changed.
 * @throws std::bad_alloc If temporary strings cannot be allocated. */
bool
StockSourcesChanged(Plan const& plan, Ownership const& owner, bool deep) noexcept(false) {
   if (owner.stock_.size() != plan.stock_.size()) {
      return true;
   }

   for (auto const& old : owner.stock_) {
      auto lowered{FileSystem::Lower(old.path_)};
      auto found{plan.stock_.find(lowered)};
      if (found == plan.stock_.end()) {
         return true;
      }
      if (found->second.hash_ == old.hash_) {
         continue;
      }

      // Projection exposes the mounted overlay, not the underlying stock file. Do not flag our own
      // bytes as an update.
      if (deep && HasMatchingOverlay(owner, lowered, found->second.hash_)) {
         continue;
      }
      return true;
   }
   return false;
}

}  // namespace

bool
Planner::StockChanged(Plan const& plan, Ownership const& owner, bool deep) noexcept(false) {
   if (Package::GeneratorChanged(owner)) {
      return true;
   }

   if (PlanFilesChanged(plan, owner) || HasGeneratedInput(owner)) {
      return true;
   }

   return StockSourcesChanged(plan, owner, deep);
}
}  // namespace tablet
