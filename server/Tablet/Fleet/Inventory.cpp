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

#include "Inventory.h"
#include "Fleet.h"
#include "Fleet/State.h"
#include "FileSystem.h"
#include "FleetError.h"
#include "Package.h"
#include "Planner.h"
#include <json/json.h>
#include <algorithm>
#include <exception>
#include <filesystem>
#include <utility>

namespace tablet {
namespace fs = std::filesystem;

void
Inventory::MarkInstalled(Plan& plan, fs::path const& output, bool deep) noexcept(false) {
   auto target{output / Package::PackageName(plan)};
   if (!fs::exists(target)) {
      return;
   }

   try {
      auto owner{Package::ReadOwner(target)};

      Package::VerifyOwned(target, owner);
      if (
        owner.schema_ != 3
        || FileSystem::Lower(owner.container_) != FileSystem::Lower(plan.info_.container_)
      ) {
         throw FleetError(FleetError::Code::MANAGED_PACKAGE_WRONG_AIRCRAFT);
      }

      if (plan.info_.status_ != "unsupported") {
         plan.info_.status_ = Planner::StockChanged(plan, owner, deep) ? "outdated" : "patched";
      }

      if (plan.info_.efb_ == "none") {
         plan.info_.efb_ = owner.efb_;
      }

      if (deep) {
         plan.info_.warnings_.emplace_back(
           FleetMessage::Make(FleetMessage::Code::VFS_MASK_STOCK_UPDATES)
         );
      }
   } catch (std::exception const& error) {
      plan.info_.status_ = "foreign";
      plan.info_.reason_ = error.what();
   }
}

namespace {

bool
HasOverlappingFiles(Plan const& plan, fs::path const& package) {
   for (auto const& [relative, bytes] : plan.files_) {
      if (fs::is_regular_file(package / fs::path{relative})) {
         return true;
      }
   }

   for (auto const& [key, source] : plan.stock_) {
      if (fs::is_regular_file(package / fs::path{source.path_})) {
         return true;
      }
   }

   return false;
}

bool
SkipProjectionSource(Plan& plan, Paths const& paths, fs::path const& package) {
   if (plan.root_ != paths.projection_) {
      return false;
   }

   auto container{package / FileSystem::VirtualPath(plan.info_.container_)};
   if (!fs::is_directory(container / "common")) {
      return false;
   }

   try {
      return FileSystem::Read(package / "manifest.json").find("CUSTOM_SIMOBJECTS_PATCH")
             == std::string::npos;
   } catch (std::exception const& error) {
      plan.info_.warnings_.push_back(
        FleetMessage::Make(FleetMessage::Code::CANNOT_INSPECT_MANIFEST, package, error.what())
      );

      return true;
   }
}

bool
IsOwnedOverlay(Plan& plan, fs::path const& package) {
   try {
      auto owner{Package::ReadOwner(package)};
      Package::VerifyOwned(package, owner);

      return owner.schema_ == 3
             && FileSystem::Lower(owner.container_) == FileSystem::Lower(plan.info_.container_);
   } catch (std::exception const& error) {
      plan.info_.warnings_.push_back(
        FleetMessage::Make(FleetMessage::Code::CANNOT_VERIFY_OVERLAY, package, error.what())
      );

      return false;
   }
}

bool
SkipForeignPackage(Plan const& plan, Paths const& paths, fs::path const& package) {
   if (
     !fs::is_directory(package) || package == plan.root_
     || package.filename() == Package::MAIN_PACKAGE
   ) {
      return true;
   }

   if (
     package.filename() == Package::PackageName(plan)
     && (paths.output_.empty() || paths.output_ == paths.community_)
   ) {
      return true;
   }

   auto container{package / FileSystem::VirtualPath(plan.info_.container_)};
   return !fs::is_directory(container);
}

}  // namespace

void
Inventory::MarkForeign(Plan& plan, Paths const& paths) noexcept(false) {
   if (plan.info_.status_ == "foreign") {
      return;
   }

   for (auto const& entry : fs::directory_iterator{paths.community_}) {
      auto const package = entry.path();
      if (SkipForeignPackage(plan, paths, package) || SkipProjectionSource(plan, paths, package)) {
         continue;
      }

      if (!HasOverlappingFiles(plan, package) || IsOwnedOverlay(plan, package)) {
         continue;
      }

      plan.info_.status_ = "foreign";
      plan.info_.reason_ =
        FleetMessage::Make(FleetMessage::Code::NON_OWNED_OVERLAY, package.filename());
      return;
   }
}

void
Inventory::FillCounts(Report& report) noexcept {
   report.available_ = report.patched_ = report.outdated_ = report.unsupported_ = report.foreign_ =
     0;
   for (auto const& aircraft : report.aircraft_) {
      if (aircraft.status_ == "available") {
         ++report.available_;
      } else if (aircraft.status_ == "patched") {
         ++report.patched_;
      } else if (aircraft.status_ == "outdated") {
         ++report.outdated_;
      } else if (aircraft.status_ == "foreign") {
         ++report.foreign_;
      } else {
         ++report.unsupported_;
      }
   }
}

namespace {

Aircraft
BuildInstalledAircraft(std::string const& name, Ownership const& owner, fs::path const& package) {
   Aircraft aircraft{
     .id_   = name.substr(std::string_view{"alexhome-efb-"}.size()),
     .name_ = FileSystem::Pretty(FileSystem::VirtualPath(owner.container_).filename().string()),
     .container_    = owner.container_,
     .status_       = "patched",
     .efb_          = owner.efb_,
     .reason_       = {},
     .preset_count_ = 0,
     .warnings_     = {FleetMessage::Make(FleetMessage::Code::INSTALLED_VERIFIED_LOCALLY)}
   };

   auto manifest{js::Parse<PackageManifestJson>(FileSystem::Read(package / "manifest.json"))};
   auto title{std::move(manifest.title_)};
   constexpr std::string_view TITLE_PREFIX{"Alexhome EFB patch - "};
   if (title.starts_with(TITLE_PREFIX)) {
      aircraft.name_ = title.substr(TITLE_PREFIX.size());
   }

   auto prefix{FileSystem::Lower(owner.container_) + "/presets/"};
   for (auto const& file : owner.files_) {
      auto path{FileSystem::Lower(FileSystem::VirtualPath(file.path_).generic_string())};
      if (path.starts_with(prefix) && path.ends_with("/config/attached_objects.cfg")) {
         ++aircraft.preset_count_;
         auto preset{FileSystem::VirtualPath(file.path_).parent_path().parent_path().filename()};
         aircraft.preset_names_.push_back(preset.string());
      }
   }

   std::ranges::sort(aircraft.preset_names_);
   auto presets{std::ranges::unique(aircraft.preset_names_)};
   aircraft.preset_names_.erase(presets.begin(), presets.end());

   return aircraft;
}

}  // namespace

void
Inventory::ReadInstalled(Report& report, fs::path const& output) noexcept(false) {
   if (!fs::is_directory(output)) {
      return;
   }

   for (auto const& package : fs::directory_iterator{output}) {
      auto name{package.path().filename().string()};
      if (!package.is_directory() || !name.starts_with("alexhome-efb-")) {
         continue;
      }

      try {
         auto owner{Package::ReadOwner(package.path())};

         Package::VerifyOwned(package.path(), owner);
         if (owner.schema_ != 3) {
            report.entries_.push_back(
              {.source_  = name,
               .state_   = "legacy",
               .message_ = FleetMessage::Make(FleetMessage::Code::LEGACY_MANAGED_PACKAGE)}
            );
            continue;
         }

         report.aircraft_.push_back(BuildInstalledAircraft(name, owner, package.path()));
      } catch (std::exception const& error) {
         report.entries_.push_back(
           {.source_ = name, .state_ = "foreign", .message_ = error.what()}
         );
      }
   }

   Inventory::FillCounts(report);
}
}  // namespace tablet
