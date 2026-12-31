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

#include <filesystem>
#include <json/json.h>
#include <optional>
#include <string>
#include <variant>
#include <vector>

namespace vfrnav::installer {

/**
 * @brief Write the embedded community package into addonPath.
 * @throws std::runtime_error when a directory or file cannot be created.
 */
void InstallCommunity(std::filesystem::path const& addonPath);

}  // namespace vfrnav::installer

namespace vfrnav::installer::detail {

/** JSON representation of one embedded release note entry. */
struct ResourcesReleaseNote {
   /** @brief Release notes version. */
   std::string              version_{};
   /** @brief Release notes date. */
   std::string              date_{};
   /** @brief Release note entries. */
   std::vector<std::string> notes_{};

   /** @brief JSON prototype metadata for release note entries. */
   static constexpr js::Proto PROTOTYPE{js::Proto{
     js::_{"version", &ResourcesReleaseNote::version_},
     js::_{"date", &ResourcesReleaseNote::date_},
     js::_{"notes", &ResourcesReleaseNote::notes_}
   }};
};

/** JSON representation of neutral release notes. */
struct ManifestReleaseNotes {
   /** @brief Neutral release-notes payload. */
   struct Neutral {
      /** @brief Last update timestamp. */
      std::string last_update_{};
      /** @brief Older release history. */
      std::string older_history_{};

      /** @brief JSON prototype metadata for neutral release notes. */
      static constexpr js::Proto PROTOTYPE{js::Proto{
        js::_{"LastUpdate", &Neutral::last_update_},
        js::_{"OlderHistory", &Neutral::older_history_}
      }};
   };
   /** @brief Neutral release notes. */
   Neutral neutral_{};

   /** @brief JSON prototype metadata for release notes. */
   static constexpr js::Proto PROTOTYPE{
     js::Proto{js::_{"neutral", &ManifestReleaseNotes::neutral_}}
   };
};

/** JSON manifest parsed from the embedded EFB release notes. */
struct Manifest {
   /** @brief Package dependencies. */
   std::vector<std::string>   dependencies_{};
   /** @brief Package content type. */
   std::string                content_type_{};
   /** @brief Package title. */
   std::string                title_{};
   /** @brief Package manufacturer. */
   std::string                manufacturer_{};
   /** @brief Package creator. */
   std::string                creator_{};
   /** @brief Optional package version. */
   std::optional<std::string> package_version_{};
   /** @brief Minimum game version. */
   std::string                minimum_game_version_{};
   /** @brief Minimum compatibility version. */
   std::string                minimum_compatibility_version_{};
   /** @brief Manifest builder identifier. */
   std::string                builder_{};
   /** @brief Package order hint. */
   std::string                package_order_hint_{};
   /** @brief Release notes variant. */
   std::variant<std::vector<ResourcesReleaseNote>, ManifestReleaseNotes>
     release_notes_{};

   /** @brief JSON prototype metadata for the package manifest. */
   static constexpr js::Proto PROTOTYPE{js::Proto{
     js::_{"dependencies", &Manifest::dependencies_},
     js::_{"content_type", &Manifest::content_type_},
     js::_{"title", &Manifest::title_},
     js::_{"manufacturer", &Manifest::manufacturer_},
     js::_{"creator", &Manifest::creator_},
     js::_{"package_version", &Manifest::package_version_},
     js::_{"minimum_game_version", &Manifest::minimum_game_version_},
     js::_{"minimum_compatibility_version", &Manifest::minimum_compatibility_version_},
     js::_{"builder", &Manifest::builder_},
     js::_{"package_order_hint", &Manifest::package_order_hint_},
     js::_{"release_notes", &Manifest::release_notes_},
   }};
};

/** JSON representation of the package layout. */
struct Layout {
   /** @brief One installed package file. */
   struct Entry {
      /** @brief Default constructor. */
      Entry() = default;
      /** @brief Create a layout entry.
       *
       * @param path Relative file path.
       * @param size File size in bytes.
       * @param date Last-write timestamp. */
      Entry(std::string path, std::size_t size, std::size_t date)
         : path_{std::move(path)}
         , size_{size}
         , date_{date} {}

      /** @brief Relative file path. */
      std::string path_{};
      /** @brief File size in bytes. */
      std::size_t size_{};
      /** @brief Last-write timestamp. */
      std::size_t date_{};

      /** @brief JSON prototype metadata for layout entries. */
      static constexpr js::Proto PROTOTYPE{js::Proto{
        js::_{"path", &Entry::path_},
        js::_{"size", &Entry::size_},
        js::_{"date", &Entry::date_},
      }};
   };

   /** @brief Default constructor. */
   Layout() = default;
   /** @brief Build a layout from a package root.
    *
    * @param root Package root directory. */
   Layout(std::filesystem::path const& root) { Add(root, root); }

   /** @brief Add a file or directory recursively to the layout.
    *
    * @param root Package root directory.
    * @param path Entry path to inspect. */
   void Add(std::filesystem::path const& root, std::filesystem::path const& path);

   /** @brief Package layout entries. */
   std::vector<Entry> content_{};

   /** @brief JSON prototype metadata for the package layout. */
   static constexpr js::Proto PROTOTYPE{js::Proto{
     js::_{"content", &Layout::content_},
   }};
};

}  // namespace vfrnav::installer::detail

extern template void js::JsonImpl<vfrnav::installer::detail::ManifestReleaseNotes::Neutral>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<vfrnav::installer::detail::Layout>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<vfrnav::installer::detail::ResourcesReleaseNote>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<vfrnav::installer::detail::ManifestReleaseNotes>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<vfrnav::installer::detail::Manifest>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<vfrnav::installer::detail::Layout::Entry>(); ///< @brief Explicit central JSON instantiation declaration.
