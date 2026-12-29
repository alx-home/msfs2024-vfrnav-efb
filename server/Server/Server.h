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
#include <shared_mutex>
#include <utility>
#include <variant>
#include <vector>

template <class TYPE>
class Resolvers
   : public std::vector<std::pair<
       std::shared_ptr<promise::Resolve<TYPE> const>,
       std::shared_ptr<promise::Reject const>>> {
public:
   using Vector = std::vector<std::pair<
     std::shared_ptr<promise::Resolve<TYPE> const>,
     std::shared_ptr<promise::Reject const>>>;
   using typename Vector::value_type;

   Resolvers() = default;
   ~Resolvers();

   Resolvers(Resolvers const&)            = delete;
   Resolvers& operator=(Resolvers const&) = delete;
   Resolvers(Resolvers&&)                 = delete;
   Resolvers& operator=(Resolvers&&)      = delete;

   void RejectAll();
};

#include "Resolvers.inl"

class Main;
struct Server : public MessageQueue<true> {
   Server(Main& main);
   ~Server() override;
   Server(Server const&)            = delete;
   Server& operator=(Server const&) = delete;
   Server(Server&&)                 = delete;
   Server& operator=(Server&&)      = delete;

   using Lock = std::variant<
     std::reference_wrapper<std::unique_lock<std::shared_mutex> const>,
     std::reference_wrapper<std::shared_lock<std::shared_mutex> const>>;

   class MessageHandler : public std::function<void(std::size_t id, ws::Message)> {
   public:
      using std::function<void(std::size_t id, ws::Message)>::function;

      static constexpr double DEFAULT_LATITUDE  = -1000;
      static constexpr double DEFAULT_LONGITUDE = -1000;

      double lat_{DEFAULT_LATITUDE};
      double lon_{DEFAULT_LONGITUDE};
   };

   uint16_t    GetPort() const;
   ServerState GetState(Lock) const;
   void        SetServerPort(uint16_t);

   void FlushState();
   void RejectAll();
   void Notify(ServerState state, Lock);

   void CloseSockets();

   void Switch();
   void Shutdown();
   void Start();

   /**
    * @brief Persist every synchronised leaf and its timestamp.
    *
    * @throws std::filesystem::filesystem_error when the file cannot be written.
    */
   void SaveSyncedSettings() const;

   /**
    * @brief Read the synchronised leaves written by a previous session.
    *
    * A missing, unreadable or malformed file is logged and leaves the store empty, so a
    * corrupted file cannot stop the server from starting.
    */
   void LoadSyncedSettings();

   /**
    * @brief Merge a client's changed leaves into the stored state and relay the outcome.
    *
    * The most recent value of each path wins, and an empty list asks for the whole state.
    *
    * @param id Requester receiving the leaves it has to adopt.
    * @param message Incoming `__SYNC_SETTINGS__` payload.
    */
   void HandleSyncSettings(std::size_t id, ws::Message&& message);

   void HandleSetLang(ws::Message&& message);
   void HandleGetLang(std::size_t id, ws::Message&& message);
   void HandleWatchLang(std::size_t id, ws::Message&& message);

   bool VDispatchMessage(std::size_t id, ws::Message&& message);
   void SetMessageHandler(std::size_t id, MessageHandler&&);
   void UnsetMessageHandler(std::size_t id);

   void WatchServerState(Resolve<ServerState> const& resolve, Reject const& reject);

   Main&                       main_;
   bool                        running_ = false;
   mutable std::shared_mutex   mutex_{};
   std::condition_variable_any cv_{};
   Resolvers<ServerState>      resolvers_{};
   bool                        efb_connected_{false};
   bool                        want_run_{[]() {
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

   std::unordered_map<std::size_t, MessageHandler> message_handlers_{};
   EFBConnections<EFBWebSocket>                    efb_sockets_{};
   std::vector<std::shared_ptr<EFBWebSocket>>      web_sockets_{};

   /** @brief Most recent value and timestamp of every synchronised leaf, keyed by dotted
    *  path. */
   std::map<std::string, ws::msg::settings::Entry> synced_settings_{};

   // Must stays at the end
   std::jthread thread_{};

private:
   /** @brief Answer one HTTP request with the embedded web application. */
   static transport::HttpResponse Respond(transport::Server::Request const& request);

   /** @brief Hand a connection to a WebSocket session and wait for it to finish. */
   static Promise<void> Upgrade(
     Server&                                 self,
     transport::Server::Request const&       request,
     std::shared_ptr<transport::AsyncSocket> socket
   );

   /** @brief Handshake, identify the peer, then keep the connection until its session ends. */
   static Promise<void> UpgradeBody(
     Server&                                 self,
     transport::HttpRequest                  request,
     std::shared_ptr<transport::AsyncSocket> socket
   );
};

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
   );
   ~EFBWebSocket();
   EFBWebSocket(EFBWebSocket const&)            = delete;
   EFBWebSocket& operator=(EFBWebSocket const&) = delete;
   EFBWebSocket(EFBWebSocket&&)                 = delete;
   EFBWebSocket& operator=(EFBWebSocket&&)      = delete;

   void Start() noexcept(false);
   void Stop() noexcept(false);

   void VDispatchMessage(std::size_t id, ws::Message&& message);
   void VSendMessage(std::size_t id, ws::Message&& message);

private:
   static Promise<void> ReadLoop(std::shared_ptr<EFBWebSocket> self);
   static Promise<void> SendFile(
     std::shared_ptr<EFBWebSocket> self,
     std::size_t                   requester,
     std::size_t                   file_id,
     std::string                   file_data
   );
   void OnMessage(std::string data);
   /** @brief Serialize and enqueue one application message, resolving after socket write. */
   Promise<void> QueueMessage(std::size_t id, ws::Message&& message);
   /** @brief Log an asynchronous send failure and stop this connection. */
   void HandleSendFailure(std::exception_ptr error);
   /** @brief Tell the upgrade handler this session no longer owns the connection. */
   void NotifyClosed() noexcept;

   Server&     server_;
   bool        web_browser_{};
   std::size_t my_id_{1};

   std::shared_ptr<transport::WebSocketStream> stream_;
   std::shared_ptr<CVPromise>                  closed_;
};
