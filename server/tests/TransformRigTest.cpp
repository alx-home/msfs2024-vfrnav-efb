/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright (c) 2026 Alexandre GARCIN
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

#include "TransformRigTestSupport.h"

#include "../Tablet/TransformRig.h"
#include <catch2/catch_session.hpp>

#include <algorithm>
#include <cstddef>
#include <cstdio>
#include <exception>
#include <iostream>
#include <span>

#include "TestRegistration.h"

namespace {
void
TransformRigTest1() {
   transform_rig_test::Run();
}
}  // namespace

test_support::Registrar<&TransformRigTest1> const TRANSFORM_RIG_TEST1_REGISTRAR{
  "server/tests/TransformRigTest.cpp",
  1869,
  "Generated tablet rig preserves procedural-parent invariants",
  "[tablet][transform-rig]"
};

/** Emits the standalone parent source fixture when given its legacy positional arguments. */
int
main(int argc, char** argv) {
   try {
      std::span<char*> const args{argv, static_cast<std::size_t>(std::max(argc, 0))};
      if (args.size() == transform_rig_test::LEGACY_ARG_COUNT) {
         auto       it     = args.begin();
         auto const first  = std::string_view{*++it};
         auto const second = std::string_view{*++it};
         if (!first.starts_with('-') && !second.starts_with('-')) {
            try {
               tablet::TransformRig::Write(
                 std::string{second}, "SimAttachments\\VFRNAV\\TransformRig", first
               );
               std::cout << "Procedural parent source written; SDK/native-child runtime "
                            "verification required.\n";
               return 0;
            } catch (std::exception const& error) {
               static_cast<void>(std::fputs(error.what(), stderr));
               static_cast<void>(std::fputc('\n', stderr));
               return 1;
            }
         }
      }
      Catch::Session session;
      return session.run(argc, argv);
   } catch (std::exception const& error) {
      static_cast<void>(std::fputs(error.what(), stderr));
      static_cast<void>(std::fputc('\n', stderr));
      return 1;
   } catch (...) {
      static_cast<void>(std::fputs("Unexpected transform rig test error\n", stderr));
      return 1;
   }
}
