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

#include "Templates.h"
#include "FleetError.h"

#include <algorithm>
#include <map>
#include <set>

namespace tablet {

std::string
Templates::Load(std::string_view name) noexcept(false) {
   auto const bytes{Resource(name)};

   return {
     reinterpret_cast<char const*>(  // NOLINT(cppcoreguidelines-pro-type-reinterpret-cast)
       bytes.data()
     ),
     bytes.size()
   };
}

std::string
Templates::Render(std::string_view name, Replacements replacements) noexcept(false) {
   return Replace(Load(name), replacements);
}

namespace {

bool
IsMarker(std::string_view name) noexcept {
   if (name.empty() || name.front() < 'A' || name.front() > 'Z') {
      return false;
   }

   return std::ranges::all_of(name, [](char character) {
      return (character >= 'A' && character <= 'Z') || (character >= '0' && character <= '9')
             || character == '_';
   });
}

std::map<std::string_view, std::string_view>
CollectValues(Templates::Replacements const& replacements) {
   std::map<std::string_view, std::string_view> values{};
   for (auto const& [name, value] : replacements) {
      if (!IsMarker(name) || !values.emplace(name, value).second) {
         throw FleetError::WithName(FleetError::Code::INVALID_TEMPLATE_REPLACEMENT, name);
      }
   }
   return values;
}

std::string_view
MarkerName(std::string_view text, std::size_t start, std::size_t end) {
   if (end == std::string_view::npos) {
      return {};
   }

   return text.substr(start + 1, end - start - 1);
}

}  // namespace

bool
Templates::IsMarker(std::string_view name) noexcept {
   return ::tablet::IsMarker(name);
}

std::string
Templates::Replace(std::string_view text, Templates::Replacements replacements) noexcept(false) {
   auto const values = CollectValues(replacements);

   std::set<std::string_view> used{};
   std::string                output{};
   std::size_t                cursor{};

   while (cursor < text.size()) {
      auto const start{text.find('@', cursor)};
      if (start == std::string_view::npos) {
         output.append(text.substr(cursor));
         break;
      }

      output.append(text.substr(cursor, start - cursor));

      auto const end{text.find('@', start + 1)};
      auto const name{MarkerName(text, start, end)};
      if (!IsMarker(name)) {
         output += '@';
         cursor = start + 1;
         continue;
      }

      auto const value{values.find(name)};
      if (value == values.end()) {
         throw FleetError::WithName(FleetError::Code::MISSING_TEMPLATE_REPLACEMENT, name);
      }

      output.append(value->second);
      used.insert(name);
      cursor = end + 1;
   }

   for (auto const& [name, value] : values) {
      if (!used.contains(name)) {
         throw FleetError::WithName(FleetError::Code::UNUSED_TEMPLATE_REPLACEMENT, name);
      }
   }

   return output;
}

}  // namespace tablet
