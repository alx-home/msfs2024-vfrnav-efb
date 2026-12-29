/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright © 2024 Alexandre GARCIN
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

#include <Windows.h>

#include <WinUser.h>
#include <winnt.h>

#include <cassert>
#include <cstddef>
#include <filesystem>
#include <format>
#include <fstream>
#include <functional>
#include <ios>
#include <iostream>
#include <sstream>
#include <stdexcept>
#include <string>
#include <string_view>
#include <tuple>
#include <unordered_map>
#include <vector>
#include <zlib.h>

#ifdef _WIN32
int WINAPI
WinMain(HINSTANCE /*hInst*/, HINSTANCE /*hPrevInst*/, LPSTR lpCmdLine, int /*nCmdShow*/) {
#else
int
main() {
#endif
   try {
      std::string_view cmd{lpCmdLine};

      std::cout << "Command line: " << cmd << std::endl;

      std::unordered_map<std::string, std::pair<std::string, bool>> resources{};
      using Excludes = std::vector<std::string>;
      std::unordered_map<std::string, std::tuple<std::string, bool, Excludes>> app_resources{};
      std::string                                                              name{};

      std::string_view type{};
      std::string_view tag{};
      Excludes         excludes{};
      bool             arg_option{false};
      bool             exclude_option{false};
      bool             zip{false};

      auto constexpr split = [](std::string_view cmd) constexpr -> std::string_view {
         auto const pos = cmd.find_first_of(' ');

         if (pos == std::string::npos) {
            return cmd;
         }
         return cmd.substr(0, pos);
      };

      auto constexpr next = [](std::string_view cmd) constexpr -> std::string_view {
         auto const pos = cmd.find_first_of(' ');

         if (pos == std::string::npos) {
            return cmd.substr(cmd.size());
         }
         return cmd.substr(pos + 1);
      };

      for (std::string_view value = split(cmd); cmd.size(); cmd = next(cmd), value = split(cmd)) {
         if (arg_option) {
            assert(value == "zip");
            zip        = true;
            arg_option = false;
         } else if (exclude_option) {
            exclude_option = false;
            excludes.emplace_back(value);
         } else if (value == "--option") {
            arg_option = true;
         } else if (value == "--exclude") {
            exclude_option = true;
         } else if (name.empty()) {
            name = value;
         } else if (type.empty()) {
            type = value;
            assert(type.starts_with("--"));
         } else if (tag.empty()) {
            tag = value;
         } else {

            assert(!value.starts_with("--"));

            assert(type.size());
            assert(tag.size());

            if (type == "--app") {
               app_resources.emplace(tag, std::make_tuple(value, zip, excludes));
               excludes.clear();
            } else {
               assert(excludes.empty());
               assert(type == "--resource");
               resources.emplace(tag, std::pair{value, zip});
            }

            type = {};
            tag  = {};
            zip  = false;
         }
      }

      assert(!exclude_option);
      assert(!arg_option);

      std::string const headerpath{name + "/Resources.cpp"};
      std::string const buildpath{name + "/Resources.asm"};

      std::cout << "BuildPath: " << buildpath << std::endl;
      std::cout << "HeaderPath: " << headerpath << std::endl << std::endl;

      std::ofstream asm_out{buildpath};
      std::ofstream header_out{headerpath};

      asm_out << "section .data\n" << std::endl;

      header_out << R"_(#include <Windows.h>
#include <cstddef>
#include <string>
#include <span>
#include <chrono>
#include <unordered_map>

// TIMESTAMP is defined once in the shared "packager_timestamp" library so that
// every resources library linked into a binary sees the exact same value.
extern const std::chrono::file_clock::time_point TIMESTAMP;
)_" << std::endl;

      std::size_t resource_index = 0;

      for (auto const& [app_tag, app_resource_data] : app_resources) {
         auto const& [resource, _, app_excludes] = app_resource_data;
         assert(!_);

         std::vector<std::pair<std::string, std::string>> entries{};

         header_out << std::format(
           R"(
// ------------------------------------------------------------------------------------
//                  APP {0}
// ------------------------------------------------------------------------------------

)",
           name
         );

         std::function<void(std::string const&)> const recurse = [&](std::string const& path) {
            std::cout << "Entering " << path << std::endl;
            if (!std::filesystem::is_directory(path)) {
               throw std::runtime_error(std::format("path {} is not a directory", path));
            }

            for (auto const& entry : std::filesystem::directory_iterator(path)) {
               auto relpath{std::filesystem::relative(entry, resource).string()};
               std::ranges::transform(relpath, relpath.begin(), [](char const ELEM) constexpr {
                  return ELEM == '\\' ? '/' : ELEM;
               });

               if ([&]() constexpr {
                      for (auto const& exclude : app_excludes) {
                         if (exclude == relpath) {
                            std::cout << "Skipping: " << relpath << std::endl;
                            return true;
                         }
                      }
                      return false;
                   }()) {
                  continue;
               }

               if (entry.is_directory()) {
                  recurse(entry.path().string());
               } else {
                  std::string var_name = std::format("INCBIN_{}", resource_index);
                  ++resource_index;

                  std::cout << "Generating " << entry << ": " << var_name << std::endl;
                  asm_out << std::format(
                    R"_(global {0}_START, {0}_END
{0}_START:
incbin "{1}"
{0}_END:
    )_",
                    var_name,
                    entry.path().string()
                  ) << std::endl;

                  header_out << std::format(
                    R"_(extern "C" char const    {0}_START[];
extern "C" char const    {0}_END[];
static std::size_t const {0}_SIZE = {0}_END - {0}_START;
)_",
                    var_name
                  ) << std::endl;

                  entries.emplace_back(relpath, var_name);
               }
            }
         };

         recurse(resource);

         header_out << std::format(
           R"_(
extern std::unordered_map<std::string, std::span<std::byte const>> const {0};
std::unordered_map<std::string, std::span<std::byte const>> const {0} {{)_",
           app_tag
         ) << std::flush;

         for (auto const& [path, label] : entries) {
            header_out << std::format(
              R"_(
   {{ "{0}", {{ reinterpret_cast<std::byte const*>({1}_START), {1}_SIZE }} }},)_",
              path,
              label
            );
         }

         header_out << R"_(
};
)_" << std::endl;
      }

      for (auto const& [resource_tag, resource_data] : resources) {
         auto const& [resourcePath, should_zip] = resource_data;

         std::filesystem::path resource = resourcePath;

         if (should_zip) {
            std::vector<char> data{};
            {
               std::ifstream file{resource, std::ios::binary};
               file.seekg(0, std::ios::end);
               auto const size = file.tellg();
               file.seekg(0, std::ios::beg);

               data.resize(size);
               file.read(
                 data.data(),
                 static_cast<std::streamsize>(data.size())  // NOLINT(*-narrowing-conversions)
               );
            }

            auto const        hash = std::hash<std::string_view>{}({data.data(), data.size()});
            std::stringstream ss{};
            ss << std::hex << hash;
            resource = resource_tag + "_" + (ss.str() + ".bin");

            if (!std::filesystem::exists(resource)) {
               // Cleanup previous builds
               for (auto const& elem :
                    std::filesystem::directory_iterator("." / resource.root_directory())) {
                  if (elem.is_regular_file()) {
                     auto const path_name = elem.path().filename().string();
                     if (path_name.starts_with(resource_tag + "_") && path_name.ends_with(".bin")) {
                        std::cout << "Removing \"" << path_name << "\"" << std::endl;
                        std::filesystem::remove(path_name);
                     }
                  }
               }

               std::ofstream     file{resource, std::ios::binary | std::ios::trunc};
               uLongf            compressed_size = compressBound(static_cast<uLong>(data.size()));
               std::vector<char> compressed(compressed_size);

               int const compress_status = compress2(
                 reinterpret_cast<Bytef*>(  // NOLINT(cppcoreguidelines-pro-type-reinterpret-cast)
                   compressed.data()
                 ),
                 &compressed_size,
                 // NOLINTNEXTLINE(cppcoreguidelines-pro-type-reinterpret-cast)
                 reinterpret_cast<Bytef const*>(data.data()),
                 static_cast<uLong>(data.size()),
                 Z_BEST_COMPRESSION
               );

               if (compress_status != Z_OK) {
                  throw std::runtime_error(
                    std::format("zlib compression failed for {}: {}", resourcePath, compress_status)
                  );
               }

               file.write(compressed.data(), static_cast<std::streamsize>(compressed_size));
            }
         }

         std::cout << "Generating " << resource << " (" << resourcePath << "): " << resource_tag
                   << std::endl;

         header_out << std::format(
           R"_(
// ------------------------------------------------------------------------------------
//                  RESOURCES {0}
// ------------------------------------------------------------------------------------

extern "C" char const    {0}_START[];
extern "C" char const    {0}_END[];
static std::size_t const {0}_SIZE = {0}_END - {0}_START;

extern std::span<std::byte const> const {0};
std::span<std::byte const> const {0}{{
   reinterpret_cast<std::byte const*>({0}_START),
   {0}_SIZE
}};
)_",
           resource_tag
         ) << std::endl;

         asm_out << std::format(
           R"_(global {0}_START, {0}_END
{0}_START:
incbin "{1}"
{0}_END:
          )_",
           resource_tag,
           resource.string()
         ) << std::endl;
      }

      return 0;
   } catch (std::exception const& ex) {
      std::cerr << "packager failed: " << ex.what() << std::endl;
      return 1;
   } catch (...) {
      std::cerr << "packager failed: unknown error" << std::endl;
      return 1;
   }
}
