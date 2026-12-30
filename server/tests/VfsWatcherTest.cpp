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

#include "../Tablet/VfsWatcher.h"

#include <catch2/catch_test_macros.hpp>
#include "TestRegistration.h"
#include <windows.h>
#include <chrono>
#include <cstdio>
#include <exception>
#include <filesystem>
#include <future>
#include <utility>

namespace fs = std::filesystem;
using namespace std::chrono_literals;

namespace {

using StatusFuture = std::future<tablet::VfsStatus>;

struct Cleanup {
   explicit Cleanup(fs::path root)
      : root_{std::move(root)} {}
   fs::path root_;
   ~Cleanup() {
      try {
         std::error_code error;
         fs::remove_all(root_, error);
      } catch (std::exception const& error) {
         static_cast<void>(std::fputs("Cannot clean watcher test directory: ", stderr));
         static_cast<void>(std::fputs(error.what(), stderr));
         static_cast<void>(std::fputc('\n', stderr));
      } catch (...) {
         static_cast<void>(std::fputs("Cannot clean watcher test directory\n", stderr));
      }
   }
   Cleanup(Cleanup const&)            = delete;
   Cleanup& operator=(Cleanup const&) = delete;
   Cleanup(Cleanup&&)                 = delete;
   Cleanup& operator=(Cleanup&&)      = delete;
};

StatusFuture
WatchNext(tablet::VfsWatcher& watcher, tablet::VfsStatus const& previous) {
   auto result = std::make_shared<std::promise<tablet::VfsStatus>>();
   auto future = result->get_future();
   watcher.Watch(previous, [result](auto const& status) {
      result->set_value(status);
   });
   return future;
}

tablet::VfsStatus
WaitStatus(StatusFuture& future, std::string_view message, std::chrono::seconds timeout) {
   INFO(message);
   REQUIRE(future.wait_for(timeout) == std::future_status::ready);
   return future.get();
}

void
CheckProjectionTransitions(tablet::VfsWatcher& watcher, fs::path const& projection) {
   auto const initial = tablet::VfsStatus::Read(projection);
   {
      INFO("Missing projection must explain why scanning is blocked");
      REQUIRE((!initial.available_ && initial.state_ == tablet::VfsState::NOT_ENABLED));
   }

   auto enabled_future = WatchNext(watcher, initial);
   auto airplanes      = projection / "SimObjects" / "Airplanes";
   fs::create_directories(airplanes);
   {
      INFO("Empty projection must not enable scanning");
      REQUIRE_FALSE(tablet::VfsStatus::Read(projection).available_);
   }

   // The empty-tree error is itself a state change; subscribe again after it.
   auto const empty = WaitStatus(enabled_future, "Watcher missed projection creation", 4s);
   {
      INFO("Empty projection enabled scanning");
      REQUIRE_FALSE(empty.available_);
   }

   auto populated_future = WatchNext(watcher, empty);
   fs::create_directory(airplanes / "Aircraft");
   auto const populated =
     WaitStatus(populated_future, "Populated projection did not report readiness", 4s);
   {
      INFO("Populated projection did not enable scanning");
      REQUIRE(populated.available_);
   }

   tablet::VfsStatus const ready{.available_ = true, .state_ = tablet::VfsState::OK, .detail_ = ""};
   auto                    disabled_future = WatchNext(watcher, ready);
   fs::remove_all(projection);
   auto const disabled =
     WaitStatus(disabled_future, "Removed projection did not report its state change", 4s);
   {
      INFO("Removed projection did not disable scanning");
      REQUIRE_FALSE(disabled.available_);
   }

   auto       immediate_future = WatchNext(watcher, ready);
   auto const immediate        = WaitStatus(
     immediate_future, "Watch must return current state when the caller missed an event", 0s
   );
   REQUIRE_FALSE(immediate.available_);
}

void
CheckWatcherShutdown(fs::path const& projection) {
   auto stopped_result{std::make_shared<std::promise<tablet::VfsStatus>>()};
   auto stopped_future{stopped_result->get_future()};
   {
      tablet::VfsWatcher stopping_watcher{projection};
      stopping_watcher.Watch(
        tablet::VfsStatus::Read(projection), [stopped_result](tablet::VfsStatus const& status) {
           stopped_result->set_value(status);
        }
      );
   }

   auto const stopped =
     WaitStatus(stopped_future, "Watcher destruction must complete pending requests", 0s);
   {
      INFO("Watcher destruction must report a stopped monitor");
      REQUIRE(
        (!stopped.available_ && stopped.state_ == tablet::VfsState::ACCESS_ERROR
         && stopped.detail_ == R"(FLEET_MSG:{"code":"vfsMonitoringStopped"})")
      );
   }
}

void
VfsWatcherTest1() {
   auto root =
     fs::temp_directory_path() / ("vfrnav-vfs-watch-" + std::to_string(GetCurrentProcessId()));
   {
      INFO("Test directory already exists: " << root.string());
      REQUIRE_FALSE(fs::exists(root));
   }
   REQUIRE(fs::create_directory(root));
   Cleanup cleanup{root};

   auto               projection = root / "VFSProjection";
   tablet::VfsWatcher watcher{projection};
   CheckProjectionTransitions(watcher, projection);
   CheckWatcherShutdown(projection);
}
}  // namespace

test_support::Registrar<&VfsWatcherTest1> const VFS_WATCHER_TEST1_REGISTRAR{
  "server/tests/VfsWatcherTest.cpp",
  31,
  "VFS watcher tracks projection readiness and shutdown",
  "[tablet][vfs-watcher]"
};
