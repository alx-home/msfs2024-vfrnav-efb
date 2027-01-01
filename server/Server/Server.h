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

#include "Registry/Registry.h"
#include "Server/WebSockets/Messages/Messages.h"
#include "WebSockets/EFBConnections.h"
#include "Window/template/Window.h"
#include <jspronet/http/HttpRequestParser.h>
#include <jspronet/server/Server.h>
#include <jspronet/websocket/WebSocketStream.h>

#include <utils/MessageQueue.h>
#include <utils/Pool.h>
#include <promise/CVPromise.h>
#include <promise/promise.h>
#include <minwindef.h>

#include <condition_variable>
#include <functional>
#include <map>
#include <memory>
#include <mutex>
#include <shared_mutex>
#include <utility>
#include <variant>
#include <vector>

/** @brief Forward declaration. */
template <class TYPE>
class Resolvers
   : public std::vector<std::pair<
       std::shared_ptr<promise::Resolve<TYPE> const>,
       std::shared_ptr<promise::Reject const>>> {
public:
   /** @brief Type alias. */
   using Vector = std::vector<std::pair<
     std::shared_ptr<promise::Resolve<TYPE> const>,
     std::shared_ptr<promise::Reject const>>>;
   using typename Vector::value_type;

   Resolvers() = default;
   /** @brief Release resources. */
   ~Resolvers() noexcept;

   Resolvers(Resolvers const&)            = delete;
   Resolvers& operator=(Resolvers const&) = delete;
   Resolvers(Resolvers&&)                 = delete;
   Resolvers& operator=(Resolvers&&)      = delete;

   /** @brief Reject all pending resolvers with a disconnect error.
    *
    * @throws std::bad_alloc If rejecting a resolver cannot allocate its error. */
   void RejectAll() noexcept(false);
};

#include "Resolvers.inl"

class Main;
/** @brief Server declaration. */
struct Server : public MessageQueue<true> {
   /** @brief Server declaration.
    *
    * @param main Owning application.
    * @throws std::runtime_error If the worker thread cannot start. */
   Server(Main& main) noexcept(false);
   ~Server() noexcept override;
   Server(Server const&)            = delete;
   Server& operator=(Server const&) = delete;
   Server(Server&&)                 = delete;
   Server& operator=(Server&&)      = delete;

   /** @brief Type alias. */
   using Lock = std::variant<
     std::reference_wrapper<std::unique_lock<std::shared_mutex> const>,
     std::reference_wrapper<std::shared_lock<std::shared_mutex> const>>;

   /** @brief MessageHandler declaration. */
   class MessageHandler : public std::function<void(std::size_t id, ws::Message)> {
   public:
      using std::function<void(std::size_t id, ws::Message)>::function;

      /** @brief DEFAULT_LATITUDE declaration. */
      static constexpr double DEFAULT_LATITUDE = -1000;
      /** @brief DEFAULT_LONGITUDE declaration. */
      static constexpr double DEFAULT_LONGITUDE = -1000;

      /** @brief lat declaration. */
      double lat_{DEFAULT_LATITUDE};
      /** @brief lon declaration. */
      double lon_{DEFAULT_LONGITUDE};
   };

   /** @brief Return the configured server port.
    *
    * @return Configured port number.
    * @throws std::bad_optional_access If registry settings have no port value. */
   uint16_t GetPort() const noexcept(false);
   /** @brief Return the current server state.
    *
    * @param lock Held shared lock.
    * @return Server state string view. */
   ServerState GetState(Lock) const noexcept(false);
   /** @brief Update the configured server port and notify watchers.
    *
    * @param port New port number.
    * @throws std::bad_optional_access If registry settings have no port value. */
   void SetServerPort(uint16_t) noexcept(false);

   /** @brief Notify state watchers of the current state.
    *
    * @throws std::system_error If the shared lock cannot be acquired. */
   void FlushState() noexcept(false);
   /** @brief Reject all pending state watchers. */
   void RejectAll() noexcept(false);
   /** @brief Notify state watchers with a new state.
    *
    * @param state New state.
    * @param lock Held lock protecting state. */
   void Notify(ServerState state, Lock) noexcept(false);

   /** @brief Close all active WebSocket connections. */
   void CloseSockets() noexcept;

   /** @brief Restart the listener with the currently configured port. */
   void Switch() noexcept;
   /** @brief Stop the server listener and join its worker. */
   void Shutdown() noexcept;
   /** @brief Start the server listener on its worker thread. */
   void Start() noexcept;

   /**
    * @brief Persist every synchronised leaf and its timestamp.
    *
    * @throws std::filesystem::filesystem_error when the file cannot be written.
    */
   void SaveSyncedSettings() const noexcept(false);

   /**
    * @brief Read the synchronised leaves written by a previous session.
    *
    * A missing, unreadable or malformed file is logged and leaves the store empty, so a
    * corrupted file cannot stop the server from starting.
    */
   void LoadSyncedSettings() noexcept(false);

   /**
    * @brief Merge a client's changed leaves into the stored state and relay the outcome.
    *
    * The most recent value of each path wins, and an empty list asks for the whole state.
    *
    * @param id Requester receiving the leaves it has to adopt.
    * @param message Incoming `__SYNC_SETTINGS__` payload.
    * @throws std::bad_alloc If decoded entries or messages cannot be allocated. */
   void HandleSyncSettings(std::size_t id, ws::Message&& message) noexcept(false);

   /** @brief HandleSetLang declaration.
    *
    * @param message Incoming language payload.
    * @throws std::bad_alloc If stored or broadcast language data cannot be allocated. */
   void HandleSetLang(ws::Message&& message) noexcept(false);
   /** @brief HandleGetLang declaration.
    *
    * @param id Requesting client id.
    * @param message Incoming request payload.
    * @throws std::bad_alloc If reply messages cannot be allocated. */
   void HandleGetLang(std::size_t id, ws::Message&& message) noexcept(false);
   /** @brief HandleWatchLang declaration.
    *
    * @param id Requesting client id.
    * @param message Incoming request payload.
    * @throws std::bad_alloc If reply messages cannot be allocated. */
   void HandleWatchLang(std::size_t id, ws::Message&& message) noexcept(false);

   /** @brief Dispatch one incoming WebSocket message.
    *
    * @param id Client id.
    * @param message Incoming message.
    * @return Whether a handler consumed the message.
    * @throws std::bad_alloc If dispatch metadata cannot be allocated. */
   bool VDispatchMessage(std::size_t id, ws::Message&& message) noexcept(false);
   /** @brief Register a message handler for a client id.
    *
    * @param id Client id.
    * @param message_handler Handler to register.
    * @throws std::bad_alloc If the handler map grows. */
   void SetMessageHandler(std::size_t id, MessageHandler&&) noexcept(false);
   /** @brief Remove a registered message handler.
    *
    * @param id Client id. */
   void UnsetMessageHandler(std::size_t id) noexcept(false);

   /** @brief Register a watcher for server state changes.
    *
    * @param resolve Resolver receiving state updates.
    * @param reject Rejecter receiving terminal failures.
    * @throws std::bad_alloc If the watcher list grows. */
   void WatchServerState(Resolve<ServerState> const& resolve, Reject const& reject) noexcept(false);

   /** @brief main declaration. */
   Main& main_;
   /** @brief running declaration. */
   bool running_ = false;
   /** @brief Member declaration. */
   mutable std::shared_mutex mutex_{};
   /** @brief Member declaration. */
   std::condition_variable_any cv_{};
   /** @brief resolvers declaration. */
   Resolvers<ServerState> resolvers_{};
   /** @brief efb_connected declaration. */
   bool efb_connected_{false};
   /** @brief want_run declaration. */
   bool want_run_{[]() {
      auto& registry = registry::Get();
      return *registry.alx_home_->settings_->auto_start_server_;
   }()};

   /**
    * @brief HTTP and WebSocket server, owned while the listener is up.
    *
    * The library runs the accept loop, keeps alive, deadlines and the connection ceiling; this
    * class only supplies the two handlers below and the lifecycle around them.
    */
   std::shared_ptr<transport::Server> http_{};

   class EFBWebSocket;

   /** @brief Member declaration. */
   std::unordered_map<std::size_t, MessageHandler> message_handlers_{};
   /** @brief efb_sockets declaration. */
   EFBConnections<EFBWebSocket> efb_sockets_{};
   /** @brief Member declaration. */
   std::vector<std::shared_ptr<EFBWebSocket>> web_sockets_{};

   /** @brief Most recent value and timestamp of every synchronised leaf, keyed by dotted
    *  path. */
   std::map<std::string, ws::msg::settings::Entry> synced_settings_{};

   // Must stays at the end
   /** @brief Member declaration. */
   std::jthread thread_{};

private:
   /** @brief Run one server start/stop cycle on the requested port.
    *
    * @param lock Held lock guarding lifecycle state.
    * @throws std::exception Any transport startup or event-loop failure. */
   void RunOnPort(std::unique_lock<std::shared_mutex>& lock) noexcept(false);

   /** @brief Run the server lifecycle loop on its worker thread.
    *
    * @param stoken Stop token requesting shutdown.
    * @throws std::exception Any transport startup or event-loop failure. */
   void RunThread(std::stop_token stoken) noexcept(false);

   /** @brief Apply one client's synchronised settings payload.
    *
    * @param id Client id.
    * @param message Incoming settings snapshot or delta.
    * @throws std::bad_alloc If decoded settings cannot be allocated. */
   void ApplySyncSettings(std::size_t id, ws::Message const& message) noexcept(false);

   /** @brief Send entries newer than the supplied watermark to a client.
    *
    * @param id Client id.
    * @param since Watermark of the last sent entry.
    * @throws std::bad_alloc If outgoing messages cannot be allocated. */
   void SendSyncedSince(std::size_t id, std::uint64_t since) noexcept(false);

   /** @brief Merge client entries and broadcast winners and personal values.
    *
    * @param id Sending client id.
    * @param entries Client entries to merge.
    * @throws std::bad_alloc If outgoing messages or maps cannot be allocated. */
   void MergeSyncedEntries(
     std::size_t                                  id,
     std::vector<ws::msg::settings::Entry> const& entries
   ) noexcept(false);

   /** @brief Answer one HTTP request with the embedded web application.
    *
    * @param request Incoming HTTP request.
    * @return HTTP response.
    * @throws std::bad_alloc If the response body cannot be allocated. */
   static transport::HttpResponse Respond(transport::Server::Request const& request) noexcept(
     false
   );

   /** @brief Hand a connection to a WebSocket session and wait for it to finish.
    *
    * @param self Owning server.
    * @param request Incoming HTTP upgrade request.
    * @param socket Accepted connection socket.
    * @return Promise resolved when the session ends.
    * @throws std::exception Any transport or session initialization failure. */
   static Promise<void> Upgrade(
     Server&                                 self,
     transport::Server::Request const&       request,
     std::shared_ptr<transport::AsyncSocket> socket
   ) noexcept(false);

   /** @brief Handshake, identify the peer, then keep the connection until its session ends.
    *
    * @param self Owning server.
    * @param request Incoming HTTP upgrade request.
    * @param socket Accepted connection socket.
    * @return Promise resolved when the session ends.
    * @throws std::exception Any WebSocket handshake or session failure. */
   static Promise<void> UpgradeBody(
     Server&                                 self,
     transport::HttpRequest                  request,
     std::shared_ptr<transport::AsyncSocket> socket
   ) noexcept(false);
};

/** @brief Server::EFBWebSocket declaration. */
class Server::EFBWebSocket : public std::enable_shared_from_this<EFBWebSocket> {
public:
   /**
    * @brief Wrap an accepted WebSocket stream.
    *
    * @param server Application server owning the session.
    * @param stream Upgraded stream, already carrying the peer's identity.
    * @param web_browser Whether the peer is the web UI rather than the in-sim EFB.
    * @param closed Signalled when the session ends, so the upgrade handler can release the
    *        connection.
    */
   EFBWebSocket(
     Server&                                     server,
     std::shared_ptr<transport::WebSocketStream> stream,
     bool                                        web_browser,
     std::shared_ptr<CVPromise>                  closed
   ) noexcept(false);
   /** @brief Release resources. */
   ~EFBWebSocket() noexcept;
   EFBWebSocket(EFBWebSocket const&)            = delete;
   EFBWebSocket& operator=(EFBWebSocket const&) = delete;
   EFBWebSocket(EFBWebSocket&&)                 = delete;
   EFBWebSocket& operator=(EFBWebSocket&&)      = delete;

   /** @brief Start declaration.
    *
    * @throws std::exception Any transport or initial-message failure. */
   void Start() noexcept(false);
   /** @brief Stop declaration. */
   void Stop() noexcept(false);

   /** @brief VDispatchMessage declaration.
    *
    * @param id Sending client id.
    * @param message Incoming message.
    * @throws std::bad_alloc If handlers allocate data. */
   void VDispatchMessage(std::size_t id, ws::Message&& message) noexcept(false);
   /** @brief VSendMessage declaration.
    *
    * @param id Target client id.
    * @param message Outgoing message.
    * @throws std::bad_alloc If serialization allocates data. */
   void VSendMessage(std::size_t id, ws::Message&& message) noexcept(false);

private:
   /** @brief Run the session read loop until the socket closes.
    *
    * @param self Shared session handle.
    * @return Promise resolved when reading ends.
    * @throws std::exception Any transport failure. */
   static Promise<void> ReadLoop(std::shared_ptr<EFBWebSocket> self) noexcept(false);
   /** @brief Send one file payload to the requesting client.
    *
    * @param self Shared session handle.
    * @param requester Requesting client id.
    * @param file_id File correlation id.
    * @param file_data File contents.
    * @return Promise resolved when the file is sent.
    * @throws std::exception Any transport failure. */
   static Promise<void> SendFile(
     std::shared_ptr<EFBWebSocket> self,
     std::size_t                   requester,
     std::size_t                   file_id,
     std::string                   file_data
   ) noexcept(false);
   /** @brief Deserialize and dispatch one incoming message.
    *
    * @param data Raw message payload.
    * @throws std::bad_alloc If deserialization allocates data. */
   void OnMessage(std::string data) noexcept(false);
   /** @brief Route messages that are not handled by the common dispatcher.
    *
    * @param message Incoming message proxy.
    * @throws std::bad_alloc If routing metadata allocates data. */
   void HandleDirectMessage(ws::Proxy message) noexcept(false);
   /** @brief Handle an inbound file-open request.
    *
    * @param message Incoming message proxy.
    * @throws std::bad_alloc If routing metadata allocates data. */
   void HandleOpenFile(ws::Proxy message) noexcept(false);
   /** @brief Cancel every dialog still waiting for the user and forget them. */
   void CancelPendingDialogs() noexcept;
   /** @brief Forget a dialog once its promise completed.
    *
    * @param cancellation Cancellation handle of the dialog.
    */
   void UnregisterPendingDialog(std::shared_ptr<dialog::Cancellation> const& cancellation) noexcept;
   /** @brief Handle an inbound file transfer request.
    *
    * @param message Incoming message proxy.
    * @throws std::bad_alloc If routing metadata allocates data. */
   void HandleGetFile(ws::Proxy message) noexcept(false);
   /** @brief Handle an inbound file save request.
    *
    * @param message Incoming message proxy.
    * @throws std::bad_alloc If routing metadata allocates data. */
   void HandleSaveFile(ws::Proxy message) noexcept(false);
   /** @brief Dispatch one asynchronous file response.
    *
    * @param id Requester id.
    * @param response Response to send.
    * @throws std::bad_alloc If dispatch metadata allocates data. */
   void SendFileResponse(std::size_t id, ws::Message&& response) noexcept(false);
   /** @brief Handle routed messages sent with a requester id.
    *
    * @param message Incoming message proxy.
    * @throws std::bad_alloc If routing metadata allocates data. */
   void HandleRoutedMessage(ws::Proxy message) noexcept(false);
   /** @brief Handle a PDF processed acknowledgement.
    *
    * @param token PDF transfer token.
    * @throws std::bad_alloc If routing metadata allocates data. */
   void HandlePdfProcessed(std::size_t token) noexcept(false);
   /** @brief Broadcast a message to all other clients.
    *
    * @param message Incoming message proxy.
    * @throws std::bad_alloc If routing metadata allocates data. */
   void HandleBroadcast(ws::Proxy message) noexcept(false);
   /** @brief Send a message to one selected client.
    *
    * @param message Incoming message proxy.
    * @throws std::bad_alloc If routing metadata allocates data. */
   void HandleTargetedMessage(ws::Proxy message) noexcept(false);
   /** @brief Send browser or EFB initial state messages.
    *
    * @throws std::bad_alloc If outgoing messages allocate data. */
   void SendInitialMessages() noexcept(false);
   /** @brief Serialize and enqueue one application message, resolving after socket write.
    *
    * @param id Target client id.
    * @param message Outgoing message.
    * @return Promise resolved after socket write.
    * @throws std::bad_alloc If serialization allocates data. */
   Promise<void> QueueMessage(std::size_t id, ws::Message&& message) noexcept(false);
   /** @brief Log an asynchronous send failure and stop this connection.
    *
    * @param error Failure reported by the async write.
    * @throws std::bad_alloc If logging allocates data. */
   void HandleSendFailure(std::exception_ptr error) noexcept(false);
   /** @brief Tell the upgrade handler this session no longer owns the connection. */
   void NotifyClosed() noexcept;

   struct PendingDialogs {
      std::mutex                                         mutex_{};
      std::vector<std::shared_ptr<dialog::Cancellation>> cancellations_{};

      void Add(std::shared_ptr<dialog::Cancellation> const& cancellation) {
         std::scoped_lock lock{mutex_};
         cancellations_.push_back(cancellation);
      }

      void Remove(std::shared_ptr<dialog::Cancellation> const& cancellation) noexcept {
         std::scoped_lock lock{mutex_};
         std::erase(cancellations_, cancellation);
      }

      void CancelAll() noexcept {
         std::vector<std::shared_ptr<dialog::Cancellation>> pending{};
         {
            std::scoped_lock lock{mutex_};
            pending = std::move(cancellations_);
            cancellations_.clear();
         }

         for (auto const& cancellation : pending) {
            if (cancellation) {
               cancellation->Cancel();
            }
         }
      }
   };

   Server&     server_;
   bool        web_browser_{};
   std::size_t my_id_{1};

   PendingDialogs pending_dialogs_{};

   std::shared_ptr<transport::WebSocketStream> stream_;
   std::shared_ptr<CVPromise>                  closed_;
};
