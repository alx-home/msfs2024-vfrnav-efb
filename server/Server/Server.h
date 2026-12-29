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
   ~Resolvers();

   Resolvers(Resolvers const&)            = delete;
   Resolvers& operator=(Resolvers const&) = delete;
   Resolvers(Resolvers&&)                 = delete;
   Resolvers& operator=(Resolvers&&)      = delete;

   /** @brief RejectAll declaration. */
   void RejectAll();
};

#include "Resolvers.inl"

class Main;
/** @brief Server declaration. */
struct Server : public MessageQueue<true> {
   /** @brief Server declaration. */
   Server(Main& main);
   ~Server() override;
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
      static constexpr double DEFAULT_LATITUDE  = -1000;
      /** @brief DEFAULT_LONGITUDE declaration. */
      static constexpr double DEFAULT_LONGITUDE = -1000;

      /** @brief lat declaration. */
      double lat_{DEFAULT_LATITUDE};
      /** @brief lon declaration. */
      double lon_{DEFAULT_LONGITUDE};
   };

   /** @brief GetPort declaration. */
   uint16_t    GetPort() const;
   /** @brief GetState declaration. */
   ServerState GetState(Lock) const;
   /** @brief SetServerPort declaration. */
   void        SetServerPort(uint16_t);

   /** @brief FlushState declaration. */
   void FlushState();
   /** @brief RejectAll declaration. */
   void RejectAll();
   /** @brief Notify declaration. */
   void Notify(ServerState state, Lock);

   /** @brief CloseSockets declaration. */
   void CloseSockets();

   /** @brief Switch declaration. */
   void Switch();
   /** @brief Shutdown declaration. */
   void Shutdown();
   /** @brief Start declaration. */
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

   /** @brief HandleSetLang declaration. */
   void HandleSetLang(ws::Message&& message);
   /** @brief HandleGetLang declaration. */
   void HandleGetLang(std::size_t id, ws::Message&& message);
   /** @brief HandleWatchLang declaration. */
   void HandleWatchLang(std::size_t id, ws::Message&& message);

   /** @brief VDispatchMessage declaration. */
   bool VDispatchMessage(std::size_t id, ws::Message&& message);
   /** @brief SetMessageHandler declaration. */
   void SetMessageHandler(std::size_t id, MessageHandler&&);
   /** @brief UnsetMessageHandler declaration. */
   void UnsetMessageHandler(std::size_t id);

   /** @brief WatchServerState declaration. */
   void WatchServerState(Resolve<ServerState> const& resolve, Reject const& reject);

   /** @brief main declaration. */
   Main&                       main_;
   /** @brief running declaration. */
   bool                        running_ = false;
   /** @brief Member declaration. */
   mutable std::shared_mutex   mutex_{};
   /** @brief Member declaration. */
   std::condition_variable_any cv_{};
   /** @brief resolvers declaration. */
   Resolvers<ServerState>      resolvers_{};
   /** @brief efb_connected declaration. */
   bool                        efb_connected_{false};
   /** @brief want_run declaration. */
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

   /** @brief Member declaration. */
   std::unordered_map<std::size_t, MessageHandler> message_handlers_{};
   /** @brief efb_sockets declaration. */
   EFBConnections<EFBWebSocket>                    efb_sockets_{};
   /** @brief Member declaration. */
   std::vector<std::shared_ptr<EFBWebSocket>>      web_sockets_{};

   /** @brief Most recent value and timestamp of every synchronised leaf, keyed by dotted
    *  path. */
   std::map<std::string, ws::msg::settings::Entry> synced_settings_{};

   // Must stays at the end
   /** @brief Member declaration. */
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
   );
   /** @brief Release resources. */
   ~EFBWebSocket();
   EFBWebSocket(EFBWebSocket const&)            = delete;
   EFBWebSocket& operator=(EFBWebSocket const&) = delete;
   EFBWebSocket(EFBWebSocket&&)                 = delete;
   EFBWebSocket& operator=(EFBWebSocket&&)      = delete;

   /** @brief Start declaration. */
   void Start() noexcept(false);
   /** @brief Stop declaration. */
   void Stop() noexcept(false);

   /** @brief VDispatchMessage declaration. */
   void VDispatchMessage(std::size_t id, ws::Message&& message);
   /** @brief VSendMessage declaration. */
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
