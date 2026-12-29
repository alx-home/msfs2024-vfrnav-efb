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
/** @brief Member declaration. */
constexpr std::size_t MAIN_POOL_SIZE = 50;
}  // namespace main_detail

/** @brief Type alias. */
using MainPool = promise::Pool<main_detail::MAIN_POOL_SIZE>;

// A language selection, stamped with its creation date so that concurrent or
// replayed selections can be resolved with a last-write-wins policy.
/** @brief LangUpdate declaration. */
struct LangUpdate {
   /** @brief Member declaration. */
   std::string value_{};
   /** @brief Member declaration. */
   std::size_t date_{};
};

/** @brief Main declaration. */
class Main
   : public win32::SystemTray
   , public MainPool {
public:
   /** @brief Main declaration. */
   Main(bool minimized, bool configure, bool open_efb, bool open_web);
   ~Main() noexcept override;
   Main(Main const&)            = delete;
   Main& operator=(Main const&) = delete;
   Main(Main&&)                 = delete;
   Main& operator=(Main&&)      = delete;

   /** @brief GetServerState declaration. */
   ServerState GetServerState() const;
   /** @brief WatchServerState declaration. */
   void        WatchServerState(promise::Resolve<ServerState> const&, promise::Reject const&);
   /** @brief FlushServerState declaration. */
   void        FlushServerState();
   /** @brief SwitchServer declaration. */
   void        SwitchServer();

   /** @brief SetMessageHandler declaration. */
   void SetMessageHandler(std::size_t id, Server::MessageHandler&&);
   /** @brief UnsetMessageHandler declaration. */
   void UnsetMessageHandler(std::size_t id);
   /** @brief VDispatchMessage declaration. */
   void VDispatchMessage(std::size_t id, ws::Message&&);

   /** @brief OpenSettings declaration. */
   void OpenSettings();
   /** @brief CloseSettings declaration. */
   void CloseSettings();

   /** @brief Member declaration. */
   std::string         GetLang() const;
   /** @brief Member declaration. */
   std::size_t         GetLangDate() const;
   /** @brief HasLang declaration. */
   bool                HasLang() const;
   /** @brief WatchLang declaration. */
   Promise<LangUpdate> WatchLang();
   /** @brief SetLang declaration. */
   void                SetLang(std::string lang, std::size_t date);

   /** @brief OpenTaskbar declaration. */
   void OpenTaskbar() const;
   /** @brief CloseTaskbar declaration. */
   void CloseTaskbar() const;

   /** @brief OpenToolTip declaration. */
   void OpenToolTip() const;
   /** @brief CloseToolTip declaration. */
   void CloseToolTip() const;

   /** @brief OpenEFB declaration. */
   void OpenEFB();
   /** @brief OpenWebEFB declaration. */
   void OpenWebEFB();

   /** @brief SetServerPort declaration. */
   void SetServerPort(uint16_t port);

   /** @brief Terminate declaration. */
   void Terminate();

   /** @brief SendServerPortToEFB declaration. */
   void SendServerPortToEFB(uint32_t port);

   /** @brief Wait declaration. */
   Promise<void> Wait(Pool::duration timeout) const;
   /** @brief Wait declaration. */
   Promise<void> Wait(Pool::time_point until) const;

   /** @brief SimConnect declaration. */
   [[nodiscard]] constexpr auto& SimConnect() { return sim_connect_; }

   /** @brief Terminated declaration. */
   bool Terminated() const noexcept { return terminated_; }

   /** @brief TerminatePromise declaration. */
   CVPromise const& TerminatePromise() const noexcept { return terminate_promise_; }
   /** @brief WaitTerminate declaration. */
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
