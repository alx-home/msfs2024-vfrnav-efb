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

#pragma once

#include "window/FileDialog.h"
#include <json/json.h>

namespace ws::msg {

/** @brief FileExists declaration. */
struct FileExists {
   /** @brief Type alias. */
   using SELF = FileExists;

   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief Member declaration. */
   std::string path_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__FILE_EXISTS__", &SELF::header_},

     js::_{"id", &SELF::id_},
     js::_{"path", &SELF::path_},
   };
};

/** @brief FileExistsResponse declaration. */
struct FileExistsResponse {
   /** @brief Type alias. */
   using SELF = FileExistsResponse;

   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief result declaration. */
   bool result_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__FILE_EXISTS_RESPONSE__", &SELF::header_},

     js::_{"id", &SELF::id_},
     js::_{"result", &SELF::result_},
   };
};

/** @brief OpenFile declaration. */
struct OpenFile {
   /** @brief Type alias. */
   using SELF = OpenFile;

   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief Member declaration. */
   std::string path_{};
   /** @brief Member declaration. */
   std::vector<dialog::Filter> filters_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__OPEN_FILE__", &SELF::header_},

     js::_{"id", &SELF::id_},
     js::_{"path", &SELF::path_},
     js::_{"filters", &SELF::filters_},
   };
};

/** @brief OpenFileResponse declaration. */
struct OpenFileResponse {
   /** @brief Type alias. */
   using SELF = OpenFileResponse;

   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief result declaration. */
   std::string result_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__OPEN_FILE_RESPONSE__", &SELF::header_},

     js::_{"id", &SELF::id_},
     js::_{"result", &SELF::result_},
   };
};

/** @brief SaveFile declaration. */
struct SaveFile {
   /** @brief Type alias. */
   using SELF = SaveFile;

   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief Member declaration. */
   std::string name_{};
   /** @brief Member declaration. */
   std::vector<dialog::Filter> filters_{};
   /** @brief content declaration. */
   std::string content_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__SAVE_FILE__", &SELF::header_},

     js::_{"id", &SELF::id_},
     js::_{"name", &SELF::name_},
     js::_{"filters", &SELF::filters_},
     js::_{"content", &SELF::content_},
   };
};

/** @brief SaveFileResponse declaration. */
struct SaveFileResponse {
   /** @brief Type alias. */
   using SELF = SaveFileResponse;

   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief result declaration. */
   std::string result_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__SAVE_FILE_RESPONSE__", &SELF::header_},

     js::_{"id", &SELF::id_},
     js::_{"result", &SELF::result_},
   };
};

/** @brief GetFile declaration. */
struct GetFile {
   /** @brief Type alias. */
   using SELF = GetFile;

   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief Member declaration. */
   std::string path_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__GET_FILE__", &SELF::header_},

     js::_{"id", &SELF::id_},
     js::_{"path", &SELF::path_},
   };
};

/** @brief GetFileResponse declaration. */
struct GetFileResponse {
   /** @brief Type alias. */
   using SELF = GetFileResponse;

   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief Member declaration. */
   std::size_t num_blobs_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__GET_FILE_RESPONSE__", &SELF::header_},

     js::_{"id", &SELF::id_},
     js::_{"num_blobs", &SELF::num_blobs_},
   };
};

/** @brief FileBlob declaration. */
struct FileBlob {
   /** @brief Type alias. */
   using SELF = FileBlob;

   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t file_id_{};
   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief Member declaration. */
   std::string data_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__FILE_BLOB__", &SELF::header_},

     js::_{"file_id", &SELF::file_id_},
     js::_{"id", &SELF::id_},
     js::_{"data", &SELF::data_},
   };
};

}  // namespace ws::msg

extern template void js::JsonImpl<ws::msg::OpenFile>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::GetFile>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::FileBlob>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::FileExists>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::FileExistsResponse>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::OpenFileResponse>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::GetFileResponse>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::SaveFile>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::SaveFileResponse>(); ///< @brief Explicit central JSON instantiation declaration.
