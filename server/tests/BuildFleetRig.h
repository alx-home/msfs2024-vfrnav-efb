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

#include <json/json.h>
#include <json/exceptions.h>

#include <cstddef>
#include <map>
#include <memory>
#include <string>

/** @brief Map-like container used by the compiled rig source manifest. */
class FleetRigMap {
public:
   /** @brief Key type. */
   using key_type = std::string;
   /** @brief Mapped value type. */
   using mapped_type = std::string;
   /** @brief Underlying map type. */
   using Map = std::map<key_type, mapped_type>;
   /** @brief Constant iterator type. */
   using const_iterator = Map::const_iterator;

   /** @brief Construct an empty map. */
   FleetRigMap() = default;
   /** @brief Copy construct a deep copy of the entries.
    *
    * @param other Source map. */
   FleetRigMap(FleetRigMap const& other)
      : entries_{std::make_unique<Map>(*other.entries_)} {}
   /** @brief Move construct without allocating. */
   FleetRigMap(FleetRigMap&&) noexcept = default;
   /** @brief Copy assign a deep copy of the entries.
    *
    * @param other Source map.
    *
    * @return This map. */
   FleetRigMap& operator=(FleetRigMap const& other) {
      if (this != &other) {
         *entries_ = *other.entries_;
      }

      return *this;
   }
   /** @brief Move assign without allocating. */
   FleetRigMap& operator=(FleetRigMap&&) noexcept = default;
   /** @brief Destroy the map. */
   ~FleetRigMap() = default;

   /** @brief Access or insert an entry.
    *
    * @param key Entry key.
    *
    * @return Entry value. */
   mapped_type& operator[](key_type const& key) { return (*entries_)[key]; }

   /** @brief Find an entry.
    *
    * @param key Entry key.
    *
    * @return Entry iterator. */
   [[nodiscard]] const_iterator find(  // NOLINT(readability-identifier-naming)
     key_type const& key
   ) const {
      return entries_->find(key);
   }

   /** @brief Return the entry count. */
   [[nodiscard]] std::size_t size() const {  // NOLINT(readability-identifier-naming)
      return entries_->size();
   }

   /** @brief Insert an entry.
    *
    * @param key Entry key.
    * @param value Entry value. */
   void emplace(  // NOLINT(readability-identifier-naming)
     key_type    key,
     mapped_type value
   ) {
      entries_->emplace(std::move(key), std::move(value));
   }

   /** @brief Return the first entry. */
   [[nodiscard]] const_iterator begin() const {  // NOLINT(readability-identifier-naming)
      return entries_->begin();
   }

   /** @brief Return one past the last entry. */
   [[nodiscard]] const_iterator end() const {  // NOLINT(readability-identifier-naming)
      return entries_->end();
   }

private:
   std::unique_ptr<Map> entries_{std::make_unique<Map>()};
};

/** @brief Source manifest loaded by the fleet rig source generator. */
struct FleetRigHashes {
   /** @brief SDK version string. */
   std::string sdk_{};
   /** @brief Provenance description. */
   std::string provenance_{};
   /** @brief Source file hashes. */
   FleetRigMap sources_{};
   /** @brief Compiled resource hashes. */
   FleetRigMap compiled_{};

   /** @brief JSON prototype metadata for the manifest. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"sdk", &FleetRigHashes::sdk_},
     js::_{"provenance", &FleetRigHashes::provenance_},
     js::_{"sources", &FleetRigHashes::sources_},
     js::_{"compiled", &FleetRigHashes::compiled_}
   };
};

extern template void js::JsonImpl<FleetRigHashes>(); ///< @brief Explicit central JSON instantiation declaration.
