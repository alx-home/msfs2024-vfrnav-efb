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
enum class WIN {
   /** @brief Main settings window. */
   MAIN,
   /** @brief Taskbar window. */
   TASKBAR,
   /** @brief Taskbar tooltip window. */
   TASKBAR_TOOLTIP,
   /** @brief EFB window. */
   EFB
};
/** @brief Forward declaration. */
template <WIN WINDOW>
class Window : private WinRefCount {
public:
   /** @brief Window declaration.
    *
    * @param main Owning application.
    * @param on_terminate Callback invoked when the window terminates.
    * @throws std::exception If the webview thread or message handler dispatch cannot start. */
   Window(Main& main, std::function<void()> on_terminate = []() constexpr {}) noexcept(false);
   /** @brief Release resources. */
   ~Window() noexcept;

   Window(Window const&)     = default;
   Window(Window&&) noexcept = default;

   Window& operator=(Window const&)     = default;
   Window& operator=(Window&&) noexcept = default;

   /** @brief Decrement the window reference count. */
   void DecRefcount() const noexcept;
   /** @brief Hide the window.
    *
    * @throws std::exception If the platform webview fails to hide. */
   void Hide() const noexcept(false);
   /** @brief Show the window.
    *
    * @throws std::exception If the platform webview fails to show. */
   void Show() const noexcept(false);
   /** @brief Restore the window.
    *
    * @throws std::exception If the platform webview fails to restore. */
   void Restore() const noexcept(false);

   /** @brief Move the window to the requested position.
    *
    * @param x Horizontal position.
    * @param y Vertical position.
    * @throws std::exception If the platform webview fails to move. */
   void SetPos(int x, int y) noexcept(false);
   /** @brief Return the window width. */
   [[nodiscard]] int Width() const noexcept(false);
   /** @brief Return the window height. */
   [[nodiscard]] int Height() const noexcept(false);
   /** @brief Return the window size. */
   [[nodiscard]] webview::Size GetSize() const noexcept(false);
   /** @brief Return the window position. */
   [[nodiscard]] webview::Pos GetPos() const noexcept(false);
   /** @brief Return the window bounds. */
   [[nodiscard]] webview::Bounds GetBounds() const noexcept(false);

   /** @brief Flush server state when the window terminates. */
   void OnTerminate() noexcept;

   /** @brief Dispatch work onto the webview UI thread.
    *
    * @param func Callback to invoke.
    * @throws std::exception If the platform dispatch fails. */
   void Dispatch(std::function<void()>) const noexcept(false);

   /** @brief Return the underlying platform webview.
    *
    * @return Reference to the owned webview. */
   [[nodiscard]] webview::webview& Webview() const noexcept(false);

private:
   /** @brief Create and configure the platform webview instance.
    *
    * @param on_terminate Called when the window requests termination.
    * @param init Shared flag set once the initial window setup completes.
    * @throws std::exception If the webview cannot be created. */
   void CreateWebview(
     std::function<void()>              on_terminate,
     std::shared_ptr<std::atomic<bool>> init
   ) noexcept(false);
   /** @brief Apply platform-specific visual styling to the webview.
    *
    * @throws std::exception If webview styling fails. */
   void ConfigureWebviewStyle() noexcept(false);
   /** @brief Size and position the webview according to its window kind.
    *
    * @throws std::exception If webview layout fails. */
   void ConfigureWindowLayout() noexcept(false);
   /** @brief Start running the webview event loop and publish completion state.
    *
    * @throws std::exception If the webview event loop fails. */
   void RunEventLoop() noexcept(false);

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
    * @return Promise for the serialized report.
    * @throws std::bad_alloc If operation state cannot be allocated. */
   Promise<std::string> ManageEfbAircraft(
     std::string mode,
     std::string action,
     std::string selectionJson
   ) noexcept(false);
   /** @brief Complete when VFS availability differs from the caller's previous state.
    *
    * @param resolve Callback receiving the serialized updated state.
    * @param reject Rejection callback supplied by the promise binding; unused by this handler.
    * @param previous JSON-encoded state last observed by the caller.
    *
    * @return Promise for the serialized updated state.
    * @throws std::bad_alloc If watcher state cannot be allocated. */
   Promise<std::string> WatchVfsProjection(
     promise::Resolve<std::string> const& resolve,
     promise::Reject const&               reject,
     std::string                          previous
   ) noexcept(false);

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
