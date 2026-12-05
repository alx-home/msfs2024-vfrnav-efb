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
#include "../Tablet/FleetError.h"

#include <catch2/matchers/catch_matchers_exception.hpp>
#include <catch2/catch_test_macros.hpp>

/** @brief Exercise template replacement without touching aircraft or simulator files. */
TEST_CASE("Tablet templates replace markers faithfully", "[tablet][templates]") {
   using tablet::Templates;

   SECTION("replacement preserves literals and is single-pass") {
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

TEST_CASE("Tablet templates report invalid input", "[tablet][templates]") {
   using tablet::Templates;

   SECTION("missing markers are rejected") {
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
   SECTION("ambiguous or invalid keys are rejected") {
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
   SECTION("unknown embedded templates are rejected") {
      REQUIRE_THROWS_AS(Templates::Load("missing/template"), std::invalid_argument);
   }
}

TEST_CASE("Known tablet templates are embedded", "[tablet][templates]") {
   {
      INFO("Known embedded templates must be readable");
      REQUIRE(!tablet::Templates::Load("rig/model.xml").empty());
   }
}
