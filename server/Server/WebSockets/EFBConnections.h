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

#include "Messages/Messages.h"

#include <algorithm>
#include <cassert>
#include <iostream>
#include <memory>
#include <optional>
#include <unordered_map>
#include <unordered_set>
#include <vector>

/** @brief Forward declaration. */
template <class SOCKET>
class EFBConnections {
public:
   /** @brief Connection declaration. */
   struct Connection {
      /** @brief Member declaration. */
      std::size_t id_;
      /** @brief Member declaration. */
      std::shared_ptr<SOCKET> socket_;
   };

   /** @brief Sockets operation. */
   auto const& Sockets() const { return sockets_; }
   /** @brief Empty declaration. */
   [[nodiscard]] bool Empty() const { return sockets_.empty(); }
   /** @brief Contains declaration. */
   [[nodiscard]] bool Contains(std::size_t id) const {
      return std::ranges::any_of(sockets_, [id](auto const& item) {
         return item.id_ == id;
      });
   }
   /** @brief Member declaration. */
   std::shared_ptr<SOCKET> Primary() const { return Empty() ? nullptr : sockets_.front().socket_; }

   /** @brief Add declaration. */
   void Add(std::size_t id, std::shared_ptr<SOCKET> socket) {
      assert(!Contains(id));
      sockets_.push_back({id, std::move(socket)});
   }

   /** @brief RemoveRequester declaration. */
   void RemoveRequester(std::size_t id) { uploads_.erase(id); }

   /** @brief Remove declaration. */
   void Remove(std::size_t id) {
      std::erase_if(sockets_, [id](auto const& item) {
         return item.id_ == id;
      });

      for (auto it = uploads_.begin(); it != uploads_.end();) {
         auto& upload = it->second;
         if (upload.waiting_.erase(id)) {
            std::cerr << "PDF upload interrupted by EFB disconnect for requester " << it->first
                      << std::endl;
            upload.failed_ = true;
         }
         if (upload.waiting_.empty()) {
            it = uploads_.erase(it);
         } else {
            ++it;
         }
      }
   }

   /** @brief Send declaration. */
   void Send(std::size_t requester, ws::Message message) {
      if (auto const nav = std::get_if<ws::msg::ExportNav>(&message)) {
         for (auto const& connection : sockets_) {
            connection.socket_->VDispatchMessage(requester, *nav);
         }
      } else if (auto const pdfs = std::get_if<ws::msg::ExportPdfs>(&message)) {
         RemoveRequester(requester);

         if (Empty()) {
            std::cerr << "Cannot upload PDFs: no EFB connected" << std::endl;
            return;
         }

         auto& upload  = uploads_[requester];
         upload.token_ = next_token_++;

         for (auto const& connection : sockets_) {
            upload.recipients_.push_back(connection.id_);
            upload.waiting_.insert(connection.id_);
            connection.socket_->VDispatchMessage(upload.token_, *pdfs);
         }
      } else if (auto const blob = std::get_if<ws::msg::PdfBlob>(&message)) {
         if (auto const it = uploads_.find(requester); it != uploads_.end()) {
            // New connections must not receive chunks without the batch header.
            for (auto const& connection : sockets_) {
               if (
                 std::ranges::find(it->second.recipients_, connection.id_)
                 != it->second.recipients_.end()
               ) {
                  connection.socket_->VDispatchMessage(it->second.token_, *blob);
               }
            }
         } else {
            std::cerr << "PDF chunk received without an active upload for requester " << requester
                      << std::endl;
         }
      } else if (auto const socket = Primary()) {
         socket->VDispatchMessage(requester, std::move(message));
      }
   }

   /** @brief Member declaration. */
   std::optional<std::size_t> Processed(std::size_t connection, std::size_t token) {
      for (auto it = uploads_.begin(); it != uploads_.end(); ++it) {
         auto& upload = it->second;

         if (upload.token_ == token) {
            if (upload.waiting_.erase(connection) && upload.waiting_.empty()) {
               auto const requester =
                 upload.failed_ ? std::nullopt : std::optional<std::size_t>{it->first};

               uploads_.erase(it);
               return requester;
            }

            return std::nullopt;
         }
      }
      return std::nullopt;
   }

private:
   struct Upload {
      std::size_t                     token_{};
      std::vector<std::size_t>        recipients_{};
      std::unordered_set<std::size_t> waiting_{};
      bool                            failed_{false};
   };

   std::vector<Connection>                 sockets_{};
   std::unordered_map<std::size_t, Upload> uploads_{};
   // Unique batch IDs keep delayed acknowledgements from completing a subsequent upload.
   std::size_t next_token_{3};
};
