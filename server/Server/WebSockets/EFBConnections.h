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

   /** @brief Return the active connections. */
   [[nodiscard]] auto const& Sockets() const noexcept { return sockets_; }
   /** @brief Return whether no connection is active. */
   [[nodiscard]] bool Empty() const noexcept { return sockets_.empty(); }
   /** @brief Return whether a connection id is active.
    *
    * @param id Connection id to find. */
   [[nodiscard]] bool Contains(std::size_t id) const noexcept {
      return std::ranges::any_of(sockets_, [id](auto const& item) {
         return item.id_ == id;
      });
   }
   /** @brief Return the primary EFB connection, or null when none is active. */
   [[nodiscard]] std::shared_ptr<SOCKET> Primary() const noexcept {
      return Empty() ? nullptr : sockets_.front().socket_;
   }

   /** @brief Add a connection.
    *
    * @param id Connection id.
    * @param socket Socket to register.
    * @throws std::bad_alloc If the connection list cannot grow. */
   void Add(std::size_t id, std::shared_ptr<SOCKET> socket) noexcept(false) {
      assert(!Contains(id));
      sockets_.push_back({id, std::move(socket)});
   }

   /** @brief Remove upload tracking for a requester.
    *
    * @param id Requester id. */
   void RemoveRequester(std::size_t id) noexcept { uploads_.erase(id); }

   /** @brief Remove a connection and fail its interrupted uploads.
    *
    * @param id Connection id. */
   void Remove(std::size_t id) noexcept {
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

   /** @brief Broadcast one message to the appropriate EFB connections.
    *
    * @param requester Requester id.
    * @param message Message to dispatch.
    * @throws std::bad_alloc If upload tracking or dispatch metadata cannot be allocated. */
   void Send(std::size_t requester, ws::Message message) noexcept(false) {
      if (auto const* nav = std::get_if<ws::msg::ExportNav>(&message)) {
         Broadcast(requester, *nav);
      } else if (auto const* pdfs = std::get_if<ws::msg::ExportPdfs>(&message)) {
         StartUpload(requester, *pdfs);
      } else if (auto const* blob = std::get_if<ws::msg::PdfBlob>(&message)) {
         ForwardBlob(requester, *blob);
      } else if (auto const socket = Primary()) {
         socket->VDispatchMessage(requester, std::move(message));
      }
   }

   /** @brief Mark one connection's PDF token as processed.
    *
    * @param connection Connection acknowledging the token.
    * @param token Upload token.
    * @return Requester id once all recipients processed the upload, or std::nullopt. */
   std::optional<std::size_t> Processed(std::size_t connection, std::size_t token) noexcept {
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
   /** @brief Broadcast a navigation message to all connections. */
   void Broadcast(std::size_t requester, ws::msg::ExportNav const& nav) noexcept(false) {
      for (auto const& connection : sockets_) {
         connection.socket_->VDispatchMessage(requester, nav);
      }
   }

   /** @brief Start tracking a PDF upload across all connections. */
   void StartUpload(std::size_t requester, ws::msg::ExportPdfs const& pdfs) noexcept(false) {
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
         connection.socket_->VDispatchMessage(upload.token_, pdfs);
      }
   }

   /** @brief Forward one PDF chunk to the upload recipients. */
   void ForwardBlob(std::size_t requester, ws::msg::PdfBlob const& blob) noexcept(false) {
      auto const it = uploads_.find(requester);
      if (it == uploads_.end()) {
         std::cerr << "PDF chunk received without an active upload for requester " << requester
                   << std::endl;
         return;
      }

      // New connections must not receive chunks without the batch header.
      for (auto const& connection : sockets_) {
         if (
           std::ranges::find(it->second.recipients_, connection.id_) != it->second.recipients_.end()
         ) {
            connection.socket_->VDispatchMessage(it->second.token_, blob);
         }
      }
   }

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
