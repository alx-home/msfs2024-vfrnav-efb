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

#include <optional>
#include <vector>

namespace ws::msg {

/** @brief Pdf declaration. */
struct Pdf {
   /** @brief Type alias. */
   using SELF = Pdf;

   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::string name_{};
   /** @brief Member declaration. */
   std::string id_{};
   /** @brief Member declaration. */
   std::size_t num_blobs_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"name", &SELF::name_},
     js::_{"id", &SELF::id_},
     js::_{"num_blobs", &SELF::num_blobs_},
   };
};

/** @brief ExportPdfs declaration. */
struct ExportPdfs {
   /** @brief Type alias. */
   using SELF = ExportPdfs;

   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::optional<std::size_t> id_{};
   /** @brief Member declaration. */
   std::vector<Pdf> pdfs_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__EXPORT_PDFS__", &SELF::header_},

     js::_{"id", &SELF::id_},
     js::_{"pdfs", &SELF::pdfs_},
   };
};

/** @brief PdfProcessed declaration. */
struct PdfProcessed {
   /** @brief Type alias. */
   using SELF = PdfProcessed;

   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::size_t id_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__PDF_PROCESSED__", &SELF::header_},
     js::_{"id", &SELF::id_},
   };
};

/** @brief PdfBlob declaration. */
struct PdfBlob {
   /** @brief Type alias. */
   using SELF = PdfBlob;

   /** @brief header declaration. */
   bool header_{true};

   /** @brief Member declaration. */
   std::optional<std::size_t> pdf_id_{};
   /** @brief Member declaration. */
   std::size_t document_{};
   /** @brief Member declaration. */
   std::size_t id_{};
   /** @brief Member declaration. */
   std::string data_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"__PDF_BLOB__", &SELF::header_},
     js::_{"pdf_id", &SELF::pdf_id_},
     js::_{"document", &SELF::document_},
     js::_{"id", &SELF::id_},
     js::_{"data", &SELF::data_},
   };
};

}  // namespace ws::msg

extern template void js::JsonImpl<ws::msg::PdfProcessed>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::Pdf>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::ExportPdfs>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<ws::msg::PdfBlob>(); ///< @brief Explicit central JSON instantiation declaration.
