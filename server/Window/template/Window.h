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

#include "Resources.h"
#include "Tablet/VfsWatcher.h"

#include "window/FileDialog.h"

#include "Server/WebSockets/Messages/Messages.h"
#include "promise/promise.h"

#include <json/json.h>
#include <windows/Env.h>

#include <webview/webview.h>
#include <wrl/client.h>
#include <condition_variable>
#include <string>
#include <string_view>

/** @brief Type alias. */
using ServerState = js::Enum<"switching", "running", "stopped", "invalid_port">;
class Main;

/** @brief WinRefCount declaration. */
struct WinRefCount {
   /** @brief Member declaration. */
   static std::atomic<std::size_t> s__refcount;
};

/** @brief class declaration. */
enum class WIN { MAIN, TASKBAR, TASKBAR_TOOLTIP, EFB };
/** @brief Forward declaration. */
template <WIN WINDOW>
class Window : private WinRefCount {
public:
   /** @brief Window declaration. */
   Window(Main& main, std::function<void()> on_terminate = []() constexpr {});
   /** @brief Release resources. */
   ~Window();

   Window(Window const&)     = default;
   Window(Window&&) noexcept = default;

   Window& operator=(Window const&)     = default;
   Window& operator=(Window&&) noexcept = default;

   /** @brief DecRefcount declaration. */
   void DecRefcount() const;
   /** @brief Hide declaration. */
   void Hide() const;
   /** @brief Show declaration. */
   void Show() const;
   /** @brief Restore declaration. */
   void Restore() const;

   /** @brief SetPos declaration. */
   void                          SetPos(int x, int y);
   /** @brief Width declaration. */
   [[nodiscard]] int             Width() const;
   /** @brief Height declaration. */
   [[nodiscard]] int             Height() const;
   /** @brief webview declaration. */
   [[nodiscard]] webview::Size   GetSize() const;
   /** @brief webview declaration. */
   [[nodiscard]] webview::Pos    GetPos() const;
   /** @brief webview declaration. */
   [[nodiscard]] webview::Bounds GetBounds() const;

   /** @brief OnTerminate declaration. */
   void OnTerminate();

   /** @brief Dispatch declaration. */
   void Dispatch(std::function<void()>) const;

   /** @brief webview declaration. */
   [[nodiscard]] webview::webview& Webview() const;

private:
   Main* main_;

#ifndef WATCH_MODE
   void InstallResourceHandler();
#endif
   void InstallBindings();

   Promise<> Abort();

   Promise<bool> Exists(std::string path);
   Promise<bool> FileExists(std::string path);
   Promise<bool> ParentExists(std::string path);

   Promise<std::string> OpenFile(std::string defaultPath, std::vector<dialog::Filter> filters);
   Promise<std::string> OpenFolder(std::string defaultPath);
   Promise<std::string> GetFile(std::string file);

   Promise<> Log(std::string value);

   Promise<> ShowToolTip();
   Promise<> HideToolTip();

   Promise<> OpenWebEFB();
   Promise<> OpenDonationLink(std::string url);
   Promise<> OpenEFB();

   Promise<> HideTaskbar();
   Promise<> ShowTaskbar();

   Promise<std::string> WatchLang();
   Promise<std::string> GetLang();
   Promise<>            SetLang(std::string lang);

   Promise<> ShowSettings();
   /** @brief Run a fleet operation and return its serialized report to the settings UI.
    *
    * @param mode Discovery mode.
    * @param action Fleet operation to perform.
    * @param selectionJson JSON array of selected aircraft IDs.
    *
    * @return Promise for the serialized report. */
   Promise<std::string>
   ManageEfbAircraft(std::string mode, std::string action, std::string selectionJson);
   /** @brief Complete when VFS availability differs from the caller's previous state.
    *
    * @param resolve Callback receiving the serialized updated state.
    * @param reject Rejection callback supplied by the promise binding; unused by this handler.
    * @param previous JSON-encoded state last observed by the caller.
    *
    * @return Promise for the serialized updated state. */
   Promise<std::string> WatchVfsProjection(
     promise::Resolve<std::string> const& resolve,
     promise::Reject const&               reject,
     std::string                          previous
   );

   Promise<> VDispatchMessage(ws::Message message, bool oneShot);

   Promise<bool>     AutostartServer(std::optional<bool> value);
   Promise<uint16_t> ServerPort(std::optional<uint16_t> port);
   /** @brief Read or persistently store the Career mode notice acknowledgement.
    *
    * @param value Acknowledgement to store, or nullopt to read the stored state.
    *
    * @return Promise for the stored acknowledgement. */
   Promise<bool> CareerNoticeDismissed(std::optional<bool> value);
   /** @brief Read or persistently store the MSFS restart reminder acknowledgement.
    *
    * @param value Acknowledgement to store, or nullopt to read the stored state.
    *
    * @return Promise for the stored acknowledgement. */
   Promise<bool>                                  RestartNoticeDismissed(std::optional<bool> value);
   Promise<js::Enum<"Startup", "Login", "Never">> StartupOption(
     std::optional<js::Enum<"Startup", "Login", "Never">> port
   );

   Promise<ServerState>
   WatchServerState(promise::Resolve<ServerState> const&, promise::Reject const&);
   Promise<ServerState> GetServerState();
   Promise<>            SwitchServer();

   template <class... STR>
   void Warning(STR&&... message);
   template <class... STR>
   void Error(STR&&... message);
   template <class... STR>
   void Fatal(STR&&... message);
   template <class... STR>
   void Info(STR&&... message);

   std::string app_data_      = GetAppData();
   std::string user_data_dir_ = app_data_ + "\\MSFS2024 VFRNav' Server";

   std::mutex              mutex_;
   std::condition_variable cv_;
   bool                    event_loop_exited_{};
   bool                    cleanup_complete_{};

   // Must be before thread to be destroyed by the thread
   std::unique_ptr<webview::webview>   webview_{};
   std::jthread                        thread_;
   bool                                vfs_watcher_stopping_{};
   std::unique_ptr<tablet::VfsWatcher> vfs_watcher_{};

   template <class RETURN, class... ARGS>
   void Bind(std::string_view name, RETURN (Window::*member_ptr)(ARGS...));
};
