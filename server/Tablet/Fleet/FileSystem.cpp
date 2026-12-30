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

#include "FileSystem.h"
#include "FleetError.h"
#include <windows.h>
#include <bcrypt.h>
#include <algorithm>
#include <array>
#include <cctype>
#include <climits>
#include <cstdio>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <sstream>

namespace tablet {
namespace fs = std::filesystem;

class HashProvider {
public:
   /** @brief Open the SHA-256 algorithm provider or report initialization failure.
    *
    * @throws FleetError If the provider cannot be opened. */
   HashProvider() noexcept(false);

   /** @brief Release the owned BCrypt algorithm provider. */
   ~HashProvider() noexcept;

   /** @brief Disallow copying the owned provider. */
   HashProvider(HashProvider const&) = delete;

   /** @brief Disallow assignment of the owned provider. */
   HashProvider& operator=(HashProvider const&) = delete;

   /** @brief Disallow moving the owned provider. */
   HashProvider(HashProvider&&) = delete;

   /** @brief Disallow move-assigning the owned provider. */
   HashProvider& operator=(HashProvider&&) = delete;

   /** @brief Borrow the algorithm handle for a hash operation. */
   [[nodiscard]] BCRYPT_ALG_HANDLE Get() const noexcept;

private:
   BCRYPT_ALG_HANDLE handle_{};
};

HashProvider::HashProvider() noexcept(false) {
   if (BCryptOpenAlgorithmProvider(&handle_, BCRYPT_SHA256_ALGORITHM, nullptr, 0) < 0) {
      throw FleetError(FleetError::Code::SHA256_INIT_FAILED);
   }
}

HashProvider::~HashProvider() noexcept { BCryptCloseAlgorithmProvider(handle_, 0); }

BCRYPT_ALG_HANDLE
HashProvider::Get() const noexcept { return handle_; }

std::string
FileSystem::Lower(std::string text) noexcept(false) {
   std::ranges::transform(text, text.begin(), [](unsigned char ch) {
      return static_cast<char>(std::tolower(ch));
   });
   return text;
}

std::string
FileSystem::Trim(std::string text) noexcept(false) {
   auto first{text.find_first_not_of(" \t\r\n\"")};
   if (first == std::string::npos) {
      return {};
   }

   auto last{text.find_last_not_of(" \t\r\n\"")};
   if (last == std::string::npos || last < first) {
      return {};
   }

   return text.substr(first, last - first + 1);
}

fs::path
FileSystem::ExtendedPath(fs::path const& path) noexcept(false) {
   auto absolute{fs::absolute(path).lexically_normal().native()};
   if (absolute.starts_with(L"\\\\?\\")) {
      return fs::path{absolute};
   }

   if (absolute.starts_with(L"\\\\")) {
      return fs::path{L"\\\\?\\UNC\\" + absolute.substr(2)};
   }

   return fs::path{L"\\\\?\\" + absolute};
}

void
FileSystem::SafePath(fs::path path) noexcept(false) {
   for (; !path.empty(); path = path.parent_path()) {
      auto attributes{GetFileAttributesW(path.c_str())};
      if (attributes != INVALID_FILE_ATTRIBUTES && (attributes & FILE_ATTRIBUTE_REPARSE_POINT)) {
         throw FleetError(FleetError::Code::REPARSE_PATH_UNSUPPORTED, path);
      }

      if (path == path.parent_path()) {
         break;
      }
   }
}

std::string
FileSystem::ReadBytes(fs::path const& path) noexcept(false) {
   FileSystem::SafePath(path);

   std::ifstream input{FileSystem::ExtendedPath(path), std::ios::binary};
   if (!input) {
      throw FleetError(FleetError::Code::CANNOT_READ_FILE, path);
   }

   std::ostringstream result{};

   result << input.rdbuf();
   if (input.bad()) {
      throw FleetError(FleetError::Code::READ_FAILED, path);
   }

   return result.str();
}

std::string
FileSystem::Read(fs::path const& path) noexcept(false) {
   auto text{FileSystem::ReadBytes(path)};
   if (text.starts_with("\xFF\xFE")) {
      if (text.size() % 2) {
         throw FleetError(FleetError::Code::INVALID_UTF16_FILE, path);
      }

      std::wstring wide{};

      constexpr unsigned int UTF16_LOW_BYTE_SHIFT{8};
      for (std::size_t n{2}; n < text.size(); n += 2) {
         wide += static_cast<wchar_t>(
           static_cast<unsigned char>(text.at(n))
           | static_cast<unsigned char>(text.at(n + 1)) << UTF16_LOW_BYTE_SHIFT
         );
      }

      int size{WideCharToMultiByte(
        CP_UTF8,
        WC_ERR_INVALID_CHARS,
        wide.data(),
        static_cast<int>(wide.size()),
        nullptr,
        0,
        nullptr,
        nullptr
      )};
      if (!size && !wide.empty()) {
         throw FleetError(FleetError::Code::INVALID_UTF16_CONFIG, path);
      }

      text.resize(size);
      WideCharToMultiByte(
        CP_UTF8,
        WC_ERR_INVALID_CHARS,
        wide.data(),
        static_cast<int>(wide.size()),
        text.data(),
        size,
        nullptr,
        nullptr
      );
   }

   if (text.starts_with("\xEF\xBB\xBF")) {
      text.erase(0, 3);
   }

   return text;
}

std::string
FileSystem::Hash(std::string_view text) noexcept(false) {
   constexpr std::size_t SHA256_DIGEST_SIZE{32};

   HashProvider                                  algorithm{};
   std::array<unsigned char, SHA256_DIGEST_SIZE> output{};
   std::string                                   mutable_text{text};
   if (
     mutable_text.size() > ULONG_MAX
     || BCryptHash(
          algorithm.Get(),
          nullptr,
          0,
          reinterpret_cast<PUCHAR>(  // NOLINT(cppcoreguidelines-pro-type-reinterpret-cast)
            mutable_text.data()
          ),
          static_cast<ULONG>(mutable_text.size()),
          output.data(),
          static_cast<ULONG>(output.size())
        ) < 0
   ) {
      throw FleetError(FleetError::Code::SHA256_FAILED);
   }

   std::ostringstream stream{};

   for (auto byte : output) {
      stream << std::hex << std::setw(2) << std::setfill('0') << +byte;
   }

   return stream.str();
}

std::vector<fs::path>
FileSystem::Files(fs::path const& root) noexcept(false) {
   FileSystem::SafePath(root);

   std::vector<fs::path> result{};

   for (auto const& entry : fs::recursive_directory_iterator{root}) {
      FileSystem::SafePath(entry.path());
      if (entry.is_regular_file()) {
         result.push_back(entry.path());
      }
   }

   std::ranges::sort(result);
   return result;
}

fs::path
FileSystem::VirtualPath(std::string text) noexcept(false) {
   if (text.empty()) {
      throw FleetError(FleetError::Code::EMPTY_VIRTUAL_PATH);
   }

   std::ranges::replace(text, '/', '\\');

   fs::path result{text};
   if (result.is_absolute() || result.has_root_name()) {
      throw FleetError(FleetError::Code::ABSOLUTE_ATTACHMENT_PATH);
   }

   for (auto const& part : result) {
      if (part == ".." || part == ".") {
         throw FleetError(FleetError::Code::ATTACHMENT_TRAVERSAL);
      }
   }

   return result;
}

fs::path
FileSystem::Resolve(std::vector<fs::path> const& roots, fs::path const& relative) noexcept(false) {
   for (auto const& root : roots) {
      auto target{root / relative};

      FileSystem::SafePath(target);
      if (fs::is_regular_file(target)) {
         return target;
      }
   }

   throw FleetError(FleetError::Code::DEPENDENCY_NOT_READABLE, relative);
}

std::string
FileSystem::QuoteIni(std::string_view input) noexcept(false) {
   std::string out{"\""};

   for (char ch : input) {
      if (ch == '"') {
         out += '\\';
      }

      out += ch;
   }

   out += '"';
   return out;
}

void
FileSystem::Write(fs::path const& path, std::string_view bytes) noexcept(false) {
   auto target{FileSystem::ExtendedPath(path)};

   fs::create_directories(target.parent_path());

   try {
      std::ofstream out{};

      out.exceptions(std::ios::badbit | std::ios::failbit);
      out.open(target, std::ios::binary | std::ios::trunc);
      out.write(bytes.data(), static_cast<std::streamsize>(bytes.size()));
      out.close();
   } catch (std::ios_base::failure const& error) {
      throw FleetError(FleetError::Code::CANNOT_WRITE_PATCH_FILE, path, error.what());
   }
}

std::string
FileSystem::Pretty(std::string name) noexcept(false) {
   std::ranges::replace(name, '_', ' ');
   std::ranges::replace(name, '-', ' ');

   bool upper{true};

   for (char& ch : name) {
      if (upper && std::isalpha(static_cast<unsigned char>(ch))) {
         ch = static_cast<char>(std::toupper(static_cast<unsigned char>(ch)));
      }

      upper = ch == ' ';
   }

   return name;
}

void
FileSystem::MakeWritableTree(fs::path const& root) noexcept {
   try {
      for (auto const& file : FileSystem::Files(root)) {
         std::error_code ec{};

         fs::permissions(file, fs::perms::owner_write, fs::perm_options::add, ec);

         if (ec) {
            std::cerr << "Cannot make managed file writable: " << file << ": " << ec.message()
                      << '\n';
         }
      }
   } catch (std::exception const& error) {
      static_cast<void>(std::fputs("Cannot prepare managed directory for cleanup: ", stderr));
      static_cast<void>(std::fputs(error.what(), stderr));
      static_cast<void>(std::fputc('\n', stderr));
   } catch (...) {
      static_cast<void>(std::fputs("Cannot prepare managed directory for cleanup\n", stderr));
   }
}
}  // namespace tablet
