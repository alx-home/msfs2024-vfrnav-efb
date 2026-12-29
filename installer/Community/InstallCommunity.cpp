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

#include "InstallCommunity.h"

#include "Resources.h"

#include <json/json.inl>
#include <Windows.h>

#include <algorithm>
#include <cctype>
#include <chrono>
#include <filesystem>
#include <format>
#include <fstream>
#include <numeric>
#include <optional>
#include <span>
#include <stdexcept>
#include <string>
#include <string_view>
#include <system_error>
#include <unordered_map>
#include <utility>
#include <variant>
#include <vector>

namespace vfrnav::installer {
namespace {

constexpr std::int64_t FILETIME_TICKS_PER_SECOND{10'000'000};

std::size_t
FileSize(std::filesystem::path const& path) {
   WIN32_FILE_ATTRIBUTE_DATA data{};
   if (!GetFileAttributesExW(path.c_str(), GetFileExInfoStandard, &data)) {
      throw std::runtime_error("Couldn't read file attributes: \"" + path.string() + "\"");
   }

   ULARGE_INTEGER size{};
   size.LowPart  = data.nFileSizeLow;
   size.HighPart = data.nFileSizeHigh;
   return static_cast<std::size_t>(size.QuadPart);
}

}  // namespace
namespace detail {

struct ResourcesReleaseNote {
   std::string              version_{};
   std::string              date_{};
   std::vector<std::string> notes_{};

   static constexpr js::Proto PROTOTYPE{js::Proto{
     js::_{"version", &ResourcesReleaseNote::version_},
     js::_{"date", &ResourcesReleaseNote::date_},
     js::_{"notes", &ResourcesReleaseNote::notes_}
   }};
};

struct ManifestReleaseNotes {
   struct Neutral {
      std::string last_update_{};
      std::string older_history_{};

      static constexpr js::Proto PROTOTYPE{js::Proto{
        js::_{"LastUpdate", &Neutral::last_update_},
        js::_{"OlderHistory", &Neutral::older_history_}
      }};
   };
   Neutral neutral_{};

   static constexpr js::Proto PROTOTYPE{
     js::Proto{js::_{"neutral", &ManifestReleaseNotes::neutral_}}
   };
};

struct Manifest {
   std::vector<std::string>   dependencies_{};
   std::string                content_type_{};
   std::string                title_{};
   std::string                manufacturer_{};
   std::string                creator_{};
   std::optional<std::string> package_version_{};
   std::string                minimum_game_version_{};
   std::string                minimum_compatibility_version_{};
   std::string                builder_{};
   std::string                package_order_hint_{};
   std::variant<std::vector<detail::ResourcesReleaseNote>, detail::ManifestReleaseNotes>
     release_notes_{};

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

struct Layout {
   struct Entry {
      Entry() = default;
      Entry(std::string path, std::size_t size, std::size_t date)
         : path_{std::move(path)}
         , size_{size}
         , date_{date} {}

      std::string path_{};
      std::size_t size_{};
      std::size_t date_{};

      static constexpr js::Proto PROTOTYPE{js::Proto{
        js::_{"path", &Entry::path_},
        js::_{"size", &Entry::size_},
        js::_{"date", &Entry::date_},
      }};
   };

   Layout() = default;
   Layout(std::filesystem::path const& root) { Add(root, root); }

   void Add(std::filesystem::path const& root, std::filesystem::path const& path) {
      if (std::filesystem::is_directory(path)) {
         for (auto const& sub_path : std::filesystem::directory_iterator{path}) {
            Add(root, sub_path);
         }
      } else {
         auto rel_path{std::filesystem::relative(path, root).string()};
         std::ranges::transform(rel_path, rel_path.begin(), [](unsigned char c) {
            return c == '\\' ? '/' : std::tolower(c);
         });

         if (rel_path != "manifest.json") {
            content_.emplace_back(
              rel_path,
              FileSize(path),

              static_cast<std::size_t>(
                TIMESTAMP.time_since_epoch().count() / FILETIME_TICKS_PER_SECOND
              ) * FILETIME_TICKS_PER_SECOND
            );
         }
      }
   }

   std::vector<Entry> content_{};

   static constexpr js::Proto PROTOTYPE{js::Proto{
     js::_{"content", &Layout::content_},
   }};
};

}  // namespace detail

namespace {

void
EnsureDirectory(std::filesystem::path const& path) {
   std::error_code ec{};
   std::filesystem::create_directories(path, ec);
   if (ec) {
      throw std::runtime_error(
        "Couldn't create directory: \"" + path.string() + "\" (" + ec.message() + ")"
      );
   }
}

void
WriteResource(std::filesystem::path const& path, std::span<std::byte const> data) {
   std::ofstream file{path, std::ios::binary | std::ios::trunc};
   if (!file.is_open()) {
      throw std::runtime_error("Couldn't create file: \"" + path.string() + "\"");
   }

   file.write(
     reinterpret_cast<char const*>(  // NOLINT(cppcoreguidelines-pro-type-reinterpret-cast)
       data.data()
     ),
     static_cast<std::streamsize>(data.size())
   );
   if (file.tellp() != static_cast<std::streamsize>(data.size())) {
      throw std::runtime_error("Couldn't write file: \"" + path.string() + "\"");
   }
}

#ifndef WATCH_MODE
void
WriteResources(
  std::filesystem::path const&                                       addonPath,
  std::filesystem::path const&                                       relativeRoot,
  std::unordered_map<std::string, std::span<std::byte const>> const& resources
) {
   for (auto const& [name, data] : resources) {
      auto const lastSlash = name.find_last_of('/');
      auto const file_name = name.substr(lastSlash == std::string::npos ? 0 : lastSlash + 1);
      auto const directory =
        addonPath / relativeRoot / name.substr(0, lastSlash == std::string::npos ? 0 : lastSlash);

      EnsureDirectory(directory);
      WriteResource(directory / file_name, data);
   }
}

std::string
TransformNote(
  std::string_view                version,
  std::string_view                date,
  std::vector<std::string> const& input
) {
   return std::format(R"(VERSION {} RELEASED {}\n)", version, date)
          + std::reduce(
            input.begin(),
            input.end(),
            std::string{},
            [](std::string const& left, std::string const& right) {
               return left + "\n" + right;
            }
          )
          + "\n";
}

void
WriteFile(std::filesystem::path const& path, std::string_view content) {
   std::ofstream file{path, std::ios::binary | std::ios::trunc};
   if (!file.is_open()) {
      throw std::runtime_error("Couldn't create file: \"" + path.string() + "\"");
   }

   file.write(content.data(), static_cast<std::streamsize>(content.size()));
   if (file.tellp() != static_cast<std::streamsize>(content.size())) {
      throw std::runtime_error("Couldn't write file: \"" + path.string() + "\"");
   }
}

void
WriteManifest(std::filesystem::path const& addonPath) {
   auto manifest = js::Parse<detail::Manifest>(std::string_view{
     reinterpret_cast<char const*>(  // NOLINT(cppcoreguidelines-pro-type-reinterpret-cast)
       EFB_RELEASE_NOTE.data()
     ),
     EFB_RELEASE_NOTE.size()
   });
   auto release_notes =
     std::move(std::get<std::vector<detail::ResourcesReleaseNote>>(manifest.release_notes_));

   if (release_notes.empty()) {
      throw std::runtime_error("The embedded release notes are empty.");
   }

   manifest.package_version_ = release_notes.back().version_;

   manifest.release_notes_ = detail::ManifestReleaseNotes{
     .neutral_ = {
       .last_update_ = TransformNote(
         *manifest.package_version_, release_notes.back().date_, release_notes.back().notes_
       ),
       .older_history_ = std::reduce(
         release_notes.begin(),
         std::prev(release_notes.end()),
         std::string{},
         [&](std::string const& left, detail::ResourcesReleaseNote const& right) {
            return left + TransformNote(right.version_, right.date_, right.notes_);
         }
       )
     }
   };

   WriteFile(addonPath / "manifest.json", js::Stringify<2>(manifest, true));
}

void
WriteLayout(std::filesystem::path const& addonPath) {
   detail::Layout layout{addonPath};
   auto const     layout_str = js::Stringify<2>(layout, true);

   WriteFile(addonPath / "layout.json", layout_str);
}
#endif

}  // namespace

void
InstallCommunity(std::filesystem::path const& addonPath) {
   std::error_code ec{};
   if (std::filesystem::exists(addonPath)) {
      std::filesystem::remove_all(addonPath, ec);
      if (ec) {
         throw std::runtime_error(
           "Couldn't clean previous community package: \"" + addonPath.string() + "\" ("
           + ec.message() + ")"
         );
      }
   }

   EnsureDirectory(addonPath / "html_ui/efb_ui/efb_apps/msfs2024-vfrnav/efb");
   EnsureDirectory(addonPath / "modules");
   WriteResource(addonPath / "modules/vfrnav_storage.wasm", WASM_STORAGE);
   EnsureDirectory(addonPath / "ContentInfo/alexhome-msfs2024-vfrnav");

#ifndef WATCH_MODE
   WriteResources(addonPath, "html_ui/efb_ui/efb_apps/msfs2024-vfrnav", EFB_RESOURCES);
   WriteResources(addonPath, "html_ui", TABLET_RESOURCES);

   EnsureDirectory(addonPath / "InGamePanels");
   WriteResource(addonPath / "InGamePanels/cockpit_tablet.spb", EFB_PANEL_SPB);
   WriteResource(addonPath / "ContentInfo/alexhome-msfs2024-vfrnav/Thumbnail.jpg", EFB_THUMBNAIL);

   WriteManifest(addonPath);
   WriteLayout(addonPath);
#endif
}

}  // namespace vfrnav::installer
