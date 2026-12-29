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

#include "Server/Server.h"
#include "Server/WebSockets/Messages/Messages.h"
#include "SimConnect/SimConnect.h"
#include "Window/template/Window.h"
#include "promise/CVPromise.h"

#include <utils/MessageQueue.h>
#include <memory>
#include <promise/promise.h>
#include <promise/Pool.h>
#include <unordered_map>
#include <webview/webview.h>
#include <windows/Env.h>
#include <windows/SystemTray.h>
#include <wrl/client.h>

namespace main_detail {
constexpr std::size_t MAIN_POOL_SIZE = 50;
}  // namespace main_detail

using MainPool = promise::Pool<main_detail::MAIN_POOL_SIZE>;

// A language selection, stamped with its creation date so that concurrent or
// replayed selections can be resolved with a last-write-wins policy.
struct LangUpdate {
   std::string value_{};
   std::size_t date_{};
};

class Main
   : public win32::SystemTray
   , public MainPool {
public:
   Main(bool minimized, bool configure, bool open_efb, bool open_web);
   ~Main() noexcept override;
   Main(Main const&)            = delete;
   Main& operator=(Main const&) = delete;
   Main(Main&&)                 = delete;
   Main& operator=(Main&&)      = delete;

   ServerState GetServerState() const;
   void        WatchServerState(promise::Resolve<ServerState> const&, promise::Reject const&);
   void        FlushServerState();
   void        SwitchServer();

   void SetMessageHandler(std::size_t id, Server::MessageHandler&&);
   void UnsetMessageHandler(std::size_t id);
   void VDispatchMessage(std::size_t id, ws::Message&&);

   void OpenSettings();
   void CloseSettings();

   std::string         GetLang() const;
   std::size_t         GetLangDate() const;
   bool                HasLang() const;
   Promise<LangUpdate> WatchLang();
   void                SetLang(std::string lang, std::size_t date);

   void OpenTaskbar() const;
   void CloseTaskbar() const;

   void OpenToolTip() const;
   void CloseToolTip() const;

   void OpenEFB();
   void OpenWebEFB();

   void SetServerPort(uint16_t port);

   void Terminate();

   void SendServerPortToEFB(uint32_t port);

   Promise<void> Wait(Pool::duration timeout) const;
   Promise<void> Wait(Pool::time_point until) const;

   [[nodiscard]] constexpr auto& SimConnect() { return sim_connect_; }

   bool Terminated() const noexcept { return terminated_; }

   CVPromise const& TerminatePromise() const noexcept { return terminate_promise_; }
   Promise<>        WaitTerminate() const noexcept { return *terminate_promise_; }

private:
   std::jthread mouse_watcher_;
   LRESULT      OnTrayNotification(WPARAM wParam, LPARAM lParam) override;
   LRESULT      OnMessageImpl(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) override;

   CVPromise         terminate_promise_{};
   std::atomic<bool> terminated_{false};

   std::mutex watch_lang_promises_mutex_;
   struct WatchLangPromise {
      std::shared_ptr<promise::Resolve<LangUpdate>> resolve_;
      std::shared_ptr<promise::Reject>              reject_;
   };
   std::vector<WatchLangPromise> watch_lang_promises_{};

   // Must be before windows to resolve every promises
   ::SimConnect sim_connect_{*this};
   Server       server_{*this};

   Window<WIN::TASKBAR>         taskbar_{*this, [this]() {
                                    taskbar_.OnTerminate();
                                         }};
   Window<WIN::TASKBAR_TOOLTIP> taskbar_tooltip_{*this, [this]() {
                                                    taskbar_tooltip_.OnTerminate();
                                                 }};
   Window<WIN::MAIN>            settings_{*this, [this]() {
                                  settings_.OnTerminate();
                                          }};

   std::unordered_map<std::size_t, std::unique_ptr<Window<WIN::EFB>>> efbs_{};
};
