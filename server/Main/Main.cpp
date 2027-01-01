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

#include "main.h"

#include "Exceptions.h"
#include "Resources.h"
#include "Server/WebSockets/Messages/Messages.h"
#include "Window/template/Window.h"
#include "windows/Process.h"
#include "windows/Registry/impl/Registry.h"
#include "windows/Resources.h"
#include "windows/SystemTray.h"

#include <windows/Lock.h>
#include <json/json.h>
#include <libloaderapi.h>
#include <promise/promise.h>
#include <shellapi.h>
#include <synchapi.h>
#include <webview/webview.h>

#include <ShObjIdl_core.h>
#include <WinUser.h>
#include <dwmapi.h>
#include <errhandlingapi.h>
#include <intsafe.h>
#include <minwindef.h>
#include <windef.h>
#include <winnt.h>
#include <winreg.h>
#include <winuser.h>

#include <chrono>
#include <cstdio>
#include <exception>
#include <memory>
#include <mutex>
#include <shared_mutex>
#include <stdexcept>
#include <stop_token>
#include <string_view>
#include <thread>

using namespace std::chrono_literals;

AppStopping::AppStopping()
   : std::runtime_error("App is stopping !") {}

namespace {

constexpr int  MAIN_POOL_SIZE{50};
constexpr auto MOUSE_POLL_INTERVAL{50ms};
#ifdef WATCH_MODE
constexpr WORD WATCH_MODE_PORT{4013};
#endif
constexpr UINT HIGH_BIT_MASK{0x8000};

uint32_t
MouseEventId() noexcept {
   static auto const MOUSE_EVENT_ID = ::RegisterWindowMessage("MainFrameMouseEvent");
   return MOUSE_EVENT_ID;
}

/**
 * @brief Run one termination step, logging failures instead of propagating them.
 *
 * @param step Description of the step used in error logs.
 * @param fun Callback performing the step.
 */
template <class FUN>
void
RunTerminationStep(char const* step, FUN&& fun) noexcept {
   try {
      std::forward<FUN>(fun)();
   } catch (std::exception const& error) {
      (void)std::fputs("Failed to ", stderr);
      (void)std::fputs(step, stderr);
      (void)std::fputs(": ", stderr);
      (void)std::fputs(error.what(), stderr);
      (void)std::fputs("\n", stderr);
   } catch (...) {
      (void)std::fputs("Failed to ", stderr);
      (void)std::fputs(step, stderr);
      (void)std::fputs(": unknown error\n", stderr);
   }
}

}  // namespace

void
Main::InstallJumpList() noexcept(false) {
   std::string exe_path = win32::GetExecutablePath();

   win32::JumpList jump_list{};
   jump_list.AddTask("Open In App", exe_path, "msfs2024-vfrnav_server.exe --open-efb");
   jump_list.AddTask("Open In WebBrowser", exe_path, "msfs2024-vfrnav_server.exe --open-web");
   jump_list.AddTask("Open Settings", exe_path, "msfs2024-vfrnav_server.exe --configure");
}

void
Main::ShowInitialWindows(bool minimized, bool configure, bool open_efb, bool open_web) noexcept(
  false
) {
   if (minimized) {
      CloseToolTip();
   }

   if (configure) {
      OpenSettings();
   }

   if (open_efb) {
      OpenEFB();
   }

   if (open_web) {
      OpenWebEFB();
      OpenToolTip();
   }
}

void
Main::RunMessageLoop() noexcept(false) {
   MSG msg;
   while (GetMessageW(&msg, nullptr, 0, 0) > 0) {
      TranslateMessage(&msg);
      DispatchMessageW(&msg);
   }
}

Main::Main(bool minimized, bool configure, bool open_efb, bool open_web) noexcept(false)
   : win32::SystemTray(SERVER_WINDOW_TITLE, SERVER_WINDOW_TITLE)
   , promise::Pool<MAIN_POOL_SIZE>{"Main Pool"}
   , mouse_watcher_([this](std::stop_token stop_token) {
      bool was_l_down{false};
      bool was_r_down{false};

      while (!stop_token.stop_requested()) {
         auto const l_down = GetAsyncKeyState(VK_LBUTTON) & HIGH_BIT_MASK;
         auto const r_down = GetAsyncKeyState(VK_RBUTTON) & HIGH_BIT_MASK;

         if (!l_down && was_l_down) {
            PostMessage(GetHandle(), MouseEventId(), WM_LBUTTONUP, 0);
         }

         if (!r_down && was_r_down) {
            PostMessage(GetHandle(), MouseEventId(), WM_RBUTTONUP, 0);
         }

         was_l_down = l_down;
         was_r_down = r_down;

         std::this_thread::sleep_for(MOUSE_POLL_INTERVAL);
      }
   }) {
   SetStandardIcon(IDI_ICON1);
   ShowIcon();
   InstallJumpList();
   ShowInitialWindows(minimized, configure, open_efb, open_web);
   RunMessageLoop();
}

Main::~Main() noexcept {
   mouse_watcher_.request_stop();
   server_.Shutdown();
}

Promise<void>
Main::Wait(Pool::duration timeout) const noexcept(false) {
   return promise::Race(*terminate_promise_, Pool::Dispatch(timeout));
}

Promise<void>
Main::Wait(Pool::time_point until) const noexcept(false) {
   return promise::Race(*terminate_promise_, Pool::Dispatch(until));
}

LRESULT
Main::OnTrayNotification(WPARAM wParam, LPARAM lParam) noexcept(false) {
   // Return quickly if its not for this tray icon
   if (wParam != GetUid()) {
      return 0L;
   }

   if (LOWORD(lParam) == WM_RBUTTONUP) {
      POINT pos;
      GetCursorPos(&pos);

      int width  = taskbar_.Width();
      int height = taskbar_.Height();

      int x = pos.x;
      int y = pos.y - height;

      // Récupère les limites de l'écran où se trouve le curseur (hors barre des tâches Windows)
      HMONITOR    h_monitor = MonitorFromPoint(pos, MONITOR_DEFAULTTONEAREST);
      MONITORINFO mi        = {.cbSize = sizeof(mi), .rcMonitor = {}, .rcWork = {}, .dwFlags = 0};
      if (GetMonitorInfo(h_monitor, &mi)) {
         // if the taskbar would go off the right edge of the screen, move it to the left of the
         // cursor
         if (x + width > mi.rcWork.right) {
            x = pos.x - width;
         }
         // if the taskbar would go off the left edge of the screen, move it to the right edge of
         // the work area
         if (x < mi.rcWork.left) {
            x = mi.rcWork.left;
         }

         // if the taskbar would go off the top edge of the screen, move it below the cursor
         if (y < mi.rcWork.top) {
            y = pos.y;
         }
      }

      taskbar_.SetPos(x, y);
      taskbar_.Show();
   } else if (LOWORD(lParam) == WM_LBUTTONUP) {
      OpenEFB();
   }

   return 1;
}

LRESULT
Main::OnMessageImpl(HWND handle, UINT msg, WPARAM wParam, LPARAM lParam) noexcept(false) {
   POINT cpos;
   GetCursorPos(&cpos);
   if (msg == MouseEventId() && (wParam == WM_LBUTTONUP || wParam == WM_RBUTTONUP)) {
      webview::Pos const pos{.x_ = cpos.x, .y_ = cpos.y};

      if (auto const bounds = taskbar_.GetBounds(); !bounds.Contains(pos)) {
         CloseTaskbar();
      }
   }

   if (msg == WM_OPEN_SETTINGS) {
      OpenSettings();
   } else if (msg == WM_OPEN_EFB) {
      OpenEFB();
   } else if (msg == WM_OPEN_WEB) {
      OpenWebEFB();
   } else if (msg == WM_CLOSE_SERVER) {
      Terminate();
   }

   return win32::SystemTray::OnMessageImpl(handle, msg, wParam, lParam);
}

void
Main::OpenSettings() noexcept(false) {
   settings_.Show();
}

void
Main::CloseSettings() noexcept(false) {
   settings_.Hide();
}

void
Main::SetLang(std::string lang, std::size_t date) noexcept(false) {
   // Last-write-wins: a message queued before a server reconnection, or a slower client,
   // must not override a more recent language selection.

   std::vector<WatchLangPromise> promises{};
   {
      std::scoped_lock lock(watch_lang_promises_mutex_);

      auto const current_date = GetLangDate();
      if (date < current_date) {
         return;
      }

      auto& registry       = registry::Get();
      auto& settings       = registry.alx_home_->settings_;
      settings->lang_      = lang;
      settings->lang_date_ = date;

      watch_lang_promises_.swap(promises);
   }

   for (auto& promise : promises) {
      (*promise.resolve_)(LangUpdate{.value_ = lang, .date_ = date});
   }
}

std::string
Main::GetLang() const noexcept(false) {
   auto& registry = registry::Get();
   auto& settings = registry.alx_home_->settings_;

   try {
      return *settings->lang_;
   } catch (registry::AccessError const&) {
      return "default";
   }
}

std::size_t
Main::GetLangDate() const noexcept(false) {
   auto& registry = registry::Get();
   auto& settings = registry.alx_home_->settings_;

   try {
      return *settings->lang_date_;
   } catch (registry::AccessError const&) {
      return 0;
   }
}

bool
Main::HasLang() const noexcept(false) {
   auto& registry = registry::Get();
   auto& settings = registry.alx_home_->settings_;

   try {
      (void)*settings->lang_;
      return true;
   } catch (registry::AccessError const&) {
      return false;
   }
}

Promise<LangUpdate>
Main::WatchLang() noexcept(false) {
   auto [promise, resolve, reject] = Promise<LangUpdate>::Create();

   std::scoped_lock lock(watch_lang_promises_mutex_);
   if (!terminated_) {
      watch_lang_promises_.emplace_back(
        WatchLangPromise{.resolve_ = std::move(resolve), .reject_ = std::move(reject)}
      );
   } else {
      (*reject)("App is stopping !");
   }

   return std::move(promise);
}

void
Main::SetMessageHandler(std::size_t id, Server::MessageHandler&& message_handler) noexcept(false) {
   server_.SetMessageHandler(id, std::move(message_handler));
}

void
Main::UnsetMessageHandler(std::size_t id) noexcept(false) {
   server_.UnsetMessageHandler(id);
}

void
Main::VDispatchMessage(std::size_t id, ws::Message&& message) noexcept(false) {
   server_.VDispatchMessage(id, std::move(message));
}

void
Main::OpenTaskbar() const noexcept(false) {
   taskbar_.Show();
}

void
Main::CloseTaskbar() const noexcept(false) {
   taskbar_.Hide();
}

void
Main::OpenToolTip() const noexcept(false) {
   taskbar_tooltip_.Show();
}

void
Main::CloseToolTip() const noexcept(false) {
   taskbar_tooltip_.Hide();
   // Keeps ToolTip from beeing shown again
   ++WinRefCount::s__refcount;
}

void
Main::OpenEFB() noexcept(false) {
   static std::atomic<std::size_t> s__open_efb_uid = 0;
   std::size_t                     uid             = ++s__open_efb_uid;

   SystemTray::Dispatch([this, uid]() {
      auto erased = std::make_shared<bool>(false);

      auto window = std::make_unique<Window<WIN::EFB>>(*this, [this, uid, erased]() {
         this->SystemTray::Dispatch([this, uid, erased = std::move(erased)]() {
            if (auto elem = efbs_.find(uid); elem != efbs_.end()) {
               elem->second->OnTerminate();
               efbs_.erase(elem);
            } else {
               assert(false);
            }
            *erased = true;
         });
      });

      window->Show();

      if (!*erased) {
         efbs_.emplace(uid, std::move(window));
      }
   });
}

void
Main::OpenWebEFB() noexcept(false) {
   server_.Start();
   ShellExecute(
     nullptr,
     nullptr,
     ("http://localhost:"
      + std::to_string(
#ifdef WATCH_MODE
        WATCH_MODE_PORT
#else
        server_.GetPort()
#endif
      ))
       .data(),
     nullptr,
     nullptr,
     SW_SHOW
   );
}

void
Main::SetServerPort(uint16_t port) noexcept(false) {
   return server_.SetServerPort(port);
}

void
Main::SendServerPortToEFB(uint32_t port) noexcept(false) {
   sim_connect_.SetServerPort(port).Detach();
}

void
Main::Terminate() noexcept {
   if (terminated_.exchange(true)) {
      return;
   }

   RunTerminationStep("reject language watchers", [this]() noexcept(false) {
      std::vector<WatchLangPromise> promises{};
      std::scoped_lock              lock(watch_lang_promises_mutex_);
      watch_lang_promises_.swap(promises);

      for (auto& promise : promises) {
         RunTerminationStep("reject a language watcher", [&promise]() noexcept(false) {
            MakeReject<AppStopping>(*promise.reject_);
         });
      }
   });

   RunTerminationStep("stop SimConnect", [this]() noexcept(false) {
      sim_connect_.Stop();
   });
   RunTerminationStep("notify termination", [this]() noexcept(false) {
      terminate_promise_.Reject<AppStopping>();
   });
   RunTerminationStep("reject server watchers", [this]() noexcept(false) {
      server_.RejectAll();
   });
   RunTerminationStep("post quit message", [this]() noexcept(false) {
      SystemTray::Dispatch([]() {
         PostQuitMessage(0);
      });
   });
}

void
Main::WatchServerState(
  promise::Resolve<ServerState> const& resolve,
  promise::Reject const&               reject
) noexcept(false) {
   server_.WatchServerState(resolve, reject);
}

void
Main::FlushServerState() noexcept(false) {
   server_.FlushState();
}

ServerState
Main::GetServerState() const noexcept(false) {
   std::shared_lock lock{server_.mutex_};
   return server_.GetState(lock);
}

void
Main::SwitchServer() noexcept {
   server_.Switch();
}
