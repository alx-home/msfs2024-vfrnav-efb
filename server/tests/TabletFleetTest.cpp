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

#include "../Tablet/Fleet.h"
#include "../Tablet/Fleet/FileSystem.h"
#include "../Tablet/Fleet/Ini.h"
#include "../Tablet/Fleet/Package.h"

#include <catch2/catch_session.hpp>
#include <catch2/catch_test_macros.hpp>
#include "TestRegistration.h"

#include <catch2/matchers/catch_matchers.hpp>
#include <json/json.h>
#include <promise/core.h>
#include <promise/Pool.h>

#include <fileapi.h>
#include <handleapi.h>
#include <minwinbase.h>
#include <minwindef.h>
#include <winnt.h>

#include <algorithm>
#include <array>
#include <cctype>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <exception>
#include <filesystem>
#include <fstream>
#include <future>
#include <iostream>
#include <iterator>
#include <map>
#include <memory>
#include <processthreadsapi.h>
#include <span>
#include <sstream>
#include <stdexcept>
#include <string>
#include <string_view>
#include <system_error>
#include <utility>
#include <vector>
#include <cstdlib>
#ifdef _MSC_VER
#   include <crtdbg.h>
#endif

namespace fs = std::filesystem;

constexpr std::size_t FLEET_TEST_POOL_SIZE{8};
constexpr double      PLACEMENT_TOLERANCE{.0001};
constexpr double      FEET_TO_METRES{.3048};
constexpr double      CAMERA_EYEPOINT_X{43.720741};
constexpr double      CAMERA_EYEPOINT_Y{1.723061};
constexpr double      CAMERA_EYEPOINT_Z{4.355627};
constexpr double      CAMERA_INITIAL_X{.012242};
constexpr double      CAMERA_INITIAL_Y{.229998};
constexpr double      CAMERA_INITIAL_Z{1.041841};
constexpr double      RIG_VERTICAL_OFFSET{.64};
constexpr double      RIG_LONGITUDINAL_OFFSET{.87};
constexpr int         INI_EXTRA_SECTION_COUNT{256};
constexpr int         SAMPLE_GENERATE_MAX_ARGS{5};
constexpr std::size_t LONG_PATH_SEGMENT_A_LENGTH{60};
constexpr std::size_t LONG_PATH_SEGMENT_B_LENGTH{40};

class FleetTestDirectory {
public:
   FleetTestDirectory()
      : path_{
          fs::temp_directory_path() / ("efb-fleet-test-" + std::to_string(GetCurrentProcessId()))
        } {
      REQUIRE_FALSE(fs::exists(path_));
      fs::create_directory(path_);
   }

   ~FleetTestDirectory() {
      try {
         std::error_code error;
         fs::remove_all(path_, error);
         if (error) {
            static_cast<void>(std::fputs("Cannot clean fleet test directory: ", stderr));
            static_cast<void>(std::fputs(error.message().c_str(), stderr));
            static_cast<void>(std::fputc('\n', stderr));
         }
      } catch (std::exception const& error) {
         static_cast<void>(std::fputs("Cannot clean fleet test directory: ", stderr));
         static_cast<void>(std::fputs(error.what(), stderr));
         static_cast<void>(std::fputc('\n', stderr));
      } catch (...) {
         static_cast<void>(std::fputs("Cannot clean fleet test directory\n", stderr));
      }
   }

   FleetTestDirectory(FleetTestDirectory const&)            = delete;
   FleetTestDirectory& operator=(FleetTestDirectory const&) = delete;
   FleetTestDirectory(FleetTestDirectory&&)                 = delete;
   FleetTestDirectory& operator=(FleetTestDirectory&&)      = delete;

   [[nodiscard]] fs::path const& Path() const { return path_; }

private:
   fs::path path_;
};

void
Write(fs::path const& path, std::string_view text) {
   fs::create_directories(path.parent_path());
   std::ofstream out{path, std::ios::binary};
   out.exceptions(std::ios::badbit | std::ios::failbit);
   out.write(text.data(), static_cast<std::streamsize>(text.size()));
}
std::string
Read(fs::path const& path) {
   std::ifstream in{path, std::ios::binary};
   if (!in) {
      throw std::runtime_error("Missing test file: " + path.string());
   }
   return {std::istreambuf_iterator<char>{in}, std::istreambuf_iterator<char>{}};
}
std::map<std::string, std::string>
Snapshot(fs::path const& root) {
   std::map<std::string, std::string> result;
   for (auto const& file : fs::recursive_directory_iterator{root}) {
      if (file.is_regular_file()) {
         result[file.path().lexically_relative(root).generic_string()] = Read(file.path());
      }
   }
   return result;
}

/** @brief Pool executing the parallel per-aircraft fleet processing in tests. */
promise::Pool<FLEET_TEST_POOL_SIZE>&
TestPool() {
   static promise::Pool<FLEET_TEST_POOL_SIZE> s__pool{"fleet-test"};
   return s__pool;
}

/** @brief Synchronously await a fleet operation, rethrowing any rejection. */
template <class VALUE>
VALUE
Await(Promise<VALUE> promise) {
   promise.WaitDone();

   if (promise.Rejected()) {
      std::rethrow_exception(promise.Exception());
   }

   return promise.Value();
}

/** @brief Synchronous test bridge over the asynchronous fleet manager. */
tablet::Report
Manage(
  tablet::Paths const&            paths,
  std::string const&              mode,
  std::string const&              action,
  std::vector<std::string> const& selection = {}
) {
   return Await(tablet::Fleet::Manage(TestPool(), paths, mode, action, selection));
}

/** @brief Synchronous test bridge over the asynchronous JSON fleet manager. */
std::string
Manage(std::string const& mode, std::string const& action) {
   return Await(tablet::Fleet::Manage(TestPool(), mode, action));
}

void
PlacementTests(fs::path const& root) {
   tablet::Paths paths{
     .community_  = root / "Community",
     .projection_ = {},
     .output_     = root / "output",
     .containers_ = {}
   };
   auto source{paths.community_ / "placement-source"};
   auto plane{source / "SimObjects" / "Airplanes" / "PlacementPlane"};
   auto preset{plane / "presets" / "Maker" / "Main" / "config"};
   auto common{plane / "common" / "config" / "cameras.cfg"};
   Write(preset / "aircraft.cfg", "[FLTSIM.0]\nisuserselectable=1\n");
   Write(preset / "attached_objects.cfg", "[VERSION]\nmajor=1\nminor=0\n");
   Write(
     common,
     "[VIEWS]\neyepoint=43.720741,-1.723061,4.355627\n"
     "[CAMERADEFINITION.0]\nTitle=Pilot\nInitialXyz=0.012242,-0.229998,-1.041841\n"
   );
   auto scan{Manage(paths, "standard", "scan")};
   REQUIRE(scan.available_ == 1);
   auto id{scan.aircraft_.front().id_};
   auto package{paths.output_ / ("alexhome-efb-" + id)};
   auto output{package / (preset / "attached_objects.cfg").lexically_relative(source)};
   auto placement{[&](double x, double y, double z) {
      tablet::Ini config{Read(output)};
      auto        text{config.Get("sim_attachment.0").Get("attach_offset")};
      std::ranges::replace(text, ',', ' ');
      std::istringstream input{text};
      double             actual_x{}, actual_y{}, actual_z{};
      return (input >> actual_x >> actual_y >> actual_z)
             && std::abs(actual_x - x) < PLACEMENT_TOLERANCE
             && std::abs(actual_y - y) < PLACEMENT_TOLERANCE
             && std::abs(actual_z - z) < PLACEMENT_TOLERANCE;
   }};
   REQUIRE(Manage(paths, "standard", "apply", {id}).generated_ == 1);
   REQUIRE(placement(
     -CAMERA_EYEPOINT_Y * FEET_TO_METRES + CAMERA_INITIAL_X,
     CAMERA_EYEPOINT_Z * FEET_TO_METRES - CAMERA_INITIAL_Y - RIG_VERTICAL_OFFSET,
     CAMERA_EYEPOINT_X * FEET_TO_METRES - CAMERA_INITIAL_Z - RIG_LONGITUDINAL_OFFSET
   ));

   Write(preset / "cameras.cfg", "[CAMERADEFINITION.0]\nTitle=Pilot\nInitialXyz=1,2,3\n");
   REQUIRE(Manage(paths, "standard", "apply", {id}).generated_ == 1);
   REQUIRE(placement(
     -CAMERA_EYEPOINT_Y * FEET_TO_METRES + 1,
     CAMERA_EYEPOINT_Z * FEET_TO_METRES + 2 - RIG_VERTICAL_OFFSET,
     CAMERA_EYEPOINT_X * FEET_TO_METRES + 3 - RIG_LONGITUDINAL_OFFSET
   ));

   Write(preset / "cameras.cfg", "[VIEWS]\neyepoint=10,20,30\n[CAMERADEFINITION.0]\nTitle=Pilot\n");
   REQUIRE(Manage(paths, "standard", "apply", {id}).generated_ == 1);
   REQUIRE(placement(
     20 * FEET_TO_METRES,
     30 * FEET_TO_METRES - RIG_VERTICAL_OFFSET,
     10 * FEET_TO_METRES - RIG_LONGITUDINAL_OFFSET
   ));

   Write(preset / "cameras.cfg", "[VIEWS]\neyepoint=10,20,30\n");
   REQUIRE(Manage(paths, "standard", "apply", {id}).generated_ == 1);
   REQUIRE(placement(
     20 * FEET_TO_METRES + CAMERA_INITIAL_X,
     30 * FEET_TO_METRES - CAMERA_INITIAL_Y - RIG_VERTICAL_OFFSET,
     10 * FEET_TO_METRES - CAMERA_INITIAL_Z - RIG_LONGITUDINAL_OFFSET
   ));

   for (auto invalid : {"nan,0,0", "1,2", "1,2,3,4", "1e999,0,0"}) {
      Write(
        preset / "cameras.cfg",
        std::string{"[VIEWS]\neyepoint="} + invalid
          + "\n[CAMERADEFINITION.0]\nTitle=Pilot\nInitialXyz=0,0,0\n"
      );
      auto report{Manage(paths, "standard", "apply", {id})};
      REQUIRE(!report.aircraft_.front().warnings_.empty());
      REQUIRE(placement(
        -CAMERA_EYEPOINT_Y * FEET_TO_METRES + CAMERA_INITIAL_X,
        CAMERA_EYEPOINT_Z * FEET_TO_METRES - CAMERA_INITIAL_Y - RIG_VERTICAL_OFFSET,
        CAMERA_EYEPOINT_X * FEET_TO_METRES - CAMERA_INITIAL_Z - RIG_LONGITUDINAL_OFFSET
      ));
   }

   // A previous generator can own a valid package with an obsolete calculated placement.
   auto old_text{Read(output)};
   auto start{old_text.find("attach_offset = ")};
   REQUIRE(start != std::string::npos);
   old_text.replace(start, old_text.find('\n', start) - start, "attach_offset = 0, 0, 0\r");
   Write(output, old_text);
   auto marker{package / "alexhome-efb-owner.json"};
   auto owner{js::Parse<tablet::PackageOwnerJson>(Read(marker))};
   for (auto& entry : owner.files_) {
      if (entry.path_ == output.lexically_relative(package).generic_string()) {
         entry.hash_ = tablet::FileSystem::Hash(old_text);
      }
   }
   Write(marker, js::Stringify(owner));
   REQUIRE(Manage(paths, "standard", "scan").outdated_ == 1);
   REQUIRE(Manage(paths, "standard", "apply", {id}).generated_ == 1);
   REQUIRE(placement(
     -CAMERA_EYEPOINT_Y * FEET_TO_METRES + CAMERA_INITIAL_X,
     CAMERA_EYEPOINT_Z * FEET_TO_METRES - CAMERA_INITIAL_Y - RIG_VERTICAL_OFFSET,
     CAMERA_EYEPOINT_X * FEET_TO_METRES - CAMERA_INITIAL_Z - RIG_LONGITUDINAL_OFFSET
   ));
}

void
PresetNamesTests(fs::path const& root) {
   tablet::Paths paths{
     .community_  = root / "Community",
     .projection_ = root / "VFS",
     .output_     = root / "output",
     .containers_ = {}
   };
   auto source{paths.community_ / "protected-helicopter"};
   auto plane{source / "SimObjects" / "Airplanes" / "oh6a"};
   for (auto name : {"500c", "500c_cargo", "oh6a", "Hidden"}) {
      auto config{plane / "presets" / "taog" / name / "config"};
      Write(
        config / "aircraft.cfg",
        std::string_view{name} == "Hidden" ? "[FLTSIM.0]\nisuserselectable=0\n" : "\x01"
      );
      Write(config / "attached_objects.cfg", "[VERSION]\nmajor=1\nminor=0\n");
   }
   Write(
     plane / "common" / "config" / "cameras.cfg",
     "[VIEWS]\neyepoint=0,0,0\n[CAMERADEFINITION.0]\nTitle=Pilot\nInitialXyz=0,0,0\n"
   );
   std::vector<std::string> expected{"500c", "500c_cargo", "oh6a"};
   auto                     scan{Manage(paths, "standard", "scan")};
   REQUIRE((scan.available_ == 1 && scan.aircraft_.front().name_ == "Oh6a"));
   REQUIRE(scan.aircraft_.front().preset_names_ == expected);
   REQUIRE(scan.aircraft_.front().preset_count_ == expected.size());
   auto parsed{js::Parse<tablet::Report>(js::Stringify(scan))};
   REQUIRE(parsed.aircraft_.front().preset_names_.size() == 3);
   REQUIRE(Manage(paths, "standard", "apply", {scan.aircraft_.front().id_}).generated_ == 1);
   auto inventory{Manage(paths, "standard", "installed")};
   REQUIRE(
     (inventory.aircraft_.size() == 1 && inventory.aircraft_.front().preset_names_ == expected)
   );
   fs::create_directories(paths.projection_ / "SimObjects" / "Airplanes");
   fs::copy(
     plane, paths.projection_ / "SimObjects" / "Airplanes" / "oh6a", fs::copy_options::recursive
   );
   auto deep{Manage(paths, "deep", "scan")};
   REQUIRE((deep.aircraft_.size() == 1 && deep.aircraft_.front().preset_names_ == expected));
}

void
ModularAttachmentTests(fs::path const& root) {
   tablet::Paths paths{
     .community_  = root / "Community",
     .projection_ = {},
     .output_     = root / "output",
     .containers_ = {}
   };
   auto              source = paths.community_ / "modular-source";
   auto              plane  = source / "SimObjects" / "Airplanes" / "ModularPlane";
   auto              preset = plane / "presets" / "Maker" / "Main" / "config";
   const std::string version{"[VERSION]\r\nmajor=1\r\nminor=0\r\n"};

   // Direct cockpit tablet replaced with the managed rig.
   Write(source / "SimAttachments" / "Instruments" / "Tablet" / "model" / "tablet.xml", "<Model/>");
   Write(
     preset / "attached_objects.cfg",
     version
       + "[SIM_ATTACHMENT.0]\r\n"
         "attachment=\"SimAttachments\\Instruments\\Tablet\\model\\tablet.xml\"\r\n"
         "attach_to_node=\"TABLET_MOUNT\"\r\nattach_offset=0.1, 0.2, 0.3\r\n"
   );

   // Nested modular SimObject referenced through attachment.cfg (not model\model.xml). It
   // carries the stock Asobo EFB tablet, which the patch must remove so the rig's tablet is the
   // only EFB left.
   Write(
     preset / "attached_objects.cfg",
     Read(preset / "attached_objects.cfg")
       + "[SIM_ATTACHMENT.1]\r\n"
         "attachment_root=\"SimObjects\\Airplanes\\ModularPlane\\attachments\\Maker\\Console\"\r\n"
         "attachment_file=\"attachment.cfg\"\r\n"
   );

   auto console = plane / "attachments" / "Maker" / "Console";
   Write(console / "attachment.cfg", "[VERSION]\r\nmajor=1\r\nminor=0\r\n");
   Write(console / "model" / "model.xml", "<Model/>");
   Write(
     source / "SimAttachments" / "Instruments" / "Asobo_Tablet_Generic_8_3" / "model"
       / "TABLET_Generic_8_3.xml",
     "<Model/>"
   );
   Write(
     console / "config" / "attached_objects.cfg",
     version
       + "[SIM_ATTACHMENT.0]\r\n"
         "attachment_root=\"SimAttachments\\Instruments\\Asobo_Tablet_Generic_8_3\"\r\n"
         "attachment_file=\"model\\TABLET_Generic_8_3.xml\"\r\n"
         "attach_to_node=\"TABLET_MOUNT\"\r\n"
   );

   Write(preset / "aircraft.cfg", "[FLTSIM.0]\r\nisuserselectable=1\r\n");
   Write(
     plane / "common" / "config" / "cameras.cfg",
     "[VIEWS]\r\neyepoint=0,0,0\r\n[CAMERADEFINITION.0]\r\nTitle=Pilot\r\nInitialXyz=0,0,0\r\n"
   );

   auto scan{Manage(paths, "standard", "scan")};
   REQUIRE((scan.available_ == 1 && scan.aircraft_.front().efb_ == "nested"));
   auto id{scan.aircraft_.front().id_};
   REQUIRE(Manage(paths, "standard", "apply", {id}).generated_ == 1);

   auto console_output = paths.output_ / ("alexhome-efb-" + id)
                         / (console / "config" / "attached_objects.cfg").lexically_relative(source);
   auto text{Read(console_output)};
   REQUIRE(text.find("Asobo_Tablet_Generic_8_3") == std::string::npos);
   REQUIRE(text.find("Alexhome_EFB_Tablet") == std::string::npos);
}

class SimulatorPathsTest {
private:
   class Environment {
   public:
      /** @brief Override a CRT environment variable for this process only. */
      Environment(char const* name, fs::path const& value)
         : name_{name} {
         std::size_t size{};

         if (getenv_s(&size, nullptr, 0, name_)) {
            throw std::runtime_error("Cannot read test environment.");
         }

         if (size) {
            previous_.resize(size);

            if (getenv_s(&size, previous_.data(), previous_.size(), name_)) {
               throw std::runtime_error("Cannot save test environment.");
            }

            previous_.resize(size - 1);
         }

         if (_putenv_s(name_, value.string().c_str())) {
            throw std::runtime_error("Cannot set test environment.");
         }
      }

      /** @brief Restore the original environment even when an assertion fails. */
      ~Environment() {
         if (_putenv_s(name_, previous_.c_str())) {
            static_cast<void>(std::fputs("Cannot restore test environment: ", stderr));
            static_cast<void>(std::fputs(name_, stderr));
            static_cast<void>(std::fputc('\n', stderr));
         }
      }

      /** @brief Keep restoration ownership unique. */
      Environment(Environment const&) = delete;

      /** @brief Keep restoration ownership unique. */
      Environment& operator=(Environment const&) = delete;

      /** @brief Keep restoration ownership unique. */
      Environment(Environment&&) = delete;

      /** @brief Keep restoration ownership unique. */
      Environment& operator=(Environment&&) = delete;

   private:
      char const* name_;
      std::string previous_{};
   };

public:
   /** @brief Verify shared discovery, store cache paths, precedence, and missing configuration. */
   static void Run(fs::path const& root) {
      auto        appdata{root / "Roaming"};
      auto        local_appdata{root / "Local"};
      Environment roaming{"APPDATA", appdata};
      Environment local{"LOCALAPPDATA", local_appdata};

      REQUIRE_THROWS_WITH(tablet::Fleet::FindPaths(), "FLEET_ERR:{\"code\":\"msfsNotFound\"}");

      auto store{local_appdata / "Packages" / "Microsoft.Limitless_8wekyb3d8bbwe"};
      auto cache{store / "LocalCache"};
      auto packages{root / "Installed Packages"};
      auto config{"InstalledPackagesPath \"" + packages.string() + "\"\r\n"};
      fs::create_directories(store);

      REQUIRE_THROWS_WITH(
        tablet::Fleet::FindPaths(), "FLEET_ERR:{\"code\":\"communityFromCfgNotFound\"}"
      );

      Write(cache / "UserCfg.opt", config);

      auto store_paths{tablet::Fleet::FindPaths()};
      REQUIRE(store_paths.community_ == packages / "Community");
      REQUIRE(store_paths.projection_ == cache / "VFSProjection");

      auto steam{appdata / "Microsoft Flight Simulator 2024"};
      Write(steam / "UserCfg.opt", config);

      auto steam_paths{tablet::Fleet::FindPaths()};
      REQUIRE(steam_paths.community_ == packages / "Community");
      REQUIRE(steam_paths.projection_ == steam / "VFSProjection");

      Write(steam / "UserCfg.opt", "InstalledPackagesPath \"\"\r\n");

      REQUIRE_THROWS_WITH(
        tablet::Fleet::FindPaths(), "FLEET_ERR:{\"code\":\"communityFromCfgNotFound\"}"
      );
   }
};

void
IniReferenceTests() {
   tablet::Ini config{"; preamble\r\n[SIM_ATTACHMENT.0] ; original header\r\nvalue = original\r\n"};
   auto&       attachment{config.Get("sim_attachment.0")};
   auto&       general{config.Get("general")};
   general.Set("value", "general");

   for (int index{}; index < INI_EXTRA_SECTION_COUNT; ++index) {
      config.Get("extra." + std::to_string(index)).Set("index", std::to_string(index));
   }

   REQUIRE(&attachment == &config.Get("sim_attachment.0"));
   REQUIRE(&general == &config.Get("general"));
   auto& version{config.Get("version")};
   REQUIRE(&attachment == &config.Get("sim_attachment.0"));
   REQUIRE(&general == &config.Get("general"));
   attachment.Set("value", "updated");
   general.Set("value", "retained");
   version.Set("major", "1");
   REQUIRE(attachment.Get("value") == "updated");
   REQUIRE(general.Get("value") == "retained");
   REQUIRE(config.Text().starts_with(
     "; preamble\r\n[VERSION]\r\nmajor = 1\r\n"
     "[SIM_ATTACHMENT.0] ; original header\r\nvalue = updated\r\n"
     "[GENERAL]\r\nvalue = retained\r\n[EXTRA.0]\r\n"
   ));
   REQUIRE(&version == &config.Get("version"));
}

namespace {
void
TabletFleetTest1() {
   IniReferenceTests();
}
}  // namespace

test_support::Registrar<&TabletFleetTest1> const TABLET_FLEET_TEST_1_REGISTRAR{
  "server/tests/TabletFleetTest.cpp",
  505,
  "INI section references survive insertion",
  "[fleet][ini]"
};

namespace {
void
TabletFleetTest2() {
   FleetTestDirectory directory;
   SimulatorPathsTest::Run(directory.Path());
}
}  // namespace

test_support::Registrar<&TabletFleetTest2> const TABLET_FLEET_TEST_2_REGISTRAR{
  "server/tests/TabletFleetTest.cpp",
  507,
  "Fleet discovers simulator paths and configuration precedence",
  "[fleet][discovery]"
};

namespace {
void
TabletFleetTest3() {
   FleetTestDirectory directory;
   PlacementTests(directory.Path());
}
}  // namespace

test_support::Registrar<&TabletFleetTest3> const TABLET_FLEET_TEST_3_REGISTRAR{
  "server/tests/TabletFleetTest.cpp",
  512,
  "Fleet preserves and migrates tablet placement",
  "[fleet][placement]"
};

namespace {
void
TabletFleetTest4() {
   FleetTestDirectory directory;
   PresetNamesTests(directory.Path());
}
}  // namespace

test_support::Registrar<&TabletFleetTest4> const TABLET_FLEET_TEST_4_REGISTRAR{
  "server/tests/TabletFleetTest.cpp",
  517,
  "Fleet reports selectable modular preset names",
  "[fleet][presets]"
};

namespace {
void
TabletFleetTest5() {
   FleetTestDirectory directory;
   ModularAttachmentTests(directory.Path());
}
}  // namespace

test_support::Registrar<&TabletFleetTest5> const TABLET_FLEET_TEST_5_REGISTRAR{
  "server/tests/TabletFleetTest.cpp",
  522,
  "Fleet removes duplicate tablets from modular attachments",
  "[fleet][modular]"
};

/** Runs the INI-only subset used by the long-running integration harness. */
int
RunIniOnly(std::string const& program) {
   return Catch::Session().run(2, std::array<char const*, 2>{program.c_str(), "[ini]"}.data());
}

/** Prints the scan report used by external harnesses. */
int
RunScan(char const* mode) {
   std::cout << Manage(mode, "scan") << '\n';
   return 0;
}

tablet::Paths
SamplePaths(int argc, char** argv) {
   auto const args = std::span{argv, static_cast<std::size_t>(std::max(argc, 0))};
   auto       paths =
     argc == SAMPLE_GENERATE_MAX_ARGS
       ? tablet::Paths{
           .community_  = fs::absolute(args.subspan(3).front()),
           .projection_ = fs::absolute(args.subspan(4).front()),
           .output_     = {},
           .containers_ = {}
         }
       : tablet::Fleet::FindPaths();
   paths.output_ = fs::absolute(args.subspan(2).front());
   if (argc == 4) {
      paths.community_ = fs::absolute(args.subspan(3).front());
   }
   paths.containers_ = {"Asobo_C208B", "microsoft-aircraft-ec135", "microsoft-aircraft-saab-s340b"};
   return paths;
}

std::vector<std::string>
SelectableIds(tablet::Report const& scan) {
   std::vector<std::string> selected;
   for (auto const& aircraft : scan.aircraft_) {
      if (
        aircraft.status_ == "available" || aircraft.status_ == "outdated"
        || aircraft.status_ == "patched"
      ) {
         selected.push_back(aircraft.id_);
      }
   }
   return selected;
}

void
PrintSamplePackages(fs::path const& output) {
   for (auto const& item : fs::directory_iterator{output}) {
      if (item.is_directory() && item.path().filename().string().starts_with("alexhome-efb-")) {
         auto          files = Snapshot(item.path());
         std::uint64_t size  = 0;
         for (auto const& [name, bytes] : files) {
            static_cast<void>(name);
            size += bytes.size();
         }
         std::cout << item.path().string() << " files=" << files.size() << " bytes=" << size
                   << '\n';
      }
   }
}

/** Parses and applies the sample fleet used for release smoke checks. */
int
RunSampleGenerate(int argc, char** argv) {
   auto const paths    = SamplePaths(argc, argv);
   auto const scan     = Manage(paths, "deep", "scan");
   auto const selected = SelectableIds(scan);
   if (selected.size() != 3) {
      std::cout << js::Stringify(scan) << '\n';
      return 1;
   }
   auto const report = Manage(paths, "deep", "apply", selected);
   std::cout << js::Stringify(report) << '\n';
   PrintSamplePackages(paths.output_);
   return report.patched_ == 3 && report.unsupported_ == 0 && report.foreign_ == 0 ? 0 : 1;
}

/** Dispatches the test executable's command-line modes. */
bool
IsFlagMode(int argc, std::string_view first, std::string_view flag) {
   return argc == 2 && first == flag;
}

int
RunMode(int argc, char** argv) {
   auto const args = std::span{argv, static_cast<std::size_t>(std::max(argc, 0))};
   auto const first =
     args.size() > 1 ? std::string_view{args.subspan(1).front()} : std::string_view{};
   if (IsFlagMode(argc, first, "--ini-only")) {
      return RunIniOnly(std::string{args.front()});
   }
   if (IsFlagMode(argc, first, "--scan-deep")) {
      return RunScan("deep");
   }
   if (IsFlagMode(argc, first, "--scan-standard")) {
      return RunScan("standard");
   }
   if (argc >= 3 && argc <= SAMPLE_GENERATE_MAX_ARGS && first == "--sample-generate") {
      return RunSampleGenerate(argc, argv);
   }
   return Catch::Session().run(argc, argv);
}

int
main(int argc, char** argv) {
#if defined(_MSC_VER) && defined(_DEBUG)
   _CrtSetReportMode(_CRT_ASSERT, _CRTDBG_MODE_FILE | _CRTDBG_MODE_DEBUG);
   _CrtSetReportFile(_CRT_ASSERT, _CRTDBG_FILE_STDERR);
   _CrtSetReportMode(_CRT_ERROR, _CRTDBG_MODE_FILE | _CRTDBG_MODE_DEBUG);
   _CrtSetReportFile(_CRT_ERROR, _CRTDBG_FILE_STDERR);
   _set_abort_behavior(0, _WRITE_ABORT_MSG);
#endif
   try {
      return RunMode(argc, argv);
   } catch (std::exception const& error) {
      static_cast<void>(std::fputs(error.what(), stderr));
      static_cast<void>(std::fputc('\n', stderr));
      return 3;
   } catch (...) {
      static_cast<void>(std::fputs("Unexpected fleet test error\n", stderr));
      return 3;
   }
}

namespace {
struct FleetScenarioContext {
   fs::path                           root_;
   tablet::Paths                      paths_;
   fs::path                           source_;
   fs::path                           direct_;
   fs::path                           nested_;
   fs::path                           protected_plane_;
   std::string                        version_;
   fs::path                           direct_cfg_;
   std::string                        tablet_;
   fs::path                           nested_cfg_;
   std::string                        nested_text_;
   fs::path                           shared_;
   fs::path                           protected_cfg_;
   std::map<std::string, std::string> stock_;
   std::vector<std::string>           selected_;
   std::string                        direct_id_;
   std::string                        nested_id_;
   tablet::Report                     applied_{};
   tablet::Report                     inventory_{};
   tablet::Paths                      inventory_paths_;
   tablet::Paths                      selected_removal_paths_;
   std::vector<std::string>           keep_installed_;
   fs::path                           direct_package_;
   fs::path                           nested_package_;
   fs::path                           direct_output_;
   std::string                        original_manifest_;
   fs::path                           binary_;
   std::string                        original_binary_;
   std::string                        owned_;
};

void
CopyInstalledPackages(
  fs::path const&       output,
  fs::path const&       removal_output,
  tablet::Report const& inventory
) {
   fs::create_directories(removal_output);
   for (auto const& aircraft : inventory.aircraft_) {
      fs::copy(
        output / ("alexhome-efb-" + aircraft.id_),
        removal_output / ("alexhome-efb-" + aircraft.id_),
        fs::copy_options::recursive
      );
   }
}

void
RunInventoryScenario(FleetScenarioContext& ctx) {
   auto& paths                 = ctx.paths_;
   auto& nested_id             = ctx.nested_id_;
   ctx.inventory_paths_        = ctx.paths_;
   auto& inventory_paths       = ctx.inventory_paths_;
   inventory_paths.projection_ = ctx.root_ / "missing-projection";
   inventory_paths.community_  = ctx.root_ / "empty-community";
   fs::create_directories(inventory_paths.community_);
   ctx.inventory_  = Manage(inventory_paths, "deep", "installed");
   auto& inventory = ctx.inventory_;
   REQUIRE(
     (inventory.patched_ == 3 && inventory.aircraft_.size() == 3 && inventory.entries_.empty())
   );
   auto       first_inventory  = std::async(std::launch::async, [&] {
      return Manage(inventory_paths, "standard", "installed");
   });
   auto       second_inventory = std::async(std::launch::async, [&] {
      return Manage(inventory_paths, "deep", "installed");
   });
   auto const first_result     = first_inventory.get();
   auto const second_result    = second_inventory.get();
   REQUIRE((first_result.patched_ == 3 && second_result.patched_ == 3));
   for (auto const& aircraft : inventory.aircraft_) {
      REQUIRE(
        (!aircraft.name_.empty() && aircraft.preset_count_ >= 1 && aircraft.status_ == "patched")
      );
   }
   auto nested_inventory = std::ranges::find_if(inventory.aircraft_, [&](auto const& aircraft) {
      return aircraft.id_ == nested_id;
   });
   REQUIRE((nested_inventory != inventory.aircraft_.end() && nested_inventory->preset_count_ == 2));
   ctx.selected_removal_paths_    = inventory_paths;
   auto& selected_removal_paths   = ctx.selected_removal_paths_;
   selected_removal_paths.output_ = ctx.root_ / "selected-removal";
   CopyInstalledPackages(paths.output_, selected_removal_paths.output_, inventory);
   ctx.keep_installed_.clear();
   auto& keep_installed = ctx.keep_installed_;
   for (auto const& aircraft : inventory.aircraft_) {
      if (aircraft.id_ != inventory.aircraft_.front().id_) {
         keep_installed.push_back(aircraft.id_);
      }
   }
}

void
RunRemovalScenario(FleetScenarioContext& ctx) {
   auto& inventory              = ctx.inventory_;
   auto& applied                = ctx.applied_;
   auto& source                 = ctx.source_;
   auto& stock                  = ctx.stock_;
   auto& selected_removal_paths = ctx.selected_removal_paths_;
   auto& keep_installed         = ctx.keep_installed_;
   auto  remove_without_scan = Manage(selected_removal_paths, "standard", "apply", keep_installed);
   REQUIRE(
     (remove_without_scan.removed_ == 1 && remove_without_scan.restart_required_
      && Manage(selected_removal_paths, "standard", "installed").patched_ == 2)
   );
   REQUIRE(!fs::exists(
     selected_removal_paths.output_ / ("alexhome-efb-" + inventory.aircraft_.front().id_)
   ));
   auto keep_without_source = Manage(selected_removal_paths, "standard", "apply", keep_installed);
   REQUIRE((keep_without_source.generated_ == 0 && keep_without_source.removed_ == 0));
   REQUIRE((keep_without_source.aircraft_.size() == 2 && !keep_without_source.restart_required_));
   bool unknown_installed = false;
   try {
      Manage(selected_removal_paths, "standard", "apply", {"unknown-aircraft"});
   } catch (std::exception const&) {
      unknown_installed = true;
   }
   REQUIRE(
     (unknown_installed && Manage(selected_removal_paths, "standard", "installed").patched_ == 2)
   );
   auto protected_package =
     selected_removal_paths.output_ / ("alexhome-efb-" + keep_installed.front());
   auto protected_manifest = protected_package / "manifest.json";
   auto original_manifest  = Read(protected_manifest);
   Write(protected_manifest, original_manifest + "modified");
   auto protected_snapshot = Snapshot(protected_package);
   auto protected_removal =
     Manage(selected_removal_paths, "standard", "apply", {keep_installed.back()});
   REQUIRE((protected_removal.removed_ == 0 && !protected_removal.entries_.empty()));
   REQUIRE(Snapshot(protected_package) == protected_snapshot);
   Write(protected_manifest, original_manifest);
   REQUIRE(Manage(selected_removal_paths, "standard", "apply").removed_ == 2);
   REQUIRE(Manage(selected_removal_paths, "standard", "installed").aircraft_.empty());
   for (auto const& aircraft : applied.aircraft_) {
      for (auto const& warning : aircraft.warnings_) {
         REQUIRE(warning.find("Ctrl+T") == std::string::npos);
      }
   }
   REQUIRE(Snapshot(source) == stock);
}

void
VerifyOverlay(fs::path const& package, std::string const& rel, std::string const& package_id) {
   if (!rel.starts_with("simobjects/")) {
      return;
   }
   auto const overlay = Read(package / rel);
   REQUIRE(overlay.find('\x01') == std::string::npos);
   if (overlay.find("Alexhome_EFB_Tablet_" + package_id) == std::string::npos) {
      return;
   }
   REQUIRE(
     overlay.find("\"SimAttachments\\Alexhome\\EFB_Tablet_" + package_id + "\\model\\model.xml\"")
     != std::string::npos
   );
}

void
VerifyLayoutItems(
  fs::path const&                     package,
  std::string const&                  package_id,
  tablet::PackageLayoutJson const&    layout,
  std::map<std::string, std::size_t>& listed
) {
   for (auto const& item : layout.content_) {
      auto const& rel = item.path_;
      REQUIRE(++listed[rel] == 1);
      REQUIRE(
        (rel.starts_with("simattachments/alexhome/efb_tablet_" + package_id + "/")
         || rel.ends_with("/config/attached_objects.cfg") || rel == "en-us.locpak"
         || rel == "updatefrequencypresets/vfrnav_tablet.xml")
      );
      VerifyOverlay(package, rel, package_id);
      // Query the Win32 size directly: MSVC's std::filesystem::file_size uses a bitmask that
      // clang-analyzer flags as an out-of-range enum cast in this SDK/STL combination.
      WIN32_FILE_ATTRIBUTE_DATA data{};
      REQUIRE(GetFileAttributesExW((package / rel).c_str(), GetFileExInfoStandard, &data));
      auto const file_size = (static_cast<std::uint64_t>(data.nFileSizeHigh) << 32)
                             | static_cast<std::uint64_t>(data.nFileSizeLow);
      REQUIRE(file_size == item.size_);
      ULARGE_INTEGER ft{};
      ft.LowPart  = data.ftLastWriteTime.dwLowDateTime;
      ft.HighPart = data.ftLastWriteTime.dwHighDateTime;
      REQUIRE(ft.QuadPart == item.date_);
   }
}

void
VerifyPackageOwnership(
  fs::path const&                           package,
  std::map<std::string, std::size_t> const& listed,
  std::map<std::string, std::string>&       assets,
  fs::path const&                           rig_relative
) {
   auto files = Snapshot(package);
   REQUIRE(files.size() == listed.size() + 3);
   REQUIRE(files.contains("en-US.locPak"));
   auto owner = js::Parse<tablet::PackageOwnerJson>(Read(package / "alexhome-efb-owner.json"));
   REQUIRE((owner.schema_ == 3 && owner.source_files_ && !owner.source_files_->empty()));
   REQUIRE(owner.files_.size() == files.size() - 1);
   auto preset_path = "UpdateFrequencyPresets/VFRNAV_Tablet.xml";
   REQUIRE(listed.contains("updatefrequencypresets/vfrnav_tablet.xml"));
   REQUIRE(
     Read(package / preset_path)
       .find("<SizeOnScreenForMaxUpdateFrequency>0</SizeOnScreenForMaxUpdateFrequency>")
     != std::string::npos
   );
   assets.emplace(preset_path, Read(package / preset_path));
   assets.emplace("en-US.locPak", Read(package / "en-US.locPak"));
   REQUIRE(owner.generator_files_.has_value());
   auto const& generator_files = *owner.generator_files_;
   REQUIRE(generator_files.size() == assets.size());
   for (auto const& [name, bytes] : assets) {
      static_cast<void>(bytes);
      auto path  = name == preset_path || name == "en-US.locPak"
                     ? name
                     : (rig_relative / name).generic_string();
      auto lower = path;
      std::ranges::transform(lower, lower.begin(), [](unsigned char ch) {
         return static_cast<char>(std::tolower(ch));
      });
      REQUIRE(listed.contains(lower));
      auto generator = std::ranges::find_if(generator_files, [&](auto const& entry) {
         return entry.path_ == path;
      });
      auto owned     = std::ranges::find_if(owner.files_, [&](auto const& entry) {
         return entry.path_ == path;
      });
      REQUIRE((generator != generator_files.end() && owned != owner.files_.end()));
      REQUIRE(generator->hash_ == owned->hash_);
      REQUIRE(!generator->hash_.empty());
   }
   for (auto const& entry : *owner.source_files_) {
      REQUIRE(!entry.hash_.empty());
      REQUIRE(!entry.path_.starts_with("SimAttachments/Alexhome/EFB_Tablet/"));
   }
}

void
VerifyPackages(fs::path const& output) {
   for (auto const& package : fs::directory_iterator{output}) {
      auto package_id{
        package.path().filename().string().substr(std::string{"alexhome-efb-"}.size())
      };
      auto rig_relative = fs::path{"SimAttachments"} / "Alexhome" / ("EFB_Tablet_" + package_id);
      auto rig          = package.path() / rig_relative;
      auto model        = Read(rig / "model" / "model.xml");
      REQUIRE(
        (model.find("Compiled=\"True\"") != std::string::npos
         && model.find("CompileBehaviors") == std::string::npos)
      );
      REQUIRE(model.find("model.behavior.xml") != std::string::npos);
      REQUIRE(
        Read(rig / "model" / "rig.gltf").find("\"VFRNAV_ANIM_NATIVE_TABLET\"") != std::string::npos
      );
      REQUIRE(
        Read(rig / "model" / "model.behavior.xml")
          .find("(L:VFRNAV_EFB_HIDDEN, Number) 0 != (L:VFRNAV_EFB_MODE, Number) 0 != or if{")
        == std::string::npos
      );
      auto assets = Snapshot(rig);
      REQUIRE(assets.size() == 11);
      REQUIRE(
        assets.at("config/attached_objects.cfg")
          .find("SimAttachments\\Alexhome\\EFB_Tablet_" + package_id + "\\edit")
        != std::string::npos
      );
      REQUIRE(
        assets.at("input/action.actiondb")
          .find("SimAttachments\\Alexhome\\EFB_Tablet_" + package_id)
        != std::string::npos
      );
      for (auto const& name :
           {"attachment.cfg",
            "config/attached_objects.cfg",
            "input/action.actiondb",
            "model/model.xml",
            "model/model.behavior.xml",
            "model/model.actiondb",
            "model/rig.gltf",
            "model/rig.bin"}) {
         REQUIRE((assets.contains(name) && !assets.at(name).empty()));
      }
      auto manifest =
        js::Parse<tablet::PackageManifestJson>(Read(package.path() / "manifest.json"));
      REQUIRE(manifest.dependencies_.empty());
      auto layout = js::Parse<tablet::PackageLayoutJson>(Read(package.path() / "layout.json"));
      std::map<std::string, std::size_t> listed;
      VerifyLayoutItems(package.path(), package_id, layout, listed);
      VerifyPackageOwnership(package.path(), listed, assets, rig_relative);
   }
}

void
VerifyPackageScenario(FleetScenarioContext& ctx) {
   auto& paths          = ctx.paths_;
   auto& source         = ctx.source_;
   auto& direct_cfg     = ctx.direct_cfg_;
   auto& direct_id      = ctx.direct_id_;
   auto& nested_id      = ctx.nested_id_;
   auto& shared         = ctx.shared_;
   auto& version        = ctx.version_;
   ctx.direct_package_  = paths.output_ / ("alexhome-efb-" + direct_id);
   ctx.nested_package_  = paths.output_ / ("alexhome-efb-" + nested_id);
   auto& direct_package = ctx.direct_package_;
   auto& nested_package = ctx.nested_package_;

   ctx.direct_output_  = direct_package / direct_cfg.lexically_relative(source);
   auto& direct_output = ctx.direct_output_;
   auto  text          = Read(direct_output);
   REQUIRE((text.starts_with(version) && text.find("[SIM_ATTACHMENT.0]") != std::string::npos));
   REQUIRE(text.find(std::string{"\x01", 1}) == std::string::npos);
   REQUIRE(
     text.find(
       "attachment=\"SimAttachments\\Alexhome\\EFB_Tablet_" + direct_id + "\\model\\model.xml\""
     )
     != std::string::npos
   );
   REQUIRE(
     text.find("  [SiM_Attachment.7] ; preserved mixed header\r\nalias = original ; retain me")
     != std::string::npos
   );
   REQUIRE(
     (text.find("Instruments\\Tablet") == std::string::npos
      && text.find("Alexhome_EFB_Tablet_" + direct_id) != std::string::npos)
   );
   REQUIRE(text.find("attach_to_node = \"TABLET_MOUNT\"") != std::string::npos);
   REQUIRE(text.find("attach_offset = 0.1, -0.15, -0.9") != std::string::npos);
   REQUIRE(!fs::exists(
     direct_package / "SimObjects" / "Airplanes" / "DirectPlane" / "inputs" / "keyboard.xml"
   ));
   REQUIRE(!fs::exists(
     direct_package / "SimObjects" / "Airplanes" / "DirectPlane" / "presets" / "Maker" / "Main"
     / "input" / "action.actiondb"
   ));
   auto const shared_output =
     nested_package / (shared / "config" / "attached_objects.cfg").lexically_relative(source);
   auto shared_text = Read(shared_output);
   REQUIRE(
     shared_text.find(
       "attachment=\"SimAttachments\\Alexhome\\EFB_Tablet_" + nested_id + "\\model\\model.xml\""
     )
     != std::string::npos
   );
   REQUIRE(shared_text.find("attach_to_node = \"TABLET_MOUNT\"") != std::string::npos);
   REQUIRE(shared_text.find("attach_offset = 0.4, 0.15, -0.6") != std::string::npos);
   REQUIRE(shared_text.find("[OTHER] ; preserved\r\nvalue = 7") != std::string::npos);
   REQUIRE(!fs::exists(
     nested_package / "SimObjects" / "Airplanes" / "NestedPlane" / "attachments" / "alexhome_efb"
   ));
   REQUIRE(!fs::exists(paths.output_ / "alexhome-efb-tablet-core"));
   VerifyPackages(paths.output_);
   // A protected cfg becoming readable is a legitimate source change; refresh once before no-op
   // checks.
}

void
RunMigrationScenario(FleetScenarioContext& ctx) {
   auto& paths          = ctx.paths_;
   auto& selected       = ctx.selected_;
   auto& direct_package = ctx.direct_package_;
   auto& nested_package = ctx.nested_package_;
   auto  refresh        = Manage(paths, "standard", "apply", selected);
   REQUIRE(refresh.generated_ == 1);
   auto no_op = Manage(paths, "standard", "apply", selected);
   REQUIRE((no_op.generated_ == 0 && !no_op.restart_required_));
   auto old_generator =
     js::Parse<tablet::PackageOwnerJson>(Read(direct_package / "alexhome-efb-owner.json"));
   old_generator.generator_files_.reset();
   Write(direct_package / "alexhome-efb-owner.json", js::Stringify(old_generator));
   REQUIRE(Manage(paths, "standard", "scan").outdated_ == 1);
   REQUIRE(Manage(paths, "standard", "apply", selected).generated_ == 1);
   auto changed_generator =
     js::Parse<tablet::PackageOwnerJson>(Read(direct_package / "alexhome-efb-owner.json"));
   REQUIRE(changed_generator.generator_files_.has_value());
   auto& changed_files = *changed_generator.generator_files_;
   REQUIRE(!changed_files.empty());
   changed_files.at(0).hash_ = "obsolete generator hash";
   Write(direct_package / "alexhome-efb-owner.json", js::Stringify(changed_generator));
   REQUIRE(Manage(paths, "standard", "scan").outdated_ == 1);
   REQUIRE(Manage(paths, "standard", "apply", selected).generated_ == 1);
   // Existing owned packages from the per-aircraft shortcut model must shed their profiles on
   // Apply.
   auto old_marker =
     js::Parse<tablet::PackageOwnerJson>(Read(nested_package / "alexhome-efb-owner.json"));
   auto const& old_file         = old_marker.files_.at(0);
   auto        old_hash         = old_file.hash_;
   auto        profile_relative = "SimObjects/Airplanes/NestedPlane/inputs/keyboard.xml";
   Write(nested_package / profile_relative, Read(nested_package / fs::path{old_file.path_}));
   tablet::PackageFileJson profile;
   profile.path_ = profile_relative;
   profile.hash_ = old_hash;
   old_marker.files_.push_back(std::move(profile));
   Write(nested_package / "alexhome-efb-owner.json", js::Stringify(old_marker));
   auto old_scan = Manage(paths, "standard", "scan");
   REQUIRE(old_scan.outdated_ == 1);
   auto migrated = Manage(paths, "standard", "apply", selected);
   REQUIRE((migrated.generated_ == 1 && !fs::exists(nested_package / profile_relative)));
}

void
RunDeepScenario(FleetScenarioContext& ctx) {
   auto& paths           = ctx.paths_;
   auto& source          = ctx.source_;
   auto& direct_cfg      = ctx.direct_cfg_;
   auto& selected        = ctx.selected_;
   auto& direct_package  = ctx.direct_package_;
   auto& direct_output   = ctx.direct_output_;
   auto& direct_id       = ctx.direct_id_;
   auto& stock           = ctx.stock_;
   auto& binary          = ctx.binary_;
   auto& original_binary = ctx.original_binary_;
   fs::create_directories(paths.projection_);
   fs::copy(source, paths.projection_, fs::copy_options::recursive);
   for (auto const& package : fs::directory_iterator{paths.output_}) {
      fs::copy(
        package.path() / "SimObjects",
        paths.projection_ / "SimObjects",
        fs::copy_options::recursive | fs::copy_options::overwrite_existing
      );
   }
   auto deep = Manage(paths, "deep", "scan");
   if (deep.patched_ != 3 || deep.outdated_) {
      std::cerr << js::Stringify(deep) << "\n";
   }
   REQUIRE((deep.patched_ == 3 && deep.outdated_ == 0));
   auto keyboard_conflict = paths.community_ / "foreign-keyboard";
   Write(
     keyboard_conflict / "SimObjects" / "Airplanes" / "DirectPlane" / "inputs" / "keyboard.xml",
     "conflicting keyboard"
   );
   auto conflict_scan = Manage(paths, "deep", "scan");
   REQUIRE((conflict_scan.foreign_ == 0 && conflict_scan.patched_ == 3));
   fs::remove_all(keyboard_conflict);
   Write(direct_cfg, Read(direct_cfg) + "; stock simulator update\r\n");
   auto changed = Manage(paths, "standard", "scan");
   REQUIRE(changed.outdated_ == 1);
   auto update = Manage(paths, "standard", "apply", selected);
   REQUIRE(
     (update.generated_ == 1
      && Read(direct_output).find("stock simulator update") != std::string::npos)
   );
   stock  = Snapshot(source);
   binary = direct_package / "SimAttachments" / "Alexhome" / ("EFB_Tablet_" + direct_id) / "model"
            / "rig.bin";
   original_binary = Read(binary);
   Write(binary, original_binary + "modified");
   REQUIRE(Manage(paths, "standard", "scan").foreign_ == 1);
   bool rig_refused = false;
   try {
      Manage(paths, "standard", "apply", selected);
   } catch (...) {
      rig_refused = true;
   }
   REQUIRE((rig_refused && Read(binary) == original_binary + "modified"));
}

void
RunRecoveryScenario(FleetScenarioContext& ctx) {
   auto& paths           = ctx.paths_;
   auto& source          = ctx.source_;
   auto& selected        = ctx.selected_;
   auto& direct_package  = ctx.direct_package_;
   auto& direct_output   = ctx.direct_output_;
   auto& direct_id       = ctx.direct_id_;
   auto& binary          = ctx.binary_;
   auto& original_binary = ctx.original_binary_;
   auto& owned           = ctx.owned_;
   auto  rig_removal     = Manage(paths, "standard", "remove");
   REQUIRE((rig_removal.removed_ == 2 && fs::exists(binary)));
   Write(binary, original_binary);
   REQUIRE(Manage(paths, "standard", "apply", selected).generated_ == 2);
   owned = Read(direct_output);
   Write(direct_output, owned + "modified");
   auto modified = Manage(paths, "standard", "scan");
   REQUIRE(modified.foreign_ == 1);
   bool refused = false;
   try {
      Manage(paths, "standard", "apply", selected);
   } catch (...) {
      refused = true;
   }
   REQUIRE((refused && Read(direct_output) == owned + "modified"));
   auto removal = Manage(paths, "standard", "remove");
   REQUIRE((removal.removed_ == 2 && fs::exists(direct_package)));
   Write(direct_output, owned);
   auto removed = Manage(paths, "standard", "remove");
   REQUIRE((removed.removed_ == 1 && !fs::exists(direct_package)));
   auto again = Manage(paths, "standard", "apply", selected);
   REQUIRE(again.generated_ == 3);
   auto unsafe_panel = source / "SimAttachments" / "Instruments" / "Tablet" / "panel" / "panel.cfg";
   Write(unsafe_panel, "[EFB]\r\n[VCockpit01]\r\n");
   auto unsafe = Manage(paths, "standard", "scan");
   REQUIRE(unsafe.unsupported_ == 2);
   fs::remove(unsafe_panel);
   fs::remove(unsafe_panel.parent_path());
   bool unknown = false;
   try {
      Manage(paths, "standard", "apply", {"unknown-aircraft"});
   } catch (...) {
      unknown = true;
   }
   REQUIRE(unknown);
   auto fewer = selected;
   std::erase(fewer, direct_id);
   auto unchecked = Manage(paths, "standard", "apply", fewer);
   REQUIRE((unchecked.removed_ == 1 && !fs::exists(direct_package)));
}

void
RunFinalScenario(FleetScenarioContext& ctx) {
   auto& paths          = ctx.paths_;
   auto& source         = ctx.source_;
   auto& direct_cfg     = ctx.direct_cfg_;
   auto& selected       = ctx.selected_;
   auto& nested_package = ctx.nested_package_;
   auto& stock          = ctx.stock_;
   auto  long_paths     = paths;
   long_paths.output_   = ctx.root_ / std::string(LONG_PATH_SEGMENT_A_LENGTH, 'a')
                          / std::string(LONG_PATH_SEGMENT_B_LENGTH, 'b');
   auto long_apply      = Manage(long_paths, "standard", "apply", {selected.front()});
   REQUIRE(long_apply.generated_ == 1);
   REQUIRE(long_apply.community_ == long_paths.output_.string());
   auto long_scan = Manage(long_paths, "standard", "scan");
   REQUIRE(
     std::ranges::count_if(
       long_scan.aircraft_,
       [](auto const& aircraft) {
          return aircraft.status_ == "patched";
       }
     )
     == 1
   );
   REQUIRE(Manage(long_paths, "standard", "apply", {selected.front()}).generated_ == 0);
   REQUIRE(Manage(long_paths, "standard", "remove").removed_ == 1);
   auto foreign = paths.community_ / "foreign-patch" / direct_cfg.lexically_relative(source);
   Write(foreign, Read(direct_cfg));
   auto foreign_scan = Manage(paths, "standard", "scan");
   REQUIRE(foreign_scan.foreign_ >= 1);
   auto legacy = paths.output_ / "alexhome-efb-tablet-core";
   auto marker =
     js::Parse<tablet::PackageOwnerJson>(Read(nested_package / "alexhome-efb-owner.json"));
   auto const& first       = marker.files_.at(0);
   auto        legacy_hash = first.hash_;
   Write(legacy / "test.txt", Read(nested_package / fs::path{first.path_}));
   Write(
     legacy / "alexhome-efb-owner.json",
     js::Stringify(
       tablet::PackageOwnerJson{
         .owner_   = "alexhome.efb-fleet",
         .schema_  = 2,
         .package_ = "alexhome-efb-tablet-core",
         .files_   = {{.path_ = "test.txt", .hash_ = legacy_hash}}
       }
     )
   );
   auto final_remove = Manage(paths, "standard", "remove");
   REQUIRE((final_remove.removed_ == 3 && !fs::exists(legacy) && fs::exists(foreign)));
   REQUIRE(Snapshot(source) == stock);
   REQUIRE(!fs::exists(paths.community_ / "alexhome-msfs2024-vfrnav"));
}

struct FleetFixturePaths {
   tablet::Paths paths_;
   fs::path      source_;
   fs::path      direct_;
   fs::path      nested_;
   fs::path      protected_plane_;
   std::string   version_;
   fs::path      direct_cfg_;
   std::string   tablet_;
   fs::path      nested_cfg_;
   std::string   nested_text_;
   fs::path      shared_;
   fs::path      protected_cfg_;
};

FleetFixturePaths
BuildFleetFixture(fs::path const& root) {
   FleetFixturePaths f;
   f.paths_ = tablet::Paths{
     .community_  = root / "Community",
     .projection_ = root / "VFS",
     .output_     = root / "output",
     .containers_ = {}
   };
   fs::create_directories(f.paths_.community_);
   f.source_          = f.paths_.community_ / "fixture-source";
   f.direct_          = f.source_ / "SimObjects" / "Airplanes" / "DirectPlane";
   f.nested_          = f.source_ / "SimObjects" / "Airplanes" / "NestedPlane";
   f.protected_plane_ = f.source_ / "SimObjects" / "Airplanes" / "Protected_Plane";
   f.version_         = "[VERSION] ; keep version header\r\nmajor = 1\r\nminor = 0\r\n\r\n";
   for (auto const& plane : {f.direct_, f.nested_, f.protected_plane_}) {
      Write(
        plane / "presets" / "Maker" / "Main" / "config" / "aircraft.cfg",
        "[VERSION]\r\nmajor=1\r\n[FLTSIM.0]\r\nisuserselectable=1\r\nui_manufacturer="
        "Example\r\nui_type=Aircraft\r\n"
      );
      Write(
        plane / "common" / "config" / "cameras.cfg",
        "[VIEWS]\r\neyepoint=0,0,0\r\n"
        "[CAMERADEFINITION.0]\r\nTitle=Pilot\r\nInitialXyz=-0.476,1.444,5.618\r\n"
      );
   }
   f.direct_cfg_ = f.direct_ / "presets" / "Maker" / "Main" / "config" / "attached_objects.cfg";
   f.tablet_     = "attachment=\"SimAttachments\\Instruments\\Tablet\\model\\tablet.xml\"\r\n";
   Write(
     f.source_ / "SimAttachments" / "Instruments" / "Tablet" / "model" / "tablet.xml", "<Model/>"
   );
   Write(f.source_ / "SimAttachments" / "Objects" / "Other" / "model" / "model.xml", "<Model/>");
   Write(
     f.direct_cfg_,
     f.version_ + "[SIM_ATTACHMENT.0]\r\n" + f.tablet_
       + "attach_to_node = \"TABLET_MOUNT\"\r\nattach_offset = 0.1, 0.2, 0.3\r\n  "
         "[SiM_Attachment.7] ; preserved mixed header\r\nalias = original ; retain "
         "me\r\nattachment=\"SimAttachments\\Objects\\Other\\model\\model.xml\"\r\n"
   );
   Write(f.direct_ / "presets" / "Maker" / "Main" / "input" / "action.actiondb", "existing action");
   Write(f.direct_ / "inputs" / "keyboard.xml", "existing keyboard");
   Write(
     f.direct_ / "presets" / "Maker" / "Hidden" / "config" / "aircraft.cfg",
     "[FLTSIM.0]\r\nisuserselectable=0\r\n"
   );
   f.nested_cfg_  = f.nested_ / "presets" / "Maker" / "Main" / "config" / "attached_objects.cfg";
   f.nested_text_ = f.version_
                    + "[SIM_ATTACHMENT.2]\r\nattachment_root="
                      "\"SimObjects\\Airplanes\\NestedPlane\\attachments\\Maker\\Interior\"\r"
                      "\nattachment_file=\"model\\model.xml\"\r\n";
   Write(f.nested_cfg_, f.nested_text_);
   Write(
     f.nested_ / "presets" / "Maker" / "Second" / "config" / "aircraft.cfg",
     "[FLTSIM.0]\r\nisuserselectable=1\r\n"
   );
   Write(
     f.nested_ / "presets" / "Maker" / "Second" / "config" / "attached_objects.cfg", f.nested_text_
   );
   f.shared_ = f.nested_ / "attachments" / "Maker" / "Interior";
   Write(f.shared_ / "model" / "model.xml", "<Model/>");
   Write(
     f.shared_ / "config" / "attached_objects.cfg",
     f.version_ + "[SIM_ATTACHMENT.9]\r\n" + f.tablet_
       + "attach_to_node = \"TABLET_MOUNT\"\r\nattach_offset = 0.4, 0.5, 0.6\r\n[OTHER] ; "
         "preserved\r\nvalue = 7\r\n"
   );
   Write(
     f.protected_plane_ / "presets" / "Maker" / "Main" / "config" / "attached_objects.cfg",
     f.version_
   );
   f.protected_cfg_ = f.protected_plane_ / "presets" / "Maker" / "Main" / "config" / "aircraft.cfg";
   return f;
}

void
PopulateScenarioFromFixture(FleetScenarioContext& ctx, FleetFixturePaths const& f) {
   ctx.paths_           = f.paths_;
   ctx.source_          = f.source_;
   ctx.direct_          = f.direct_;
   ctx.nested_          = f.nested_;
   ctx.protected_plane_ = f.protected_plane_;
   ctx.version_         = f.version_;
   ctx.direct_cfg_      = f.direct_cfg_;
   ctx.tablet_          = f.tablet_;
   ctx.nested_cfg_      = f.nested_cfg_;
   ctx.nested_text_     = f.nested_text_;
   ctx.shared_          = f.shared_;
   ctx.protected_cfg_   = f.protected_cfg_;
}

std::pair<std::vector<std::string>, std::pair<std::string, std::string>>
ScanFixture(tablet::Paths const& paths) {
   auto scan = Manage(paths, "standard", "scan");
   REQUIRE((scan.available_ == 3 && !scan.restart_required_ && !fs::exists(paths.output_)));
   std::vector<std::string> selected;
   std::string              direct_id;
   std::string              nested_id;
   for (auto const& plane : scan.aircraft_) {
      selected.push_back(plane.id_);
      if (plane.container_.ends_with("DirectPlane")) {
         direct_id = plane.id_;
         REQUIRE((plane.efb_ == "direct" && plane.preset_count_ == 1));
      }
      if (plane.container_.ends_with("NestedPlane")) {
         nested_id = plane.id_;
         REQUIRE((plane.efb_ == "nested" && plane.preset_count_ == 2));
      }
      if (plane.container_.ends_with("Protected_Plane")) {
         REQUIRE((plane.name_ == "Protected Plane" && !plane.warnings_.empty()));
      }
   }
   return {selected, {direct_id, nested_id}};
}

void
TabletFleetTest6() {
   FleetScenarioContext ctx;
   FleetTestDirectory   directory;
   ctx.root_          = directory.Path();
   auto const fixture = BuildFleetFixture(ctx.root_);
   PopulateScenarioFromFixture(ctx, fixture);
   auto const stock = Snapshot(fixture.source_);
   ctx.stock_       = stock;
   HANDLE locked    = CreateFileW(
     fixture.protected_cfg_.c_str(),
     GENERIC_READ,
     0,
     nullptr,
     OPEN_EXISTING,
     FILE_ATTRIBUTE_NORMAL,
     nullptr
   );
   REQUIRE(locked != INVALID_HANDLE_VALUE);
   std::unique_ptr<void, decltype(&CloseHandle)> locked_file{locked, &CloseHandle};
   auto const [selected, ids] = ScanFixture(fixture.paths_);
   REQUIRE(!fs::exists(fixture.paths_.community_ / "alexhome-msfs2024-vfrnav"));
   ctx.selected_  = selected;
   ctx.direct_id_ = ids.first;
   ctx.nested_id_ = ids.second;
   ctx.applied_   = Manage(fixture.paths_, "standard", "apply", selected);
   locked_file.reset();
   REQUIRE(
     (ctx.applied_.generated_ == 3 && ctx.applied_.patched_ == 3 && ctx.applied_.restart_required_)
   );
   RunInventoryScenario(ctx);
   RunRemovalScenario(ctx);
   VerifyPackageScenario(ctx);
   RunMigrationScenario(ctx);
   RunDeepScenario(ctx);
   RunRecoveryScenario(ctx);
   RunFinalScenario(ctx);
}
}  // namespace

test_support::Registrar<&TabletFleetTest6> const TABLET_FLEET_TEST_6_REGISTRAR{
  "server/tests/TabletFleetTest.cpp",
  606,
  "Fleet transactions preserve stock, ownership and compiled rig resources",
  "[fleet][transactions]"
};
