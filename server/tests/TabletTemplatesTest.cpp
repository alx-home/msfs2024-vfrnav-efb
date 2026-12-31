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

#include "../Tablet/Templates.h"
#include "../Tablet/VfsWatcher.h"
#include <json/json.h>
#include "../Tablet/FleetError.h"

#include <catch2/catch_message.hpp>
#include <catch2/catch_test_macros.hpp>
#include <catch2/matchers/catch_matchers.hpp>
#include <catch2/matchers/catch_matchers_exception.hpp>
#include "TestRegistration.h"

#include <stdexcept>

namespace {
constexpr int CONTROL_CHARACTER_LIMIT{0x20};
}

/** @brief Exercise template replacement without touching aircraft or simulator files. */
namespace {
void
TabletTemplatesTest1() {
   using tablet::Templates;

   if (
     test_support::Section const section{
       "replacement preserves literals and is single-pass",
       "server/tests/TabletTemplatesTest.cpp",
       33
     }
   ) {
      {
         INFO("Empty templates must remain empty");
         REQUIRE(Templates::Replace("", {}).empty());
      }
      {
         INFO("Line endings must be preserved");
         REQUIRE(Templates::Replace("plain\r\n", {}) == "plain\r\n");
      }
      {
         INFO("Repeated markers must receive the same replacement");
         REQUIRE(Templates::Replace("@VALUE@/@VALUE@", {{"VALUE", "text"}}) == "text/text");
      }
      {
         INFO("Replacement values must not be interpreted recursively");
         REQUIRE(
           Templates::Replace("@FIRST@ @SECOND@", {{"FIRST", "@SECOND@"}, {"SECOND", "done"}})
           == "@SECOND@ done"
         );
      }
      {
         INFO("Ordinary at signs must be preserved");
         REQUIRE(
           Templates::Replace("mail@example.com @lower@ @", {}) == "mail@example.com @lower@ @"
         );
      }
      {
         INFO("Empty replacement values must be supported");
         REQUIRE(Templates::Replace("@EMPTY@", {{"EMPTY", ""}}).empty());
      }
   }
}
}  // namespace

test_support::Registrar<&TabletTemplatesTest1> const TABLET_TEMPLATES_TEST1_REGISTRAR{
  "server/tests/TabletTemplatesTest.cpp",
  29,
  "Tablet templates replace markers faithfully",
  "[tablet][templates]"
};

namespace {
void
TabletTemplatesTest2() {
   using tablet::Templates;

   if (
     test_support::Section const section{
       "diagnostics preserve escaped values", "server/tests/TabletTemplatesTest.cpp", 75
     }
   ) {
      auto name = std::string{R"(Aircraft "A"\test)"};
      for (int c = 0; c < CONTROL_CHARACTER_LIMIT; ++c) {
         name.push_back(static_cast<char>(c));
      }
      auto const message = tablet::FleetMessage::MakeWithName(
        tablet::FleetMessage::Code::CANNOT_INSPECT_MANIFEST, name, "read \"failed\""
      );
      REQUIRE(message.starts_with("FLEET_MSG:"));
      auto const payload = js::Parse<tablet::FleetDiagnostic>(message.substr(10));
      CHECK(payload.name_.value_or("<missing>") == name);
      CHECK(payload.error_.value_or("<missing>") == "read \"failed\"");
      CHECK(payload.code_ == "cannotInspectManifest");
      CHECK_FALSE(payload.path_);

      auto const error = tablet::FleetError{tablet::VfsStatus{
        .available_ = false, .state_ = tablet::VfsState::ACCESS_ERROR, .detail_ = name
      }};
      auto const text  = std::string{error.what()};
      REQUIRE(text.starts_with("VFS_STATUS:"));
      auto const status = js::Parse<tablet::VfsStatusJson>(text.substr(11));
      CHECK_FALSE(status.available_);
      CHECK(status.state_ == static_cast<int>(tablet::VfsState::ACCESS_ERROR));
      CHECK(status.detail_ == name);
   }
   if (
     test_support::Section const section{
       "missing markers are rejected", "server/tests/TabletTemplatesTest.cpp", 100
     }
   ) {
      REQUIRE_THROWS_MATCHES(
        Templates::Replace("@MISSING@", {}),
        tablet::FleetError,
        Catch::Matchers::Message(
          R"(FLEET_ERR:{"name":"MISSING","code":"missingTemplateReplacement"})"
        )
      );
      REQUIRE_THROWS_MATCHES(
        Templates::Replace("no marker", {{"UNUSED", "value"}}),
        tablet::FleetError,
        Catch::Matchers::Message(
          R"(FLEET_ERR:{"name":"UNUSED","code":"unusedTemplateReplacement"})"
        )
      );
   }
   if (
     test_support::Section const section{
       "ambiguous or invalid keys are rejected", "server/tests/TabletTemplatesTest.cpp", 116
     }
   ) {
      REQUIRE_THROWS_MATCHES(
        Templates::Replace("@VALUE@", {{"VALUE", "one"}, {"VALUE", "two"}}),
        tablet::FleetError,
        Catch::Matchers::Message(
          R"(FLEET_ERR:{"name":"VALUE","code":"invalidTemplateReplacement"})"
        )
      );
      REQUIRE_THROWS_MATCHES(
        Templates::Replace("@VALUE@", {{"value", "invalid"}}),
        tablet::FleetError,
        Catch::Matchers::Message(
          R"(FLEET_ERR:{"name":"value","code":"invalidTemplateReplacement"})"
        )
      );
   }
   if (
     test_support::Section const section{
       "unknown embedded templates are rejected", "server/tests/TabletTemplatesTest.cpp", 132
     }
   ) {
      REQUIRE_THROWS_AS(Templates::Load("missing/template"), std::invalid_argument);
   }
}
}  // namespace

test_support::Registrar<&TabletTemplatesTest2> const TABLET_TEMPLATES_TEST2_REGISTRAR{
  "server/tests/TabletTemplatesTest.cpp",
  65,
  "Tablet templates report invalid input",
  "[tablet][templates]"
};

namespace {
void
TabletTemplatesTest3() {
   {
      INFO("Known embedded templates must be readable");
      REQUIRE(!tablet::Templates::Load("rig/model.xml").empty());
   }
}
}  // namespace

test_support::Registrar<&TabletTemplatesTest3> const TABLET_TEMPLATES_TEST3_REGISTRAR{
  "server/tests/TabletTemplatesTest.cpp",
  130,
  "Known tablet templates are embedded",
  "[tablet][templates]"
};
