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

#include "../Tablet/TransformRig.h"
#include "../Tablet/Rig/RigText.h"

#include <json/json.inl>
#include <algorithm>
#include <filesystem>
#include <array>
#include <iomanip>
#include <span>
#include <sstream>
#include <vector>
#include <windows.h>
#include <bcrypt.h>
#include <fstream>
#include <cstdio>
#include <map>
#include <memory>

namespace fs = std::filesystem;

constexpr std::size_t HASH_SIZE{32};

/**
 * Map-like container satisfying the json serializer's `is_map` concept while keeping moves
 * non-allocating. On MSVC, std::map's move constructor allocates a sentinel and can throw, which
 * makes a struct containing a std::map fail the clang-tidy exception checks for implicitly
 * generated move operations. Holding the map behind a uniquely owned allocation makes moves
 * noexcept and non-throwing; copying deep-copies the entries.
 */
class FleetRigMap {
public:
   using key_type       = std::string;
   using mapped_type    = std::string;
   using Map            = std::map<key_type, mapped_type>;
   using const_iterator = Map::const_iterator;

   FleetRigMap() = default;
   FleetRigMap(FleetRigMap const& other)
      : entries_{std::make_unique<Map>(*other.entries_)} {}
   FleetRigMap(FleetRigMap&&) noexcept = default;
   FleetRigMap& operator=(FleetRigMap const& other) {
      if (this != &other) {
         *entries_ = *other.entries_;
      }
      return *this;
   }
   FleetRigMap& operator=(FleetRigMap&&) noexcept = default;
   ~FleetRigMap()                                 = default;

   mapped_type& operator[](key_type const& key) { return (*entries_)[key]; }

   // The json serializer's `js::is_map` concept requires these standard container member names.
   [[nodiscard]] const_iterator find(  // NOLINT(readability-identifier-naming)
     key_type const& key
   ) const {
      return entries_->find(key);
   }
   [[nodiscard]] std::size_t size() const {  // NOLINT(readability-identifier-naming)
      return entries_->size();
   }
   void emplace(  // NOLINT(readability-identifier-naming)
     key_type key,
     mapped_type value
   ) {
      entries_->emplace(std::move(key), std::move(value));
   }
   [[nodiscard]] const_iterator begin() const {  // NOLINT(readability-identifier-naming)
      return entries_->begin();
   }
   [[nodiscard]] const_iterator end() const {  // NOLINT(readability-identifier-naming)
      return entries_->end();
   }

private:
   std::unique_ptr<Map> entries_{std::make_unique<Map>()};
};

struct FleetRigHashes {
   std::string sdk_{};
   std::string provenance_{};
   FleetRigMap sources_{};
   FleetRigMap compiled_{};

   static constexpr js::Proto PROTOTYPE{
     js::_{"sdk", &FleetRigHashes::sdk_},
     js::_{"provenance", &FleetRigHashes::provenance_},
     js::_{"sources", &FleetRigHashes::sources_},
     js::_{"compiled", &FleetRigHashes::compiled_}
   };
};

/** Holds a BCrypt algorithm provider for the lifetime of a hash computation. */
class AlgorithmHandle {
public:
   explicit AlgorithmHandle(BCRYPT_ALG_HANDLE value)
      : value_{value} {}
   ~AlgorithmHandle() { BCryptCloseAlgorithmProvider(value_, 0); }
   AlgorithmHandle(AlgorithmHandle const&)            = delete;
   AlgorithmHandle& operator=(AlgorithmHandle const&) = delete;
   AlgorithmHandle(AlgorithmHandle&&)                 = delete;
   AlgorithmHandle& operator=(AlgorithmHandle&&)      = delete;

private:
   BCRYPT_ALG_HANDLE value_{};
};

/** Stages hash-verified SDK runtime assets from generated rig sources. */
class FleetRigSources {
private:
   /** Reads an asset without newline translation. */
   static std::string Read(fs::path const& path) {
      std::ifstream input{path, std::ios::binary};
      if (!input) {
         throw std::runtime_error("Missing rig asset: " + path.string());
      }
      return {std::istreambuf_iterator<char>{input}, std::istreambuf_iterator<char>{}};
   }

   /** Copies the byte sequence into the mutable buffer required by BCrypt. */
   static std::vector<unsigned char> HashInput(std::string const& bytes) {
      std::vector<unsigned char> input(std::max(bytes.size(), std::size_t{1}));
      for (std::size_t index = 0; index < bytes.size(); ++index) {
         input.at(index) = static_cast<unsigned char>(bytes.at(index));
      }

      return input;
   }

   /** Formats raw digest bytes as lowercase hexadecimal. */
   static std::string HashDigest(std::array<unsigned char, HASH_SIZE> const& output) {
      std::ostringstream result{};
      for (auto byte : output) {
         result << std::hex << std::setw(2) << std::setfill('0') << +byte;
      }

      return result.str();
   }

   /** Computes the SHA256 used by the compiled source manifest. */
   static std::string Hash(std::string const& bytes) {
      BCRYPT_ALG_HANDLE algorithm{};
      if (BCryptOpenAlgorithmProvider(&algorithm, BCRYPT_SHA256_ALGORITHM, nullptr, 0) < 0) {
         throw std::runtime_error("SHA256 initialization failed.");
      }
      AlgorithmHandle const close{algorithm};

      if (bytes.size() > ULONG_MAX) {
         throw std::runtime_error("SHA256 input too large.");
      }

      auto                                 input{HashInput(bytes)};
      std::array<unsigned char, HASH_SIZE> output{};
      if (
        BCryptHash(
          algorithm,
          nullptr,
          0,
          input.data(),
          static_cast<ULONG>(bytes.size()),
          output.data(),
          static_cast<ULONG>(output.size())
        )
        < 0
      ) {
         throw std::runtime_error("SHA256 failed.");
      }

      return HashDigest(output);
   }

   /** Removes a previously generated rig source tree only when this helper owns it. */
   static void PrepareOutput(fs::path const& output, char const* rigRoot) {
      if (!fs::exists(output / rigRoot)) {
         return;
      }

      if (!fs::is_regular_file(output / "sources.stamp")) {
         throw std::runtime_error("Existing rig source output is not owned by this build helper.");
      }

      fs::remove_all(output / rigRoot);
   }

   /** Moves localization out of the generated attachment source tree. */
   static fs::path PrepareLocalization(fs::path const& output, char const* rigRoot) {
      auto localization{output / "rig-localization"};
      fs::create_directories(localization);
      fs::copy_file(
        output / rigRoot / "Localization" / "VFRNAV_EFB.loc",
        localization / "VFRNAV_EFB.loc",
        fs::copy_options::overwrite_existing
      );
      fs::remove_all(output / rigRoot / "Localization");

      return localization;
   }

   /** Emits the SDK project even when changed sources still need compilation. */
   static void WriteSdkProject(fs::path const& output, fs::path const& localization) {
      tablet::RigText::Write(
        output / "alexhome-efb-tablet-runtime.xml",
        tablet::RigText::Fragment(
          "rig/fleet-package.xml",
          {{"RIG_DIR", (output / "SimAttachments" / "Alexhome").string()},
           {"LOCALIZATION_DIR", localization.string()},
           {"EDIT_MODEL_DIR", (output / "edit-model").string()},
           {"UPDATE_PRESET_DIR", (output / "UpdateFrequencyPresets").string()}}
        )
      );
      tablet::RigText::Write(
        output / "project.xml", tablet::RigText::Fragment("rig/fleet-project.xml")
      );
      auto stamp{tablet::RigText::Fragment("rig/fleet-sources.stamp")};
      stamp += "\r\n";
      tablet::RigText::Write(output / "sources.stamp", stamp);
   }

   /** Verifies generated SDK sources against the compiled manifest. */
   static void VerifySources(fs::path const& output, FleetRigHashes const& manifest) {
      for (auto const& [path, hash] : manifest.sources_) {
         if (Hash(Read(output / fs::path{path})) != hash) {
            throw std::runtime_error(
              "Rig source changed; recompile with the SDK and refresh compiled resources and "
              "source-hashes.json before packaging."
            );
         }
      }
   }

   /** Stages hash-verified compiled assets into the runtime tree. */
   static void StageCompiled(
     fs::path const&       output,
     fs::path const&       resources,
     FleetRigHashes const& manifest
   ) {
      fs::remove_all(output / "runtime");
      for (auto const& [path, hash] : manifest.compiled_) {
         auto relative{fs::path{path}};
         if (Hash(Read(resources / relative)) != hash) {
            throw std::runtime_error("Compiled rig resource hash mismatch.");
         }
         fs::create_directories((output / "runtime" / relative).parent_path());
         fs::copy_file(
           resources / relative, output / "runtime" / relative, fs::copy_options::overwrite_existing
         );
      }
   }

public:
   /** Generates sources, verifies their hashes, and stages the compiled runtime. */
   static int Run(int argc, char** argv) {
      try {
         auto const args = std::span{argv, static_cast<std::size_t>(std::max(argc, 0))};
         if (args.size() != 3) {
            throw std::runtime_error(
              "Usage: tablet_fleet_rig_sources <build-output> <compiled-resources|--generate>"
            );
         }

         auto const     output_arg    = args.subspan(1).front();
         auto const     resources_arg = args.subspan(2).front();
         auto           output{fs::absolute(output_arg)};
         constexpr auto rigRoot{"SimAttachments\\Alexhome\\EFB_Tablet"};

         PrepareOutput(output, rigRoot);
         tablet::TransformRig::Write(output, rigRoot, {});

         auto localization{PrepareLocalization(output, rigRoot)};

         WriteSdkProject(output, localization);

         if (std::string_view{resources_arg} == "--generate") {
            return 0;
         }

         auto resources{fs::absolute(resources_arg)};
         auto manifest{js::Parse<FleetRigHashes>(Read(resources / "source-hashes.json"))};

         VerifySources(output, manifest);
         StageCompiled(output, resources, manifest);

         return 0;
      } catch (std::exception const& error) {
         static_cast<void>(std::fputs(error.what(), stderr));
         static_cast<void>(std::fputc('\n', stderr));
         return 1;
      } catch (...) {
         static_cast<void>(std::fputs("Unexpected rig source staging error\n", stderr));
         return 1;
      }
   }
};

/** Runs the compiled fleet source staging helper. */
int
main(int argc, char** argv) {
   try {
      return FleetRigSources::Run(argc, argv);
   } catch (std::exception const& error) {
      static_cast<void>(std::fputs(error.what(), stderr));
      static_cast<void>(std::fputc('\n', stderr));
      return 1;
   } catch (...) {
      static_cast<void>(std::fputs("Unexpected rig source staging error\n", stderr));
      return 1;
   }
}
