/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright (c) 2026 Alexandre GARCIN
 */

#include "../Tablet/Fleet/Package.h"

#include "TestRegistration.h"
#include <catch2/catch_test_macros.hpp>
#include <regex>

namespace {
void
CheckCompiledRigResources() {
   auto const& resources{tablet::Package::CompiledRig()};

   {
      INFO("Expected 12 SDK-compiled tablet resources and update preset");
      REQUIRE(resources.size() == 13);
   }

   for (auto const& [path, bytes] : resources) {
      {
         INFO("Compiled tablet resource: " << path);
         REQUIRE_FALSE(bytes.empty());
      }
   }

   {
      INFO("Missing compiled tablet localization package");
      REQUIRE(resources.contains("en-US.locPak"));
   }

   {
      INFO("Missing per-frame tablet update preset");
      REQUIRE(
        resources.at("UpdateFrequencyPresets/VFRNAV_Tablet.xml")
          .find("<SizeOnScreenForMaxUpdateFrequency>0</SizeOnScreenForMaxUpdateFrequency>")
        != std::string::npos
      );
   }

   auto const& behavior{
     resources.at("SimAttachments/Alexhome/EFB_Tablet/model/model.behavior.xml")
   };
   std::regex components{R"(<Component\b[^>]*>)"};
   unsigned   scheduled{};
   for (std::sregex_iterator it{behavior.begin(), behavior.end(), components}, end{}; it != end;
        ++it) {
      {
         INFO("SDK discarded a component update-frequency preset: " << it->str());
         REQUIRE(
           it->str().find("UpdateFrequencyPreset=\"VFRNAV_Tablet_EveryFrame\"") != std::string::npos
         );
      }
      ++scheduled;
   }
   {
      INFO("SDK output is missing the final tablet behavior");
      REQUIRE(
        (scheduled == 29 && behavior.find("Frequency=\"60.000000\"") != std::string::npos
         && behavior.find("l23 l23 * l24 l24 * + sqrt sp9") != std::string::npos
         && behavior.find("VFRNAV_INSTANCE_READY") != std::string::npos)
      );
   }

   std::regex handles{
     R"(<MouseRect\b[^>]*HighlightNodeId="VFRNAV_HANDLE_[^"]+"[^>]*>[\s\S]*?</MouseRect>)"
   };
   unsigned captured{};
   for (std::sregex_iterator it{behavior.begin(), behavior.end(), handles}, end{}; it != end;
        ++it) {
      auto handle{it->str()};
      {
         INFO("SDK discarded drag pointer capture: " << handle);
         REQUIRE(
           (handle.find("LockFlagsTemporary=\"LeftSingle\"") != std::string::npos
            && handle.find("DragFlagsLockable=\"LeftDrag\"") != std::string::npos)
         );
      }
      ++captured;
   }
   {
      INFO("Expected pointer capture on all seven tablet drag handles");
      REQUIRE(captured == 7);
   }
}

test_support::Registrar<&CheckCompiledRigResources> const K_COMPILED_RIG_REGISTRAR{
  "server/tests/CompiledRigTest.cpp",
  11,
  "SDK-compiled tablet rig resources are valid",
  "[tablet][compiled-rig]"
};
}  // namespace
