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
#include <string>
#include <string_view>
#include <vector>

namespace tablet {
/** @brief FileSystem declaration. */
class FileSystem {
public:
   /** @brief Normalize text for case-insensitive simulator comparisons.
    *
    * @param text Text to normalize.
    *
    * @return Lowercase text.
    * @throws std::bad_alloc If the normalized string cannot be allocated. */
   static std::string Lower(std::string text) noexcept(false);

   /** @brief Remove configuration whitespace and enclosing quote characters.
    *
    * @param text Text to trim.
    *
    * @return Trimmed text.
    * @throws std::bad_alloc If the trimmed string cannot be allocated. */
   static std::string Trim(std::string text) noexcept(false);

   /** @brief Normalize a Windows path for long-path filesystem access.
    *
    * @param path Path to normalize.
    *
    * @return Extended-length path.
    * @throws std::filesystem::filesystem_error If path normalization fails.
    * @throws std::bad_alloc If the normalized path cannot be allocated. */
   static std::filesystem::path ExtendedPath(std::filesystem::path const& path) noexcept(false);

   /** @brief Reject symbolic links and reparse points in every path component.
    *
    * @param path Path to inspect.
    * @throws FleetError If a component is a symbolic link or reparse point.
    * @throws std::filesystem::filesystem_error If filesystem inspection fails. */
   static void SafePath(std::filesystem::path path) noexcept(false);

   /** @brief Read exact file bytes after checking path safety.
    *
    * @param path File to read.
    *
    * @return File bytes.
    * @throws FleetError If the file cannot be opened or read.
    * @throws std::bad_alloc If the file contents cannot be allocated. */
   static std::string ReadBytes(std::filesystem::path const& path) noexcept(false);

   /** @brief Read a configuration file and normalize supported Unicode encodings.
    *
    * @param path Configuration file to read.
    *
    * @return Normalized text.
    * @throws FleetError If the file cannot be read or decoded.
    * @throws std::bad_alloc If the normalized text cannot be allocated. */
   static std::string Read(std::filesystem::path const& path) noexcept(false);

   /** @brief Calculate the SHA-256 digest used by ownership verification.
    *
    * @param text Bytes to hash.
    *
    * @return Digest string.
    * @throws FleetError If the hashing provider cannot be initialized or used.
    * @throws std::bad_alloc If the returned digest cannot be allocated. */
   static std::string Hash(std::string_view text) noexcept(false);

   /** @brief Enumerate sorted regular files without following reparse points.
    *
    * @param root Directory to enumerate.
    *
    * @return Sorted file paths.
    * @throws FleetError If the directory or an entry is unsafe or unreadable.
    * @throws std::filesystem::filesystem_error If directory iteration fails.
    * @throws std::bad_alloc If the result vector cannot be allocated. */
   static std::vector<std::filesystem::path> Files(std::filesystem::path const& root) noexcept(
     false
   );

   /** @brief Validate a relative simulator path and reject traversal.
    *
    * @param text Simulator path to validate.
    *
    * @return Validated relative path.
    * @throws FleetError If the path is empty, absolute, or traverses outside its root.
    * @throws std::bad_alloc If the normalized path cannot be allocated. */
   static std::filesystem::path VirtualPath(std::string text) noexcept(false);

   /** @brief Find a readable dependency in the ordered content roots.
    *
    * @param roots Content roots in search order.
    * @param relative Relative dependency path.
    *
    * @return Resolved dependency path.
    * @throws FleetError If the dependency cannot be read in any root.
    * @throws std::filesystem::filesystem_error If path or file inspection fails. */
   static std::filesystem::path Resolve(
     std::vector<std::filesystem::path> const& roots,
     std::filesystem::path const&              relative
   ) noexcept(false);

   /** @brief Escape a value for an INI quoted string.
    *
    * @param input Value to escape.
    *
    * @return Escaped value.
    * @throws std::bad_alloc If the escaped string cannot be allocated. */
   static std::string QuoteIni(std::string_view input) noexcept(false);

   /** @brief Write exact package bytes using long-path support.
    *
    * @param path Destination file.
    * @param bytes Bytes to write.
    * @throws FleetError If the destination cannot be written.
    * @throws std::filesystem::filesystem_error If directory creation or path checks fail. */
   static void Write(std::filesystem::path const& path, std::string_view bytes) noexcept(false);

   /** @brief Format an aircraft container name for display.
    *
    * @param name Container name.
    *
    * @return Display name.
    * @throws std::bad_alloc If the display name cannot be allocated. */
   static std::string Pretty(std::string name) noexcept(false);

   /** @brief Best-effort removal of read-only flags during managed cleanup.
    *
    * @param root Directory tree to make writable. */
   static void MakeWritableTree(std::filesystem::path const& root) noexcept;
};
}  // namespace tablet
