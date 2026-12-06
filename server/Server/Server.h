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
#include "WebSockets/Messages/Fuel.h"
#include "WebSockets/EFBConnections.h"
#include "Window/template/Window.h"
#include <promise-http/AsyncSocket.h>
#include <promise-http/HttpRequestParser.h>
#include <promise-http/SocketReadiness.h>
#include <promise-http/SocketPlatform.h>
#include <promise-http/WebSocketStream.h>

#include <utils/MessageQueue.h>
#include <utils/Pool.h>
#include <promise/promise.h>
#include <minwindef.h>

#include <condition_variable>
#include <functional>
#include <memory>
#include <shared_mutex>
#include <utility>
#include <variant>
#include <vector>
#include <deque>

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

   void RejectAll();
};

#include "Resolvers.inl"

class Main;
struct Server : public MessageQueue<true> {
   Server(Main& main);
   ~Server() override;

   using Lock = std::variant<
     std::reference_wrapper<std::unique_lock<std::shared_mutex> const>,
     std::reference_wrapper<std::shared_lock<std::shared_mutex> const>>;

   class MessageHandler : public std::function<void(std::size_t id, ws::Message)> {
   public:
      using std::function<void(std::size_t id, ws::Message)>::function;

      double lat_{-1000};
      double lon_{-1000};
   };

   uint16_t    GetPort() const;
   ServerState GetState(Lock) const;
   void        SetServerPort(uint16_t);

   void FlushState();
   void RejectAll();
   void Notify(ServerState state, Lock);

   void CloseSockets();

   void Switch();
   void Stop();
   void Start();

   void SaveFuelPresets() const;
   void LoadFuelPresets();

   void SaveDeviationPresets() const;
   void LoadDeviationPresets();

   void HandleFuelPresets(std::size_t id, ws::Message&& message);
   void HandleFuelCurve(std::size_t id, ws::Message&& message);
   void HandleDefaultFuelPreset(std::size_t id, ws::Message&& message);
   void HandleGetFuelPresets(std::size_t id);

   void HandleDeviationPresets(std::size_t id, ws::Message&& message);
   void HandleDeviationCurve(std::size_t id, ws::Message&& message);
   void HandleDefaultDeviationPreset(std::size_t id, ws::Message&& message);
   void HandleGetDeviationPresets(std::size_t id);

   void HandleSetLang(ws::Message&& message);
   void HandleGetLang(std::size_t id, ws::Message&& message);
   void HandleWatchLang(std::size_t id, ws::Message&& message);

   /** @brief Adopt and begin parsing one accepted native TCP socket. */
   void                                                  Accept(transport::NativeSocket socket);
   [[nodiscard]] std::shared_ptr<transport::AsyncSocket> AdoptSocket(
     transport::NativeSocket socket
   );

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

   struct Tcp {
      /** @brief Bind and listen on the configured IPv4 port. */
      explicit Tcp(std::uint16_t port);
      /** @brief Stop accepting and close the listener after its thread exits. */
      ~Tcp();
      /** @brief Start the native accept loop. */
      void StartAccepting(Server& server);
      /** @brief Request accept-loop shutdown and wake its poll. */
      void StopAccepting();
      /** @brief Join the accept loop after StopAccepting has been requested. */
      void Wait();

      Pool<true, 10>             io_pool_{"Server IO"};
      transport::SocketReadiness readiness_{io_pool_};
      transport::SocketPlatform  accept_platform_{};
      transport::NativeSocket    listener_{transport::SocketPlatform::INVALID};
      std::mutex                 connections_mutex_{};
      std::vector<std::weak_ptr<transport::AsyncSocket>> connections_{};
      std::atomic<bool>                                  stopping_{};
      std::mutex                                         accept_thread_mutex_{};
      std::jthread                                       accept_thread_{};
   };
   std::unique_ptr<Tcp> tcp_{};

   class WebSocket;
   class EFBWebSocket;
   class WebWebSocket;

   std::unordered_map<std::size_t, MessageHandler> message_handlers_{};
   EFBConnections<EFBWebSocket>                    efb_sockets_{};
   std::vector<std::shared_ptr<EFBWebSocket>>      web_sockets_{};

   std::unordered_map<std::string, ws::msg::fuel::Curves> fuel_presets_{};
   ws::msg::fuel::DefaultPreset                           default_fuel_preset_{};
   std::unordered_map<std::string, ws::msg::dev::Curve>   deviation_presets_{};
   ws::msg::dev::DefaultPreset                            default_deviation_preset_{};

   static std::vector<ws::msg::fuel::Curve> h125_curve_s;

   // Must stays at the end
   std::jthread thread_{};
};

class Server::WebSocket : public std::enable_shared_from_this<WebSocket> {
public:
   WebSocket(
     Server&                                 server,
     transport::HttpRequest                  request,
     std::shared_ptr<transport::AsyncSocket> socket
   );
   ~WebSocket();

   void Start();

private:
   static Promise<void> Run(std::shared_ptr<WebSocket> self);
   void                 Promote(std::shared_ptr<transport::WebSocketStream> stream, bool browser);

   Server&                                 server_;
   transport::HttpRequest                  request_;
   std::shared_ptr<transport::AsyncSocket> socket_;
};

class Server::EFBWebSocket : public std::enable_shared_from_this<EFBWebSocket> {
public:
   EFBWebSocket(
     Server&                                 server,
     std::shared_ptr<transport::WebSocketStream> stream,
     bool                                    web_browser
   );
   ~EFBWebSocket();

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
   WPromise<void> QueueMessage(std::size_t id, ws::Message&& message);
   /** @brief Log an asynchronous send failure and stop this connection. */
   void HandleSendFailure(std::exception_ptr error);

   Server&     server_;
   bool        web_browser_{};
   std::size_t my_id_{1};

   std::shared_ptr<transport::WebSocketStream> stream_;

   Pool<true, 10> poll_{"ServPoll"};

   std::jthread thread_;
};
