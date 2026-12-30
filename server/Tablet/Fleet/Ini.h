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

#pragma once

#include "FileSystem.h"
#include "FleetError.h"
#include <string>
#include <vector>
#include <list>
#include <iterator>
#include <set>
#include <algorithm>
#include <cctype>
#include <sstream>
#include <utility>

namespace tablet {
/** @brief Preserve an INI section's header and lines while editing individual keys. */
class Section {
   friend class Planner;
   friend class Ini;
   friend struct IniAccess;

   std::string              name_{};
   std::vector<std::string> lines_{};
   std::string              header_{};

public:
   /** @brief Construct a section while preserving its original header and lines.
    *
    * @param name Normalized section name.
    * @param lines Original section lines.
    * @param header Original section header.
    * @throws std::bad_alloc If the strings or line vector cannot be allocated. */
   Section(std::string name, std::vector<std::string> lines, std::string header) noexcept(false)
      : name_{std::move(name)}
      , lines_{std::move(lines)}
      , header_{std::move(header)} {}

   /** @brief Find a normalized key value without changing the source lines.
    *
    * @param key Normalized key to find.
    *
    * @return Trimmed value, or an empty string if the key is absent.
    * @throws std::bad_alloc If temporary strings cannot be allocated. */
   [[nodiscard]] std::string Get(std::string const& key) const noexcept(false) {
      for (auto const& line : lines_) {
         auto equals{line.find('=')};
         if (
           equals != std::string::npos
           && FileSystem::Lower(FileSystem::Trim(line.substr(0, equals))) == key
         ) {
            auto comment{line.find(';', equals)};
            auto length{comment == std::string::npos ? std::string::npos : comment - equals - 1};

            return FileSystem::Trim(line.substr(equals + 1, length));
         }
      }

      return {};
   }

   /** @brief Replace or append a key while preserving trailing comments.
    *
    * @param key Normalized key to update.
    * @param value Replacement value.
    * @throws std::bad_alloc If temporary strings or lines cannot be allocated. */
   void Set(std::string const& key, std::string const& value) noexcept(false) {
      for (auto& line : lines_) {
         std::size_t equals{};
         if (!LineMatchesKey(line, key, equals)) {
            continue;
         }

         auto start{line.find_first_not_of(" \t", equals + 1)};
         if (start == std::string::npos) {
            start = equals + 1;
         }

         auto const comment{FindInlineComment(line, start)};
         auto const suffix{
           comment == std::string::npos ? std::string{} : " " + line.substr(comment)
         };

         line = line.substr(0, start) + value + suffix;
         return;
      }

      lines_.push_back(key + " = " + value);
   }

   /** @brief Remove all lines defining the requested key.
    *
    * @param key Normalized key to remove.
    * @throws std::bad_alloc If temporary strings cannot be allocated. */
   void Remove(std::string const& key) noexcept(false) {
      std::erase_if(lines_, [&](std::string const& line) {
         std::size_t equals{};
         return LineMatchesKey(line, key, equals);
      });
   }

private:
   /** @brief Report whether a line defines the requested normalized key.
    *
    * @param line Line to inspect.
    * @param key Normalized key to find.
    * @param equals Receives the '=' offset when matched.
    * @return Whether the line defines the key.
    * @throws std::bad_alloc If temporary strings cannot be allocated. */
   static bool LineMatchesKey(
     std::string const& line,
     std::string const& key,
     std::size_t&       equals
   ) noexcept(false) {
      equals = line.find('=');
      return equals != std::string::npos
             && FileSystem::Lower(FileSystem::Trim(line.substr(0, equals))) == key;
   }

   /** @brief Find the first unquoted inline comment delimiter at or after start.
    *
    * @param line Line to scan.
    * @param start Offset where the value begins.
    * @return Offset of the ';' delimiter, or std::string::npos when absent. */
   static std::size_t FindInlineComment(std::string const& line, std::size_t start) noexcept {
      bool quoted{false};
      for (auto i{start}; i < line.size(); ++i) {
         if (line.at(i) == '"') {
            quoted = !quoted;
         } else if (!quoted && line.at(i) == ';') {
            return i;
         }
      }

      return std::string::npos;
   }
};

/** @brief Parse and edit simulator INI files while preserving section order and comments. */
class Ini {
   friend class Planner;
   friend struct IniAccess;

   std::list<Section> sections_{{"", {}, {}}};

public:
   /** @brief Parse an INI document while rejecting malformed or duplicate sections.
    *
    * @param text INI document to parse.
    * @throws FleetError If a section header is malformed or duplicated.
    * @throws std::bad_alloc If parsed section data cannot be allocated. */
   explicit Ini(std::string const& text) noexcept(false) {
      std::istringstream    input{text};
      std::string           line{};
      std::set<std::string> names{};

      while (std::getline(input, line)) {
         if (line.ends_with('\r')) {
            line.pop_back();
         }

         auto trimmed{FileSystem::Trim(line)};
         if (trimmed.starts_with('[')) {
            auto end{trimmed.find(']')};
            if (end == std::string::npos) {
               throw FleetError(FleetError::Code::MALFORMED_INI_SECTION);
            }

            auto name{FileSystem::Lower(trimmed.substr(1, end - 1))};
            if (!names.insert(name).second) {
               throw FleetError(FleetError::Code::DUPLICATE_INI_SECTION, name);
            }

            sections_.emplace_back(std::move(name), std::vector<std::string>{}, line);
         } else if (!sections_.empty()) {
            sections_.back().lines_.push_back(line);
         }
      }
   }

   /** @brief Find or create a section without invalidating references, keeping VERSION first.
    *
    * @param name Normalized section name.
    *
    * @return Reference to the existing or newly created section.
    * @throws std::bad_alloc If section storage cannot be allocated. */
   Section& Get(std::string const& name) noexcept(false) {
      for (auto& section : sections_) {
         if (section.name_ == name) {
            return section;
         }
      }

      auto uppercase{name};

      std::ranges::transform(uppercase, uppercase.begin(), [](unsigned char ch) {
         return static_cast<char>(std::toupper(ch));
      });

      Section created{name, {}, "[" + uppercase + "]"};
      if (name == "version") {
         return *sections_.insert(std::next(sections_.begin()), std::move(created));
      }

      sections_.push_back(std::move(created));
      return sections_.back();
   }

   /** @brief Serialize the edited document with simulator-compatible CRLF endings.
    *
    * @return Serialized INI document.
    * @throws std::bad_alloc If the serialized string cannot be allocated. */
   [[nodiscard]] std::string Text() const noexcept(false) {
      std::string result{};

      for (auto const& section : sections_) {
         if (!section.name_.empty()) {
            result += section.header_ + "\r\n";
         }

         for (auto const& line : section.lines_) {
            result += line + "\r\n";
         }
      }

      return result;
   }
};

/** @brief Access helpers for file-local INI consumers. */
struct IniAccess {
   /** @brief Returns the mutable section list of an INI document. */
   static auto& Sections(Ini& ini) noexcept { return ini.sections_; }
   /** @brief Returns the read-only section list of an INI document. */
   static auto const& Sections(Ini const& ini) noexcept { return ini.sections_; }
   /** @brief Returns the name of an INI section. */
   static std::string const& Name(Section const& section) noexcept { return section.name_; }
};

}  // namespace tablet
