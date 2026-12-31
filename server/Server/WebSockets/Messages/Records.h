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

#include <json/json.h>
#include <vector>

namespace ws::msg {

/** @brief Record declaration. */
struct Record {
   /** @brief Member declaration. */
   std::string name_{};
   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief active declaration. */
   bool active_{};
   /** @brief touchdown declaration. */
   double touchdown_{};
   /** @brief Member declaration. */
   std::vector<std::size_t> blobs_{};
   /** @brief size declaration. */
   double size_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"name", &Record::name_},
     js::_{"id", &Record::id_},
     js::_{"active", &Record::active_},
     js::_{"touchdown", &Record::touchdown_},
     js::_{"blobs", &Record::blobs_},
     js::_{"size", &Record::size_},
   };
};

/** @brief Records declaration. */
struct Records {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::vector<Record> records_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__RECORDS__", &Records::header_},

     js::_{"result", &Records::records_},
   };
};

/** @brief EditRecord declaration. */
struct EditRecord {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief Member declaration. */
   std::string name_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__EDIT_RECORD__", &EditRecord::header_},

     js::_{"id", &EditRecord::id_},
     js::_{"name", &EditRecord::name_},
   };
};

/** @brief RemoveRecord declaration. */
struct RemoveRecord {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__REMOVE_RECORD__", &RemoveRecord::header_},

     js::_{"id", &RemoveRecord::id_},
   };
};

/** @brief GetPlaneBlob declaration. */
struct GetPlaneBlob {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief Member declaration. */
   std::size_t blob_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__GET_PLANE_BLOB__", &GetPlaneBlob::header_},

     js::_{"id", &GetPlaneBlob::id_},
     js::_{"blob", &GetPlaneBlob::blob_},
   };
};

/** @brief GetRecords declaration. */
struct GetRecords {
   /** @brief header declaration. */
   bool header_{true};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__GET_RECORDS__", &GetRecords::header_},
   };
};

}  // namespace ws::msg

extern template void js::JsonImpl<ws::msg::EditRecord>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::GetPlaneBlob>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::Record>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::Records>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::RemoveRecord>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::GetRecords>(); ///< @brief Explicit central JSON instantiation declaration.
