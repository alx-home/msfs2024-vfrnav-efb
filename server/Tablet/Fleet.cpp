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

#include "Fleet.h"
#include "Fleet/State.h"
#include <json/json.h>
#include <json/exceptions.h>
#include <promise/Mutex.h>
#include <promise/core.h>
#include <promise/details/helpers.inl>
#include "FleetError.h"
#include "VfsWatcher.h"
#include "Fleet/FileSystem.h"
#include "Fleet/Package.h"
#include "Fleet/Planner.h"
#include "Fleet/Inventory.h"
#include "Fleet/Transaction.h"
#include <Utils/FindMSFS.h>
#include <algorithm>
#include <cstddef>
#include <exception>
#include <filesystem>
#include <map>
#include <regex>
#include <set>
#include <string>
#include <utility>
#include <vector>

namespace tablet {
namespace fs = std::filesystem;

promise::Mutex&
Fleet::ManagementMutex() noexcept {
   static promise::Mutex s__management_mutex{};
   return s__management_mutex;
}

Paths
Fleet::FindPaths() noexcept(false) {
   auto simulator{::FindMSFS()};
   if (simulator.empty()) {
      throw FleetError(FleetError::Code::MSFS_NOT_FOUND);
   }

   fs::path root{simulator};

   for (auto const& config : {root / "UserCfg.opt", root / "LocalCache" / "UserCfg.opt"}) {
      if (!fs::is_regular_file(config)) {
         continue;
      }

      auto        ini{FileSystem::Read(config)};
      std::smatch match{};
      if (std::regex_search(ini, match, std::regex{"InstalledPackagesPath\\s+\"([^\"]+)\""})) {
         auto utf8{match.str(1)};

         if (utf8.empty()) {
            continue;
         }

         auto encoded{std::u8string{utf8.begin(), utf8.end()}};

         return {
           .community_  = fs::path{encoded} / "Community",
           .projection_ = config.parent_path() / "VFSProjection",
           .output_     = {},
           .containers_ = {}
         };
      }
   }

   throw FleetError(FleetError::Code::COMMUNITY_FROM_CFG_NOT_FOUND);
}

Promise<Report>
Fleet::Manage(
  Dispatch                        dispatch,
  Paths const&                    paths,
  std::string const&              mode,
  std::string const&              action,
  std::vector<std::string> const& selection
) noexcept(false) {
   return MakePromise(ManageTask, std::move(dispatch), paths, mode, action, selection);
}

namespace {

bool
IsManagedPackage(fs::path const& path) noexcept(false) {
   return fs::is_directory(path)
          && FileSystem::Lower(path.filename().string()).starts_with("alexhome-efb-");
}

std::vector<fs::path>
CollectRemovePackages(fs::path const& output) {
   std::vector<fs::path> packages{};
   for (auto const& package : fs::directory_iterator{output}) {
      if (IsManagedPackage(package.path())) {
         packages.push_back(package.path());
      }
   }

   return packages;
}

std::vector<fs::path>
CollectSourceRoots(fs::path const& community) {
   std::vector<fs::path> roots{};
   for (auto const& package : fs::directory_iterator{community}) {
      if (package.is_directory() && !IsManagedPackage(package.path())) {
         roots.push_back(package.path());
      }
   }

   return roots;
}

struct Source {
   fs::path root_{};
   fs::path aircraft_{};
};

bool
MatchesContainerFilter(Fleet::Paths const& paths, std::string const& container) {
   return paths.containers_.empty()
          || std::ranges::any_of(paths.containers_, [&](auto const& candidate) {
                return FileSystem::Lower(candidate) == container;
             });
}

std::vector<Source>
CollectSources(std::vector<fs::path> const& scan_roots, Fleet::Paths const& paths) {
   std::vector<Source> sources{};
   for (auto const& root : scan_roots) {
      auto airplanes{root / "SimObjects" / "Airplanes"};
      if (!fs::is_directory(airplanes)) {
         continue;
      }

      for (auto const& aircraft : fs::directory_iterator{airplanes}) {
         if (!aircraft.is_directory()) {
            continue;
         }

         auto container{FileSystem::Lower(aircraft.path().filename().string())};
         if (container == "efbtabletcarrier" || !MatchesContainerFilter(paths, container)) {
            continue;
         }

         sources.push_back({.root_ = root, .aircraft_ = aircraft.path()});
      }
   }

   return sources;
}

void
MergePlans(std::vector<Plan>& results, std::map<std::string, Plan>& plans) {
   for (auto& plan : results) {
      auto id{plan.info_.id_};

      if (plans.contains(id)) {
         plans.at(id).info_.status_ = "foreign";
         plans.at(id).info_.reason_ = FleetMessage::Make(FleetMessage::Code::DUPLICATE_CONTAINER);
      } else {
         plans.emplace(id, std::move(plan));
      }
   }
}

std::set<std::string>
AddInstalledPlans(
  fs::path const&              output,
  std::map<std::string, Plan>& plans,
  std::vector<Entry>&          entries
) {
   Report installed{};
   Inventory::ReadInstalled(installed, output);
   entries.insert(entries.end(), installed.entries_.begin(), installed.entries_.end());

   std::set<std::string> installed_only{};
   for (auto& aircraft : installed.aircraft_) {
      if (!plans.contains(aircraft.id_)) {
         auto id{aircraft.id_};
         Plan plan{};
         plan.info_ = std::move(aircraft);
         plans.emplace(id, std::move(plan));
         installed_only.insert(id);
      }
   }

   return installed_only;
}

/** @brief Validate the requested fleet mode and action.
 *
 * @param mode Discovery mode.
 * @param action Fleet operation to perform.
 * @throws FleetError If the mode or action is not supported. */
void
ValidateOperation(std::string const& mode, std::string const& action) noexcept(false) {
   bool const valid_mode{mode == "standard" || mode == "deep"};
   bool const valid_action{
     action == "scan" || action == "apply" || action == "remove" || action == "installed"
   };
   if (!valid_mode || !valid_action) {
      throw FleetError(FleetError::Code::INVALID_OPERATION);
   }
}

/** @brief Remove every managed package from the output directory.
 *
 * @param dispatch Worker hop used to process packages in parallel.
 * @param output Managed package output directory.
 * @param report Report receiving removal entries and counters.
 * @throws std::filesystem::filesystem_error If directory enumeration or removal fails.
 * @throws std::bad_alloc If task or report storage cannot be allocated.
 * @throws std::exception Any dispatch or task aggregation failure. */
Promise<void>
RemovePackages(Fleet::Dispatch const& dispatch, fs::path const& output, Report& report) noexcept(
  false
) {
   if (!fs::is_directory(output)) {
      co_return;
   }

   auto                       packages{CollectRemovePackages(output)};
   std::vector<Entry>         entries(packages.size());
   std::vector<char>          removed(packages.size(), 0);
   std::vector<Promise<void>> tasks{};
   tasks.reserve(packages.size());

   for (std::size_t index = 0; index < packages.size(); ++index) {
      tasks.emplace_back([&, index]() -> Promise<void> {
         co_await dispatch();
         auto const& package{packages.at(index)};
         try {
            auto owner{Package::ReadOwner(package)};
            Package::VerifyOwned(package, owner);
            FileSystem::MakeWritableTree(package);
            fs::remove_all(package);
            removed.at(index) = 1;
            entries.at(index) = {
              .source_  = package.filename().string(),
              .state_   = "removed",
              .message_ = FleetMessage::Make(FleetMessage::Code::PACKAGE_REMOVED)
            };
         } catch (std::exception const& error) {
            entries.at(index) = {
              .source_ = package.filename().string(), .state_ = "foreign", .message_ = error.what()
            };
         }
      });
   }

   co_await promise::All(std::move(tasks));
   for (std::size_t index = 0; index < packages.size(); ++index) {
      if (removed.at(index)) {
         ++report.removed_;
         report.restart_required_ = true;
      }
      report.entries_.push_back(std::move(entries.at(index)));
   }
}

/** @brief Populate dependency and scan roots for a discovery mode.
 *
 * @param mode Discovery mode.
 * @param paths Fleet source locations.
 * @param roots Receives dependency search roots.
 * @param scan_roots Receives directories scanned for aircraft.
 * @throws FleetError If the deep-scan VFS projection is unavailable.
 * @throws std::filesystem::filesystem_error If community or projection inspection fails.
 * @throws std::bad_alloc If root lists cannot be allocated. */
void
PrepareScanRoots(
  std::string const&     mode,
  Fleet::Paths const&    paths,
  std::vector<fs::path>& roots,
  std::vector<fs::path>& scan_roots
) noexcept(false) {
   roots      = CollectSourceRoots(paths.community_);
   scan_roots = roots;
   if (mode != "deep") {
      return;
   }

   FileSystem::SafePath(paths.projection_);
   auto status{VfsStatus::Read(paths.projection_)};
   if (!status.available_) {
      throw FleetError(status);
   }
   scan_roots = {paths.projection_};
   roots.insert(roots.begin(), paths.projection_);
}

/** @brief Inspect and classify every discovered aircraft source in parallel.
 *
 * @param dispatch Worker hop used to inspect sources.
 * @param sources Sources discovered in the scan roots.
 * @param roots Dependency search roots.
 * @param mode Discovery mode.
 * @param output Managed package output directory.
 * @param paths Fleet source locations.
 * @param deep Whether the source is a VFS projection.
 * @return One classified plan per source.
 * @throws std::exception Any failure propagated from a source inspection task.
 * @throws std::bad_alloc If plan or task storage cannot be allocated. */
Promise<std::vector<Plan>>
ScanSources(
  Fleet::Dispatch const&       dispatch,
  std::vector<Source> const&   sources,
  std::vector<fs::path> const& roots,
  std::string const&           mode,
  fs::path const&              output,
  Fleet::Paths const&          paths,
  bool                         deep
) noexcept(false) {
   std::vector<Plan>               results(sources.size());
   std::vector<std::exception_ptr> errors(sources.size());
   std::vector<Promise<void>>      tasks{};
   tasks.reserve(sources.size());

   for (std::size_t index = 0; index < sources.size(); ++index) {
      tasks.emplace_back([&, index]() -> Promise<void> {
         co_await dispatch();
         try {
            auto plan{Planner::Inspect(
              sources.at(index).root_, sources.at(index).aircraft_, roots, mode, output
            )};
            Inventory::MarkInstalled(plan, output, deep);
            Inventory::MarkForeign(plan, paths);
            results.at(index) = std::move(plan);
         } catch (...) {
            errors.at(index) = std::current_exception();
         }
      });
   }

   co_await promise::All(std::move(tasks));
   for (auto const& error : errors) {
      if (error) {
         std::rethrow_exception(error);
      }
   }

   co_return std::move(results);
}

/** @brief Apply the selected patch plans and merge installed-only entries into the report.
 *
 * @param plans Plans to update in place.
 * @param selection Aircraft IDs selected for patching.
 * @param output Managed package output directory.
 * @param report Report receiving entries and transaction results.
 * @throws FleetError If selection or package verification fails.
 * @throws std::filesystem::filesystem_error If file operations fail.
 * @throws std::bad_alloc If selection or plan storage cannot be allocated. */
void
ApplySelection(
  std::map<std::string, Plan>&    plans,
  std::vector<std::string> const& selection,
  fs::path const&                 output,
  Report&                         report
) noexcept(false) {
   std::set<std::string> selected{selection.begin(), selection.end()};
   auto                  installed_only = AddInstalledPlans(output, plans, report.entries_);
   Transaction::Apply(plans, selected, output, report);

   for (auto const& id : installed_only) {
      if (!selected.contains(id)) {
         plans.erase(id);
      }
   }
}

/** @brief Scan aircraft sources and optionally apply the requested selection.
 *
 * @param dispatch Worker hop used to inspect sources.
 * @param paths Fleet source locations.
 * @param output Managed package output directory.
 * @param mode Discovery mode.
 * @param action Fleet operation to perform.
 * @param selection Aircraft IDs selected for patching.
 * @param report Report receiving aircraft results.
 * @throws FleetError If discovery, inspection, or transaction parameters are invalid.
 * @throws std::filesystem::filesystem_error If filesystem inspection fails.
 * @throws std::bad_alloc If plan or report storage cannot be allocated.
 * @throws std::exception Any failure propagated from a source inspection task. */
Promise<void>
ScanAndApply(
  Fleet::Dispatch const&          dispatch,
  Fleet::Paths const&             paths,
  fs::path const&                 output,
  std::string const&              mode,
  std::string const&              action,
  std::vector<std::string> const& selection,
  Report&                         report
) noexcept(false) {
   std::vector<fs::path> roots{};
   std::vector<fs::path> scan_roots{};
   PrepareScanRoots(mode, paths, roots, scan_roots);

   auto sources{CollectSources(scan_roots, paths)};
   auto results{
     co_await ScanSources(dispatch, sources, roots, mode, output, paths, mode == "deep")
   };

   std::map<std::string, Plan> plans{};
   MergePlans(results, plans);

   if (action == "apply") {
      ApplySelection(plans, selection, output, report);
   }

   for (auto& [id, plan] : plans) {
      report.aircraft_.push_back(std::move(plan.info_));
   }

   Inventory::FillCounts(report);
}

}  // namespace

Promise<Report>
Fleet::ManageTask(
  Dispatch                 dispatch,
  Paths                    paths,
  std::string              mode,
  std::string              action,
  std::vector<std::string> selection
) noexcept(false) {
   ValidateOperation(mode, action);

   // Inventories wait for the running operation; mutating operations fail fast instead.
   auto& management_mutex = ManagementMutex();
   if (action != "installed" && management_mutex.OwnsLock()) {
      throw FleetError(FleetError::Code::OPERATION_RUNNING);
   }

   promise::LockGuard lock{management_mutex};
   co_await lock.Lock();
   co_await dispatch();

   FileSystem::SafePath(paths.community_);
   if (!fs::is_directory(paths.community_)) {
      throw FleetError(FleetError::Code::COMMUNITY_MISSING);
   }

   auto output{FileSystem::ExtendedPath(paths.output_.empty() ? paths.community_ : paths.output_)};
   FileSystem::SafePath(output);

   Report report{};
   report.mode_      = mode;
   report.action_    = action;
   report.community_ = (paths.output_.empty() ? paths.community_ : paths.output_).string();

   if (action == "installed") {
      Inventory::ReadInstalled(report, output);
      co_return report;
   }

   if (action == "remove") {
      co_await RemovePackages(dispatch, output, report);
      co_return report;
   }

   co_await ScanAndApply(dispatch, paths, output, mode, action, selection, report);
   co_return report;
}

Promise<std::string>
Fleet::Manage(
  Dispatch           dispatch,
  std::string const& mode,
  std::string const& action,
  std::string const& selectionJson
) noexcept(false) {
   return MakePromise(ManageJsonTask, std::move(dispatch), mode, action, selectionJson);
}

Promise<std::string>
Fleet::ManageJsonTask(
  Dispatch    dispatch,
  std::string mode,
  std::string action,
  std::string selectionJson
) noexcept(false) {
   auto const first = selectionJson.find_first_not_of(" \t\r\n");
   if (first == std::string::npos || selectionJson.at(first) != '[') {
      throw FleetError(FleetError::Code::SELECTION_NOT_ARRAY);
   }

   std::vector<std::string> selection;
   try {
      selection = js::Parse<std::vector<std::string>>(selectionJson);
   } catch (js::ParsingError const&) {
      throw FleetError(FleetError::Code::SELECTION_IDS_NOT_STRINGS);
   }

   co_return js::Stringify(
     co_await MakePromise(
       ManageTask, std::move(dispatch), Fleet::FindPaths(), mode, action, selection
     )
   );
}
}  // namespace tablet
