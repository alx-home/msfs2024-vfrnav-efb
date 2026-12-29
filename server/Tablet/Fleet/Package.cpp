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

#include "Package.h"
#include "FileSystem.h"
#include "FleetError.h"
#include "../Templates.h"
#include <json/json.inl>
#include <windows.h>
#include <algorithm>
#include <map>
#include <regex>

namespace tablet {
namespace fs = std::filesystem;

namespace {
void
ReplaceAll(std::string& text, std::string const& from, std::string const& to) {
   if (from.empty()) {
      return;
   }

   std::size_t offset{};
   while ((offset = text.find(from, offset)) != std::string::npos) {
      text.replace(offset, from.size(), to);
      offset += to.size();
   }
}

std::uint64_t
FileSize(fs::path const& path) {
   WIN32_FILE_ATTRIBUTE_DATA data{};
   if (!GetFileAttributesExW(path.c_str(), GetFileExInfoStandard, &data)) {
      throw FleetError(FleetError::Code::CANNOT_READ_FILE, path);
   }

   ULARGE_INTEGER size{};

   size.LowPart  = data.nFileSizeLow;
   size.HighPart = data.nFileSizeHigh;
   return size.QuadPart;
}
}  // namespace

Ownership
Package::ReadOwner(fs::path const& directory) {
   auto      metadata{js::Parse<PackageOwnerJson>(FileSystem::Read(directory / Package::MARKER))};
   Ownership result{};
   result.owner_     = std::move(metadata.owner_);
   result.package_   = std::move(metadata.package_);
   result.container_ = metadata.container_.value_or("");
   result.efb_       = metadata.efb_.value_or("");
   result.schema_    = metadata.schema_;

   for (auto& file : metadata.files_) {
      result.files_.push_back({.path_ = std::move(file.path_), .hash_ = std::move(file.hash_)});
   }

   if (metadata.source_files_) {
      for (auto& source : *metadata.source_files_) {
         result.stock_.push_back(
           {.path_   = std::move(source.path_),
            .origin_ = std::move(source.origin_),
            .hash_   = std::move(source.hash_),
            .text_   = std::move(source.text_)}
         );
      }
   }

   if (metadata.generator_files_) {
      for (auto& file : *metadata.generator_files_) {
         result.generator_.push_back(
           {.path_ = std::move(file.path_), .hash_ = std::move(file.hash_)}
         );
      }
   }

   return result;
}

void
Package::VerifyOwned(fs::path const& directory, Ownership const& owner) {
   static const std::regex PACKAGE_PATTERN{"alexhome-efb-(tablet-core|[0-9a-f]{20})"};
   if (
     owner.owner_ != Package::OWNER || (owner.schema_ != 2 && owner.schema_ != 3)
     || owner.package_ != directory.filename().string()
     || !std::regex_match(owner.package_, PACKAGE_PATTERN)
   ) {
      throw FleetError(FleetError::Code::INVALID_OWNERSHIP_METADATA);
   }

   std::map<std::string, std::string> expected{};

   for (auto const& file : owner.files_) {
      auto path{FileSystem::VirtualPath(file.path_)};
      if (
        path.empty()
        || !expected.emplace(FileSystem::Lower(path.generic_string()), file.hash_).second
      ) {
         throw FleetError(FleetError::Code::INVALID_OWNERSHIP_FILE_LIST);
      }
   }

   if (expected.empty()) {
      throw FleetError(FleetError::Code::EMPTY_OWNERSHIP_FILE_LIST);
   }

   for (auto const& file : FileSystem::Files(directory)) {
      if (file.filename() == Package::MARKER) {
         continue;
      }

      auto key{FileSystem::Lower(fs::relative(file, directory).generic_string())};
      auto it{expected.find(key)};
      if (it == expected.end() || FileSystem::Hash(FileSystem::ReadBytes(file)) != it->second) {
         throw FleetError(FleetError::Code::PACKAGE_MODIFIED, file);
      }

      expected.erase(it);
   }

   if (!expected.empty()) {
      throw FleetError(FleetError::Code::PACKAGE_INCOMPLETE);
   }
}

void
Package::WritePackageFiles(
  fs::path const&    packageDir,
  Ownership const&   owner,
  std::string const& title
) {
   std::string       content{};
   PackageLayoutJson layout{};

   for (auto const& file : FileSystem::Files(packageDir)) {
      if (
        file.filename() == MARKER || file.filename() == "layout.json"
        || file.filename() == "manifest.json"
      ) {
         continue;
      }

      WIN32_FILE_ATTRIBUTE_DATA data{};

      if (!GetFileAttributesExW(file.c_str(), GetFileExInfoStandard, &data)) {
         throw FleetError(FleetError::Code::CANNOT_READ_FILE, file);
      }

      ULARGE_INTEGER size{};
      ULARGE_INTEGER ft{};

      size.LowPart  = data.nFileSizeLow;
      size.HighPart = data.nFileSizeHigh;
      ft.LowPart    = data.ftLastWriteTime.dwLowDateTime;
      ft.HighPart   = data.ftLastWriteTime.dwHighDateTime;
      layout.content_.push_back(
        {.path_ = FileSystem::Lower(fs::relative(file, packageDir).generic_string()),
         .size_ = size.QuadPart,
         .date_ = ft.QuadPart}
      );
   }

   for (auto const& item : layout.content_) {
      if (!content.empty()) {
         content += ',';
      }
      content += "\n    " + js::Stringify(item);
   }

   FileSystem::Write(
     packageDir / "layout.json", Templates::Render("fleet/layout.json", {{"CONTENT", content}})
   );

   auto manifest_text{[&](std::uint64_t total) {
      auto encoded_title{js::Stringify(title)};
      auto encoded_total{js::Stringify(std::to_string(total))};

      return Templates::Render(
        "fleet/manifest.json", {{"TITLE", encoded_title}, {"TOTAL_PACKAGE_SIZE", encoded_total}}
      );
   }};

   FileSystem::Write(packageDir / "manifest.json", manifest_text(0));

   std::uint64_t total{0};

   for (auto const& file : FileSystem::Files(packageDir)) {
      if (file.filename() != Package::MARKER) {
         total += FileSize(file);
      }
   }

   FileSystem::Write(packageDir / "manifest.json", manifest_text(total));

   std::vector<PackageFileJson>   inventory{};
   std::vector<PackageSourceJson> stock{};
   std::vector<PackageFileJson>   generator{};

   for (auto const& file : FileSystem::Files(packageDir)) {
      if (file.filename() == Package::MARKER) {
         continue;
      }

      inventory.push_back(
        {.path_ = fs::relative(file, packageDir).generic_string(),
         .hash_ = FileSystem::Hash(FileSystem::ReadBytes(file))}
      );
   }

   for (auto const& file : owner.stock_) {
      stock.push_back(
        {.path_ = file.path_, .origin_ = file.origin_, .hash_ = file.hash_, .text_ = file.text_}
      );
   }

   for (auto const& file : owner.generator_) {
      generator.push_back({.path_ = file.path_, .hash_ = file.hash_});
   }

   FileSystem::Write(
     packageDir / Package::MARKER,
     js::Stringify(
       PackageOwnerJson{
         .owner_           = Package::OWNER,
         .schema_          = 3,
         .package_         = packageDir.filename().string(),
         .container_       = owner.container_,
         .efb_             = owner.efb_,
         .files_           = std::move(inventory),
         .source_files_    = std::move(stock),
         .generator_files_ = std::move(generator)
       }
     )
   );
}

std::map<std::string, std::string> const&
Package::CompiledRig() {
   static auto const FILES{[] {
      std::map<std::string, std::string> result{};

      for (auto const& [relative, name] :
           {std::pair{"attachment.cfg", L"EFB_RIG_ATTACHMENT_CFG"},
            {"config/attached_objects.cfg", L"EFB_RIG_CONFIG_ATTACHED_OBJECTS_CFG"},
            {"input/action.actiondb", L"EFB_RIG_INPUT_ACTION_ACTIONDB"},
            {"model/model.xml", L"EFB_RIG_MODEL_MODEL_XML"},
            {"model/model.behavior.xml", L"EFB_RIG_MODEL_MODEL_BEHAVIOR_XML"},
            {"model/model.actiondb", L"EFB_RIG_MODEL_MODEL_ACTIONDB"},
            {"model/rig.gltf", L"EFB_RIG_MODEL_RIG_GLTF"},
            {"model/rig.bin", L"EFB_RIG_MODEL_RIG_BIN"},
            {"edit/attachment.cfg", L"EFB_RIG_EDIT_ATTACHMENT_CFG"},
            {"edit/model/model.xml", L"EFB_RIG_EDIT_MODEL_MODEL_XML"},
            {"edit/texture/texture.cfg", L"EFB_RIG_EDIT_TEXTURE_TEXTURE_CFG"}}) {
         auto module{GetModuleHandleW(nullptr)};
         auto resource{FindResourceW(module, name, MAKEINTRESOURCEW(10))};
         auto size{resource ? SizeofResource(module, resource) : 0};
         auto loaded{resource ? LoadResource(module, resource) : nullptr};
         auto data{loaded ? LockResource(loaded) : nullptr};
         if (!data || !size) {
            throw FleetError::WithName(FleetError::Code::MISSING_GENERATOR_RESOURCE, relative);
         }

         result.emplace(
           (fs::path{Package::RIG_ROOT} / relative).generic_string(),
           std::string{static_cast<char const*>(data), size}
         );
      }

      auto module{GetModuleHandleW(nullptr)};
      auto resource{FindResourceW(module, L"EFB_RIG_EN_US_LOCPAK", MAKEINTRESOURCEW(10))};
      auto size{resource ? SizeofResource(module, resource) : 0};
      auto loaded{resource ? LoadResource(module, resource) : nullptr};
      auto data{loaded ? LockResource(loaded) : nullptr};
      if (!data || !size) {
         throw FleetError::WithName(FleetError::Code::MISSING_GENERATOR_RESOURCE, "en-US.locPak");
      }

      result.emplace("en-US.locPak", std::string{static_cast<char const*>(data), size});

      auto const& model{
        result.at((fs::path{Package::RIG_ROOT} / "model" / "model.xml").generic_string())
      };
      if (
        model.find("Compiled=\"True\"") == std::string::npos
        || model.find("CompileBehaviors") != std::string::npos
        || model.find("model.behavior.xml") == std::string::npos
      ) {
         throw FleetError(FleetError::Code::INVALID_GENERATOR_RESOURCE);
      }

      result.emplace(
        "UpdateFrequencyPresets/VFRNAV_Tablet.xml", Templates::Render("rig/update-frequency.xml")
      );

      return result;
   }()};

   return FILES;
}

std::map<std::string, std::string>
Package::CompiledRig(std::string const& aircraftId) {
   auto const sourceRoot{fs::path{Package::RIG_ROOT}.generic_string()};
   auto const targetRoot{fs::path{Package::RigRoot(aircraftId)}.generic_string()};
   auto const sourceAlias{std::string{"Alexhome_EFB_Tablet"}};
   auto const targetAlias{Package::RigAlias(aircraftId)};
   std::map<std::string, std::string> result{};

   for (auto const& [path, original] : Package::CompiledRig()) {
      auto       relative{fs::path{path}.lexically_relative(sourceRoot)};
      auto const isRigResource{!relative.empty() && *relative.begin() != ".."};
      auto       target{isRigResource ? (fs::path{targetRoot} / relative).generic_string() : path};
      auto       bytes{original};

      if (isRigResource) {
         ReplaceAll(bytes, sourceRoot, targetRoot);
         ReplaceAll(bytes, fs::path{Package::RIG_ROOT}.string(), Package::RigRoot(aircraftId));
         ReplaceAll(bytes, sourceAlias, targetAlias);
      }

      result.emplace(std::move(target), std::move(bytes));
   }

   return result;
}

std::string
Package::RigRoot(std::string const& aircraftId) {
   auto root{fs::path{Package::RIG_ROOT}};
   return (root.parent_path() / (root.filename().string() + "_" + aircraftId)).string();
}

std::string
Package::RigAlias(std::string const& aircraftId) {
   return "Alexhome_EFB_Tablet_" + aircraftId;
}

bool
Package::GeneratorChanged(Ownership const& owner) {
   auto const id{
     FileSystem::Hash("efb-patch-v1|" + FileSystem::Lower(owner.container_)).substr(0, 20)
   };
   auto resources{Package::CompiledRig(id)};

   if (owner.generator_.size() != resources.size()) {
      return true;
   }

   for (auto const& [path, bytes] : resources) {
      auto source{std::ranges::find_if(owner.generator_, [&](auto const& file) {
         return file.path_ == path;
      })};
      auto output{std::ranges::find_if(owner.files_, [&](auto const& file) {
         return file.path_ == path;
      })};
      auto hash{FileSystem::Hash(bytes)};
      if (
        source == owner.generator_.end() || source->hash_ != hash || output == owner.files_.end()
        || output->hash_ != hash
      ) {
         return true;
      }
   }

   return false;
}

std::string
Package::PackageName(Plan const& plan) {
   return "alexhome-efb-" + plan.info_.id_;
}
}  // namespace tablet
