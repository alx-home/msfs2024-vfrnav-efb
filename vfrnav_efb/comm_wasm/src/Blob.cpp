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

#include "CommWasm.h"
#include <algorithm>
#include <array>
#include <cctype>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <ios>
#include <iostream>
#include <optional>
#include <string>

namespace {

constexpr std::size_t      BLOB_KEY_PREFIX_LENGTH{5};
constexpr std::string_view BLOB_KEY_PREFIX{"blob-"};
constexpr std::string_view DATA_RESPONSE_PREFIX{"data:"};
constexpr std::size_t      DATA_PREFIX_LENGTH{5};
constexpr std::size_t      MIN_VALID_BLOB_KEY_LENGTH{BLOB_KEY_PREFIX_LENGTH + 1};
constexpr std::size_t      BLOB_FORMAT_VERSION{2};

}  // namespace

Context&
WasmHandler::StoreBlobContext() {
   return MakeContext<&WasmHandler::OnStoreBlobEvent>();
}
Context&
WasmHandler::DeleteBlobContext() {
   return MakeContext<&WasmHandler::OnDeleteBlobEvent>();
}
Context&
WasmHandler::GetBlobContext() {
   return MakeContext<&WasmHandler::OnGetBlobEvent>();
}

std::string
WasmHandler::SaveBlobEntry(Payload const& payload) {
   if (payload.data_.size() % 4 != 0) {
      return "error:Data size must be a multiple of 4 bytes, received "
             + std::to_string(payload.data_.size()) + " bytes";
   }

   if (
     payload.key_.size() < MIN_VALID_BLOB_KEY_LENGTH || !payload.key_.starts_with(BLOB_KEY_PREFIX)
     || !std::all_of(
       payload.key_.substr(BLOB_KEY_PREFIX_LENGTH).begin(),
       payload.key_.end(),
       [](unsigned char ch) {
          return std::isdigit(ch) != 0;
       }
     )
   ) {
      return R"(error:Key must be of the form "blob-[0-9]+", received ")"
             + std::string{payload.key_} + "\"";
   }

   std::ofstream stream(
     std::string{OUTPUT_FOLDER} + "/" + std::string(payload.key_) + ".v2.bin",
     std::ios::binary | std::ios::trunc
   );
   if (!stream.is_open()) {
      return "error:Could not open file for writing";
   }

   std::size_t                       version = BLOB_FORMAT_VERSION;
   std::array<char, sizeof(version)> version_bytes{};

   std::memcpy(version_bytes.data(), &version, sizeof(version));
   stream.write(version_bytes.data(), static_cast<std::streamsize>(version_bytes.size()));

   stream.write(
     payload.data_.data(),
     static_cast<std::streamsize>(payload.data_.size())  // NOLINT(*-narrowing-conversions)
   );

   if (!stream.good()) {
      return "error:Could not write data to file";
   }

   return "data:";
}

std::string_view
WasmHandler::DeleteBlobEntry(std::string_view key) {
   auto const path      = std::string{OUTPUT_FOLDER} + "/" + std::string{key};
   bool const v1_failed = (std::remove((path + ".bin").c_str()) != 0);
   bool const v2_failed = (std::remove((path + ".v2.bin").c_str()) != 0);

   if (v1_failed && v2_failed) {
      return "error:Could not delete file";
   }

   return "data:";
}

std::string
WasmHandler::LoadBlobEntry(std::string_view key) {
   auto const path = std::string{OUTPUT_FOLDER} + "/" + std::string{key};

   std::size_t   version = BLOB_FORMAT_VERSION;
   std::ifstream stream(path + ".v2.bin", std::ios::binary);

   if (!stream.is_open()) {
      version = 1;
      stream.open(path + ".bin", std::ios::binary);

      if (!stream.is_open()) {
         return "error:Could not open file for reading";
      }
   }

   stream.seekg(0, std::ios::end);
   auto const size = stream.tellg();
   stream.seekg(0, std::ios::beg);

   if (size <= 0) {
      return "error:File is empty";
   }

   // If the file is in version 2 format, the first 4 bytes represent the version number
   if (version == BLOB_FORMAT_VERSION) {
      std::array<char, sizeof(version)> version_bytes{};

      stream.read(version_bytes.data(), static_cast<std::streamsize>(version_bytes.size()));
      std::memcpy(&version, version_bytes.data(), sizeof(version));
   }

   if (version != 1 && version != BLOB_FORMAT_VERSION) {
      return "error:Unsupported file version " + std::to_string(version);
   }

   std::string content;
   content.resize(
     static_cast<std::size_t>(size) - ((version == 1) ? 0 : sizeof(version))
   );  // Adjust size for version header if present

   stream.read(
     content.data(),
     static_cast<std::streamsize>(content.size())  // NOLINT(*-narrowing-conversions)
   );

   if (!stream.good() && !stream.eof()) {
      return "error:Could not read data from file";
   }

   return "data:" + std::to_string(version) + ":" + content;
}

std::optional<std::string>
WasmHandler::OnStoreBlobEvent(std::string_view request_id, std::string_view buffer) {
   auto payload_opt = ParsePayload(buffer);
   if (!payload_opt.has_value()) {
      return "error:Invalid payload format";
   }

   return SaveBlobEntry(*payload_opt);
}

std::optional<std::string>
WasmHandler::OnDeleteBlobEvent(std::string_view request_id, std::string_view buffer) {
   auto payload_opt = ParsePayload(buffer);
   if (!payload_opt.has_value()) {
      return "error:Invalid payload format";
   }

   return std::string{DeleteBlobEntry(payload_opt->key_)};
}

std::optional<std::string>
WasmHandler::OnGetBlobEvent(std::string_view request_id, std::string_view buffer) {
   auto payload_opt = ParsePayload(buffer);
   if (!payload_opt.has_value()) {
      return "error:Invalid payload format";
   }

   auto content_opt = LoadBlobEntry(payload_opt->key_);
   if (content_opt.starts_with("error:")) {
      return content_opt;  // Propagate error message
   }

   if (!content_opt.starts_with(DATA_RESPONSE_PREFIX)) {
      return "error:Unexpected response format from LoadBlobEntry";
   }

   auto response_payload =
     BuildPayload(payload_opt->key_, content_opt.substr(DATA_PREFIX_LENGTH));  // Remove prefix
   return "data:" + response_payload;
}
