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

#include "Registry/Registry.h"
#include "Utils/LaunchMode.h"
#include "Utils/FindMSFS.h"

#include <filesystem>
#include <fstream>
#include <optional>
#include <regex>

namespace launch_mode {
namespace {

class ExeXmlCursor {
public:
   explicit ExeXmlCursor(std::string_view data) noexcept
      : data_{data} {}

   [[nodiscard]] bool AtEnd() const noexcept { return index_ >= data_.size(); }
   /** @brief Return the current character, or '\0' once the cursor reached the end. */
   [[nodiscard]] char Current() const noexcept {
      if (AtEnd()) {
         return '\0';
      }

      // NOLINTNEXTLINE(cppcoreguidelines-pro-bounds-avoid-unchecked-container-access)
      return data_[index_];
   }
   void Advance() noexcept { ++index_; }

   void SkipSpace() noexcept {
      while (!AtEnd() && IsSpace(Current())) {
         ++index_;
      }
   }

   /** @brief Match a literal tag name at the current position, then consume its closing '>'.
    *
    * @param name Tag name to match.
    * @return Whether the name was matched and consumed. */
   [[nodiscard]] bool Find(std::string_view name) noexcept {
      SkipSpace();

      auto it2 = name.begin();
      for (; !AtEnd(); ++index_, ++it2) {
         if (it2 == name.end()) {
            SkipSpace();

            if (!AtEnd() && Current() == '>') {
               ++index_;
               return true;
            }

            return false;
         }

         if (Current() != *it2) {
            return false;
         }
      }
      return false;
   }

   /** @brief Find the closing tag matching a name and report its opening offset.
    *
    * @param name Closing tag name to find.
    * @param closing Receives the offset of the matching '<'.
    * @return Whether a closing tag was found. */
   [[nodiscard]] bool FindEnd(std::string_view name, std::size_t& closing) noexcept {
      for (; !AtEnd(); ++index_) {
         auto const end = index_;
         if (Current() != '<') {
            continue;
         }

         Advance();
         if (AtEnd()) {
            return false;
         }

         SkipSpace();
         if (!AtEnd() && Current() == '/') {
            Advance();
            SkipSpace();

            if (Find(name)) {
               closing = end;
               return true;
            }
         }
      }
      return false;
   }

   [[nodiscard]] std::size_t      Position() const noexcept { return index_; }
   void                           Seek(std::size_t position) noexcept { index_ = position; }
   [[nodiscard]] std::string_view Data() const noexcept { return data_; }

private:
   /** @brief Report whether a character is XML whitespace handled by this scanner. */
   static bool IsSpace(char value) noexcept {
      return value == ' ' || value == '\t' || value == '\n' || value == '\r';
   }

   std::string_view data_;
   std::size_t      index_{0};
};

std::string
Slice(std::string_view data, std::size_t begin, std::size_t end) {
   return std::string{data.substr(begin, end - begin)};
}

/** @brief Remove the matching Launch.Addon block, if the cursor currently sits inside one.
 *
 * @param cursor Cursor positioned after the opening Launch.Addon tag.
 * @param beg Offset where the surrounding whitespace of the block starts.
 * @return Updated XML text when the addon was removed, or std::nullopt otherwise.
 * @throws std::bad_alloc If building the updated XML text cannot allocate memory. */
std::optional<std::string>
RemoveMatchingAddon(ExeXmlCursor& cursor, std::size_t beg) noexcept(false) {
   auto const  data       = cursor.Data();
   auto const  launch_beg = cursor.Position();
   std::size_t closing{};
   if (!cursor.FindEnd("Launch.Addon", closing)) {
      return std::nullopt;
   }

   auto const after_launch = cursor.Position();
   cursor.Seek(launch_beg);

   while (!cursor.AtEnd() && cursor.Position() < after_launch) {
      if (cursor.Current() != '<') {
         cursor.Advance();
         continue;
      }

      cursor.Advance();
      if (!cursor.Find("Name")) {
         continue;
      }

      auto const  name_beg = cursor.Position();
      std::size_t name_closing{};
      if (!cursor.FindEnd("Name", name_closing)) {
         continue;
      }

      if (cursor.Position() >= closing) {
         continue;
      }

      if (data.substr(name_beg, name_closing - name_beg) != "MSFS2024 VFRNav' Server") {
         continue;
      }

      cursor.Seek(after_launch);
      cursor.SkipSpace();

      if (!cursor.AtEnd()) {
         return Slice(data, 0, beg) + Slice(data, cursor.Position(), data.size());
      }

      return Slice(data, 0, beg);
   }

   return std::nullopt;
}

/** @brief Decide whether a separator character starts a removable block.
 *
 * @param cursor Cursor to inspect and advance.
 * @return Whether scanning should continue. */
bool
SkipSeparator(ExeXmlCursor& cursor) noexcept {
   if (
     cursor.Current() != ' ' && cursor.Current() != '\t' && cursor.Current() != '\r'
     && cursor.Current() != '\n'
   ) {
      return true;
   }

   cursor.SkipSpace();
   return !cursor.AtEnd();
}

/** @brief Remove a VFRNav launch addon block from exe.xml text.
 *
 * @param data Original exe.xml contents.
 * @return Text with the addon removed, or the original text when absent.
 * @throws std::bad_alloc If the resulting string cannot be allocated. */
std::string
RemoveFromExeXml(std::string_view data) noexcept(false) {
   ExeXmlCursor cursor{data};
   while (!cursor.AtEnd()) {
      auto const beg = cursor.Position();
      if (!SkipSeparator(cursor)) {
         return std::string{data};
      }

      if (cursor.Current() == '<') {
         cursor.Advance();

         if (cursor.Find("Launch.Addon")) {
            if (auto removed = RemoveMatchingAddon(cursor, beg); removed) {
               return std::move(*removed);
            }
         }
      } else {
         cursor.Advance();
      }
   }

   return std::string{data};
}

/** @brief Append a VFRNav launch addon block to exe.xml text.
 *
 * @param data Original exe.xml contents.
 * @param path Installation directory containing the server executable.
 * @return Updated exe.xml contents.
 * @throws std::regex_error If a built-in regular expression fails to compile.
 * @throws std::bad_alloc If the updated XML text cannot be allocated. */
std::string
AddToExeXml(std::string_view data, std::string_view path) noexcept(false) {
   std::regex  reg{"(\r?\n)?</SimBase.Document>"};
   std::string replace_string{std::string_view{
     R"_(
       <Launch.Addon>
           <Disabled>False</Disabled>
           <ManualLoad>False</ManualLoad>
           <Name>MSFS2024 VFRNav' Server</Name>
           <Path>)_"
     + std::string{path} + R"_(\msfs2024-vfrnav_server.exe</Path>
           <CommandLine></CommandLine>
           <NewConsole>False</NewConsole>
       </Launch.Addon>
   </SimBase.Document>)_"
   }};

   std::regex formated{"^[ \t].*"};

   if (!std::regex_search(std::string{data}, formated)) {
      std::regex remove_trailing{R"((\r?\n *))"};
      replace_string = std::regex_replace(replace_string, remove_trailing, "");
   }

   return std::regex_replace(std::string{data}, reg, replace_string);
}

}  // namespace

/** @brief Configure or clean the exe.xml startup registration.
 *
 * @param clean Whether to remove the registration instead of writing it.
 * @return Empty vector on success, otherwise error fragments.
 * @throws std::bad_alloc If strings or vectors cannot be allocated.
 * @throws std::regex_error If exe.xml serialization fails to compile a regular expression.
 * @throws std::filesystem::filesystem_error If path construction accesses the filesystem. */
std::vector<std::string>
StartupImpl(bool clean) noexcept(false) {
   auto& registry = registry::Get();
   auto& settings = registry.alx_home_->settings_;

   auto const                  fsPath  = ::FindMSFS();
   std::filesystem::path const exePath = fsPath + "\\exe.xml";

   if (auto const Exists = std::filesystem::exists(exePath); !Exists && clean) {
      return {"Path not found : ", "\"" + exePath.string() + "\"", "Couldn't clean it !"};
   } else if (Exists) {
      std::string content;

      {
         std::ifstream file{exePath};

         file.seekg(0, std::ios::end);
         content.resize(file.tellg());
         file.seekg(0, std::ios::beg);

         file.read(
           content.data(),
           static_cast<std::streamsize>(content.size())  // NOLINT(*-narrowing-conversions)
         );
         content = content.data();

         content = RemoveFromExeXml(content);

         if (!clean) {
            content = AddToExeXml(content, *settings->destination_);
         }
      }

      std::ofstream file{exePath, std::ios::ate};
      file.write(
        content.data(),
        static_cast<std::streamsize>(content.size())  // NOLINT(*-narrowing-conversions)
      );

      settings->launch_mode_ = "Startup";
   } else {
      return {"Path not found : ", "\"" + exePath.string() + "'\""};
   }

   return {};
}

/** @brief Configure or clean the registry Run-key login registration.
 *
 * @param clean Whether to remove the registration instead of writing it.
 * @return Empty vector on success, otherwise error fragments.
 * @throws std::bad_alloc If strings or vectors cannot be allocated.
 * @throws std::format_error If the diagnostic message cannot be formatted. */
std::vector<std::string>
LoginImpl(bool clean) noexcept(false) {
   auto& registry = registry::Get();
   auto& settings = registry.alx_home_->settings_;

   auto& run = registry.current_version_->run_;

   if (clean) {
      if (auto const result = run->value_.DeleteValue(); result != S_OK) {
         return {std::format(
           "couldn't clean registry {}:{} ({})",
           run->FullPath(),
           std::string{run->value_.VALUE_NAME.value_.data()},
           result
         )};
      }
   } else {
      run->value_ = "\"" + *settings->destination_ + R"(\msfs2024-vfrnav_server.exe" --minimized)";
      settings->launch_mode_ = "Login";
   }

   return {};
}

/** @brief Remove any previously configured startup registration.
 *
 * @return Empty vector on success, otherwise error fragments.
 * @throws std::bad_alloc If strings or vectors cannot be allocated.
 * @throws std::regex_error If exe.xml serialization fails to compile a regular expression.
 * @throws std::filesystem::filesystem_error If path construction accesses the filesystem.
 * @throws std::format_error If a diagnostic message cannot be formatted. */
std::vector<std::string>
Never() noexcept(false) {
   auto& registry = registry::Get();
   auto& settings = registry.alx_home_->settings_;

   std::vector<std::string> error{};

   if (settings->launch_mode_) {
      if (*settings->launch_mode_ == "Startup") {
         error = StartupImpl(true);
      } else if (*settings->launch_mode_ == "Login") {
         error = LoginImpl(true);
      }
   }

   settings->launch_mode_ = "Never";
   return error;
}

/** @brief Configure or clean the startup registration.
 *
 * @param clean Whether to remove the registration instead of writing it.
 * @return Empty vector on success, otherwise error fragments.
 * @throws std::bad_alloc If strings or vectors cannot be allocated.
 * @throws std::regex_error If exe.xml serialization fails to compile a regular expression.
 * @throws std::filesystem::filesystem_error If path construction accesses the filesystem.
 * @throws std::format_error If a diagnostic message cannot be formatted. */
std::vector<std::string>
Startup(bool clean) noexcept(false) {
   auto error = Never();

   if (error.size()) {
      return error;
   } else {
      return StartupImpl(clean);
   }
}

/** @brief Configure or clean the login registration.
 *
 * @param clean Whether to remove the registration instead of writing it.
 * @return Empty vector on success, otherwise error fragments.
 * @throws std::bad_alloc If strings or vectors cannot be allocated.
 * @throws std::regex_error If exe.xml serialization fails to compile a regular expression.
 * @throws std::filesystem::filesystem_error If path construction accesses the filesystem.
 * @throws std::format_error If a diagnostic message cannot be formatted. */
std::vector<std::string>
Login(bool clean) noexcept(false) {
   auto error = Never();

   if (error.size()) {
      return error;
   } else {
      return LoginImpl(clean);
   }
}

}  // namespace launch_mode
