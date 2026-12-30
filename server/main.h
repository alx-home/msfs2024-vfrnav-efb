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
   /** @brief Main declaration.
    *
    * @param minimized Whether to start minimized.
    * @param configure Whether to open the settings window.
    * @param open_efb Whether to open the in-sim EFB.
    * @param open_web Whether to open the web EFB.
    * @throws std::exception If subcomponents fail to initialize. */
   Main(bool minimized, bool configure, bool open_efb, bool open_web) noexcept(false);
   ~Main() noexcept override;
   Main(Main const&)            = delete;
   Main& operator=(Main const&) = delete;
   Main(Main&&)                 = delete;
   Main& operator=(Main&&)      = delete;

   /** @brief Return the current server state. */
   ServerState GetServerState() const noexcept(false);
   /** @brief Register a server state watcher.
    *
    * @param resolve Resolver receiving state updates.
    * @param reject Rejecter receiving failures. */
   void WatchServerState(
     promise::Resolve<ServerState> const& resolve,
     promise::Reject const&               reject
   ) noexcept(false);
   /** @brief Notify server state watchers. */
   void FlushServerState() noexcept(false);
   /** @brief Toggle the server listener. */
   void SwitchServer() noexcept;

   /** @brief Register a WebSocket message handler.
    *
    * @param id Client id.
    * @param handler Handler to register. */
   void SetMessageHandler(std::size_t id, Server::MessageHandler&& handler) noexcept(false);
   /** @brief Remove a WebSocket message handler.
    *
    * @param id Client id. */
   void UnsetMessageHandler(std::size_t id) noexcept(false);
   /** @brief Dispatch an incoming WebSocket message.
    *
    * @param id Client id.
    * @param message Incoming message. */
   void VDispatchMessage(std::size_t id, ws::Message&& message) noexcept(false);

   /** @brief Open the settings window. */
   void OpenSettings() noexcept(false);
   /** @brief Close the settings window. */
   void CloseSettings() noexcept(false);

   /** @brief Return the stored language. */
   std::string GetLang() const noexcept(false);
   /** @brief Return the stored language date. */
   std::size_t GetLangDate() const noexcept(false);
   /** @brief Return whether a language is stored. */
   bool HasLang() const noexcept(false);
   /** @brief Watch language updates. */
   Promise<LangUpdate> WatchLang() noexcept(false);
   /** @brief Store a new language.
    *
    * @param lang Language code.
    * @param date Update timestamp. */
   void SetLang(std::string lang, std::size_t date) noexcept(false);

   /** @brief Open the taskbar window. */
   void OpenTaskbar() const noexcept(false);
   /** @brief Close the taskbar window. */
   void CloseTaskbar() const noexcept(false);

   /** @brief Open the taskbar tooltip. */
   void OpenToolTip() const noexcept(false);
   /** @brief Close the taskbar tooltip. */
   void CloseToolTip() const noexcept(false);

   /** @brief Open the in-sim EFB window. */
   void OpenEFB() noexcept(false);
   /** @brief Open the web EFB window. */
   void OpenWebEFB() noexcept(false);

   /** @brief Set the server port.
    *
    * @param port New port number. */
   void SetServerPort(uint16_t port) noexcept(false);

   /** @brief Request application termination. */
   void Terminate() noexcept;

   /** @brief Publish the server port to the EFB window.
    *
    * @param port Active port, or zero when stopped. */
   void SendServerPortToEFB(uint32_t port) noexcept(false);

   /** @brief Wait for a relative timeout.
    *
    * @param timeout Duration to wait. */
   Promise<void> Wait(Pool::duration timeout) const noexcept(false);
   /** @brief Wait until an absolute time point.
    *
    * @param until Time point to wait for. */
   Promise<void> Wait(Pool::time_point until) const noexcept(false);

   /** @brief SimConnect declaration. */
   [[nodiscard]] constexpr auto& SimConnect() { return sim_connect_; }

   /** @brief Terminated declaration. */
   bool Terminated() const noexcept { return terminated_; }

   /** @brief TerminatePromise declaration. */
   CVPromise const& TerminatePromise() const noexcept { return terminate_promise_; }
   /** @brief WaitTerminate declaration. */
   Promise<> WaitTerminate() const noexcept { return *terminate_promise_; }

private:
   /** @brief Create the taskbar jump-list entries. */
   void InstallJumpList() noexcept(false);
   /** @brief Open windows requested by command-line startup flags. */
   void ShowInitialWindows(bool minimized, bool configure, bool open_efb, bool open_web) noexcept(
     false
   );
   /** @brief Run the Windows message loop until exit. */
   void RunMessageLoop() noexcept(false);

   std::jthread mouse_watcher_;
   LRESULT      OnTrayNotification(WPARAM wParam, LPARAM lParam) noexcept(false) override;
   LRESULT      OnMessageImpl(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) noexcept(false) override;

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
