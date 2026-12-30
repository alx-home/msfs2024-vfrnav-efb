/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright (c) 2026 Alexandre GARCIN
 */

#pragma once

#include <catch2/catch_test_macros.hpp>

#include <cstddef>
#include <exception>

namespace test_support {

/** @brief Registers a Catch2 test case without expanding the TEST_CASE macro in the source. */
template <void (*TEST)()>
class Registrar {
public:
   /** @brief Registers a Catch2 test case, terminating if its static invoker cannot be
    * allocated. */
   Registrar(char const* file, std::size_t line, char const* name, char const* tags) noexcept try {
      static Catch::AutoReg const REGISTRAR{
        Catch::makeTestInvoker(TEST),
        Catch::SourceLineInfo{file, line},
        Catch::StringRef(),
        Catch::NameAndTags{name, tags}
      };
   } catch (...) {
      std::terminate();
   }
};

/** Creates a Catch2 section without expanding the SECTION macro in the source. */
class Section {
public:
   /** @brief Creates a Catch2 section without expanding the SECTION macro in the source. */
   Section(char const* name, char const* file, std::size_t line)
      : section_{Catch::SourceLineInfo{file, line}, name} {}

   /** @brief Reports whether the section was entered. */
   explicit operator bool() const { return static_cast<bool>(section_); }

private:
   Catch::Section section_;
};

}  // namespace test_support
