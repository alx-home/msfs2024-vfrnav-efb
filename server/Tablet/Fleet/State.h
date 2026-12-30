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

#include "../Fleet.h"
#include <filesystem>
#include <map>
#include <optional>
#include <string>
#include <vector>

namespace tablet {
/** @brief Relative path and digest used to verify a managed package file. */
struct FileHash {
   /** @brief Member declaration. */
   std::string path_{};
   /** @brief Member declaration. */
   std::string hash_{};
};

/** @brief Captured stock source and its origin and digest for overlay verification. */
struct StockFile {
   /** @brief Member declaration. */
   std::string path_{};
   /** @brief Member declaration. */
   std::string origin_{};
   /** @brief Member declaration. */
   std::string hash_{};
   /** @brief Member declaration. */
   std::string text_{};
};

/** @brief Stored ownership and provenance metadata for a generated overlay. */
struct Ownership {
   /** @brief owner_ declaration. */
   std::string owner_{};
   /** @brief package_ declaration. */
   std::string package_{};
   /** @brief container_ declaration. */
   std::string container_{};
   /** @brief efb_ declaration. */
   std::string efb_{};
   /** @brief schema_ declaration. */
   unsigned schema_{};
   /** @brief files_ declaration. */
   std::vector<FileHash> files_{};
   /** @brief stock_ declaration. */
   std::vector<StockFile> stock_{};
   /** @brief generator_ declaration. */
   std::vector<FileHash> generator_{};
};

/** @brief Planned aircraft overlay, collected stock inputs, and previous ownership. */
struct Plan {  // NOLINT(bugprone-exception-escape): default construction follows std::map contract.
   /** @brief info_ declaration. */
   Aircraft info_{};
   /** @brief root_ declaration. */
   std::filesystem::path root_{};
   /** @brief aircraft_ declaration. */
   std::filesystem::path aircraft_{};
   /** @brief files_ declaration. */
   std::map<std::string, std::string> files_{};
   /** @brief stock_ declaration. */
   std::map<std::string, StockFile> stock_{};
   /** @brief previous_ declaration. */
   std::optional<Ownership> previous_{};
};
}  // namespace tablet
