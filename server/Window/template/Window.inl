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

#include "Window.h"

#ifndef WATCH_MODE
#   include "AppResources.h"
#endif

#include "main.h"
#include "Server/WebSockets/Messages/Messages.h"
#include "utils/Scoped.h"
#include "webview/detail/engine_base.h"
#include "webview/errors.h"
#include "windows/SystemTray.h"

#include <jspronet/http/StaticFiles.h>
#include <json/json.h>
#include <processthreadsapi.h>
#include <promise/promise.h>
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
#include <functional>
#include <memory>
#include <mutex>
#include <vector>

std::atomic<std::size_t> WinRefCount::s__refcount{};

namespace {
constexpr int     HTTP_OK_STATUS           = 200;
constexpr int     HTTP_NOT_FOUND_STATUS    = 404;
constexpr int     MODAL_WINDOW_WIDTH       = 1024;
constexpr int     MODAL_WINDOW_HEIGHT      = 680;
constexpr int     MODAL_MIN_WIDTH          = 500;
constexpr int     MODAL_MIN_HEIGHT         = 320;
constexpr int     TOOLTIP_WINDOW_WIDTH     = 250;
constexpr int     TOOLTIP_WINDOW_HEIGHT    = 180;
constexpr int     TOOLTIP_TRAY_OFFSET      = 15;
constexpr int     TASKBAR_WINDOW_WIDTH     = 200;
constexpr int     TASKBAR_WINDOW_HEIGHT    = 200;
constexpr uint8_t TITLE_BAR_RED            = 0;
constexpr uint8_t TITLE_BAR_GREEN          = 0xb4;
constexpr uint8_t TITLE_BAR_BLUE           = 0xff;
constexpr uint8_t TITLE_BAR_ALPHA          = 255;
constexpr uint8_t TOOLTIP_BACKGROUND_RED   = 255;
constexpr uint8_t TOOLTIP_BACKGROUND_GREEN = 255;
constexpr uint8_t TOOLTIP_BACKGROUND_BLUE  = 255;
constexpr uint8_t TOOLTIP_BACKGROUND_ALPHA = 0;

template <WIN WINDOW>
struct Params;

// Watch-mode ports. Keep in sync with server/ts/build.ts, vfrnav_efb/app/build.ts and
// vfrnav_efb/EFB/build.ts. Keep them away from the 4000-4004 block commonly claimed by local
// services (Docker, WSL relays). The Vite configs enable strictPort so a conflict fails loudly
// instead of shifting a server onto the next window's port.
// requires over template explicit instantiation to avoid clangd reporting unused errors
template <WIN WINDOW>
   requires(WINDOW == WIN::MAIN)
struct Params<WINDOW> {
   static constexpr std::size_t PORT = 4010;
#ifndef WATCH_MODE
   static constexpr AppResources const& s__resources = MAIN_WINDOW_RESOURCES;
#endif
   static constexpr bool           MODAL  = true;
   static constexpr bool           HIDDEN = false;
   static constexpr wchar_t const* NAME   = L"Main Webview";
};

template <WIN WINDOW>
   requires(WINDOW == WIN::TASKBAR)
struct Params<WINDOW> {
   static constexpr std::size_t PORT = 4011;
#ifndef WATCH_MODE
   static constexpr AppResources const& s__resources = TASKBAR_WINDOW_RESOURCES;
#endif
   static constexpr bool           MODAL  = false;
   static constexpr bool           HIDDEN = false;
   static constexpr wchar_t const* NAME   = L"Taskbar Webview";
};

template <WIN WINDOW>
   requires(WINDOW == WIN::TASKBAR_TOOLTIP)
struct Params<WINDOW> {
   static constexpr std::size_t PORT = 4012;
#ifndef WATCH_MODE
   static constexpr AppResources const& s__resources = TASKBAR_TOOLTIP_WINDOW_RESOURCES;
#endif
   static constexpr bool           MODAL  = false;
   static constexpr bool           HIDDEN = false;
   static constexpr wchar_t const* NAME   = L"Tooltip Webview";
};

template <WIN WINDOW>
   requires(WINDOW == WIN::EFB)
struct Params<WINDOW> {
   static constexpr std::size_t PORT = 4013;
#ifndef WATCH_MODE
   static constexpr AppResources const& s__resources = EFB_RESOURCES;
#endif
   static constexpr bool           MODAL  = true;
   static constexpr bool           HIDDEN = false;
   static constexpr wchar_t const* NAME   = L"EFB Webview";
};

}  // namespace

template <WIN WINDOW>
Window<WINDOW>::Window(Main& main, std::function<void()> on_terminate) noexcept(false)
   : main_(&main)
   , thread_{
       [this](std::stop_token stoken, std::function<void()> on_terminate) constexpr {
          ScopeExit _{[this, &stoken]() constexpr {
             std::unique_lock lock{mutex_};
             std::condition_variable_any().wait(lock, stoken, [] {
                return false;
             });
             auto cleanup_needed{!cleanup_complete_};
             lock.unlock();
             if (cleanup_needed) {
                vfs_watcher_stopping_ = true;
                vfs_watcher_.reset();
                if constexpr (WIN::EFB == WINDOW) {
                   main_->UnsetMessageHandler(std::bit_cast<std::size_t>(this));
                }
             }

             lock.lock();
             if (cleanup_needed) {
                cleanup_complete_ = true;
             }

             webview_ = nullptr;
          }};

          {
             ScopeExit notify_scope{[this] constexpr {
                std::scoped_lock lock{mutex_};
                cv_.notify_all();
             }};

             SetThreadDescription(GetCurrentThread(), Params<WINDOW>::NAME);

             auto init = std::make_shared<std::atomic<bool>>(true);
             CreateWebview(std::move(on_terminate), init);
             ConfigureWebviewStyle();

#ifndef WATCH_MODE
             InstallResourceHandler();
#endif

#ifndef DEBUG
             webview_->AddUserScript(R"_(document.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      });)_");
#endif

             ConfigureWindowLayout();
             InstallBindings();

#ifdef WATCH_MODE
             webview_->Navigate("http://localhost:" + std::to_string(Params<WINDOW>::PORT));
#else
             webview_->Navigate("app://app/index.html");
#endif
          };

          RunEventLoop();
       },
       std::move(on_terminate)
     } {
   {
      std::unique_lock lock{mutex_};
      cv_.wait(lock);
   }

   if constexpr (WIN::EFB == WINDOW) {
      Dispatch([this]() constexpr {
         auto const id = std::bit_cast<std::size_t>(this);
         main_->SetMessageHandler(
           id, {[this](std::size_t, ws::Message message) constexpr {
              if (webview_) {
                 webview_->Call<void>("vfrnav_onmessage", std::move(message));
              }
           }}
         );
      });
   }
}

template <WIN WINDOW>
void
Window<WINDOW>::CreateWebview(
  std::function<void()>              on_terminate,
  std::shared_ptr<std::atomic<bool>> init
) noexcept(false) {
   webview_ = std::make_unique<webview::webview>(webview::webview::Args{
     .debug =
#ifndef NDEBUG
       true,
#else
       false,
#endif
     .options =
       []() constexpr {
          auto const options{webview::detail::Win32EdgeEngine::MakeOptions()};
          webview::detail::Win32EdgeEngine::SetSchemesOption({"app", "coui"}, options);
          return options;
       }(),
     .user_data_dir     = user_data_dir_,
     .style             = 0,
     .exStyle           = Params<WINDOW>::MODAL ? WS_EX_DLGMODALFRAME : WS_EX_TOOLWINDOW,
     .on_terminate      = std::move(on_terminate),
     .invisible         = Params<WINDOW>::HIDDEN,
     .persistent_window = WINDOW == WIN::MAIN,
     .on_hide_callback =
       [this, init]() constexpr {
          if (!*init) {
             DecRefcount();
          }
       },
   });

   webview_->Hide();
   *init = false;
}

template <WIN WINDOW>
void
Window<WINDOW>::ConfigureWebviewStyle() noexcept(false) {
   if constexpr (Params<WINDOW>::HIDDEN) {
      // Nothing to do, the window remains hidden
   } else if constexpr (Params<WINDOW>::MODAL) {
      webview_->SetTitleBarColor(TITLE_BAR_RED, TITLE_BAR_GREEN, TITLE_BAR_BLUE, TITLE_BAR_ALPHA);
   } else if constexpr (WINDOW == WIN::TASKBAR_TOOLTIP) {
      webview_->SetBackgroung(
        TOOLTIP_BACKGROUND_RED,
        TOOLTIP_BACKGROUND_GREEN,
        TOOLTIP_BACKGROUND_BLUE,
        TOOLTIP_BACKGROUND_ALPHA
      );
   }
}

template <WIN WINDOW>
void
Window<WINDOW>::ConfigureWindowLayout() noexcept(false) {
   if constexpr (Params<WINDOW>::MODAL) {
      webview_->SetSize(MODAL_WINDOW_WIDTH, MODAL_WINDOW_HEIGHT, webview::Hint::NONE);
      webview_->SetSize(MODAL_MIN_WIDTH, MODAL_MIN_HEIGHT, webview::Hint::MIN);
      return;
   }

   if constexpr (WINDOW == WIN::TASKBAR_TOOLTIP) {
      webview_->SetSize(TOOLTIP_WINDOW_WIDTH, TOOLTIP_WINDOW_HEIGHT, webview::Hint::STATIC);

      auto const trayRect = win32::SystemTray::GetTrayWndRect();
      webview_->SetPos(
        trayRect.left + TOOLTIP_TRAY_OFFSET - webview_->Width() / 2,
        trayRect.top - webview_->Height()
      );
   } else {
      webview_->SetSize(TASKBAR_WINDOW_WIDTH, TASKBAR_WINDOW_HEIGHT, webview::Hint::STATIC);
   }

   webview_->SetTopMost();
}

template <WIN WINDOW>
void
Window<WINDOW>::RunEventLoop() noexcept(false) {
   webview_->Run();
   {
      std::scoped_lock lock{mutex_};
      event_loop_exited_ = true;
   }
   cv_.notify_all();
}

template <WIN WINDOW>
void
Window<WINDOW>::OnTerminate() noexcept {
   DecRefcount();

   if (!main_->Terminated()) {
      main_->FlushServerState();
   }
}

template <WIN WINDOW>
void
Window<WINDOW>::Dispatch(std::function<void()> func) const noexcept(false) {
   webview_->Dispatch(std::move(func));
}

template <WIN WINDOW>
Window<WINDOW>::~Window() noexcept {
   Dispatch([this]() constexpr {
      vfs_watcher_stopping_ = true;
      vfs_watcher_.reset();

      if constexpr (WIN::EFB == WINDOW) {
         main_->UnsetMessageHandler(std::bit_cast<std::size_t>(this));
      }

      PostQuitMessage(0);
      {
         std::scoped_lock lock{mutex_};
         cleanup_complete_ = true;
      }
      cv_.notify_all();
   });

   {
      std::unique_lock lock{mutex_};
      cv_.wait(lock, [this] {
         return event_loop_exited_ || cleanup_complete_;
      });
   }

   thread_.request_stop();
   thread_.join();
}

template <WIN WINDOW>
void
Window<WINDOW>::Hide() const noexcept(false) {
   if (webview_->Hidden()) {
      return;
   }

   webview_->Hide();
}

template <WIN WINDOW>
void
Window<WINDOW>::DecRefcount() const noexcept {
   if constexpr (WINDOW != WIN::TASKBAR_TOOLTIP) {
      if (!--s__refcount && !main_->Terminated()) {
         // Show ToolTip
         main_->OpenToolTip();
      }
   }
}

template <WIN WINDOW>
void
Window<WINDOW>::Show() const noexcept(false) {
   assert(webview_);
   if (webview_->Hidden()) {
      ++s__refcount;
   }

   webview_->Show();
}

template <WIN WINDOW>
void
Window<WINDOW>::Restore() const noexcept(false) {
   assert(webview_);
   webview_->Restore();
}

template <WIN WINDOW>
void
Window<WINDOW>::SetPos(int x, int y) noexcept(false) {
   assert(webview_);
   webview_->SetPos(x, y);
}

template <WIN WINDOW>
int
Window<WINDOW>::Width() const noexcept(false) {
   assert(webview_);
   return webview_->Width();
}

template <WIN WINDOW>
int
Window<WINDOW>::Height() const noexcept(false) {
   assert(webview_);
   return webview_->Height();
}

template <WIN WINDOW>
webview::Pos
Window<WINDOW>::GetPos() const noexcept(false) {
   assert(webview_);
   return webview_->GetPos();
}

template <WIN WINDOW>
webview::Size
Window<WINDOW>::GetSize() const noexcept(false) {
   assert(webview_);
   return webview_->GetSize();
}

template <WIN WINDOW>
webview::Bounds
Window<WINDOW>::GetBounds() const noexcept(false) {
   assert(webview_);
   return webview_->GetBounds();
}

#ifndef WATCH_MODE
template <WIN WINDOW>
void
Window<WINDOW>::InstallResourceHandler() noexcept(false) {
   auto const filters = []() constexpr -> std::vector<std::string_view> {
      if constexpr (WINDOW == WIN::EFB) {
         // Passthrough other requests
         return {"app://*"};
      } else {
         return {"*"};
      }
   }();
   webview_->RegisterUrlHandlers(
     filters,
     [](
       webview::http::request_t const& request, std::unique_ptr<webview::MakeDeferred>
     ) constexpr -> std::optional<webview::http::response_t> {
        std::string file;
        bool        found{false};
        if (std::string const origin = "app://app/"; request.uri.starts_with(origin)) {
           file  = request.uri.substr(origin.size());
           found = true;
        }
        if (found) {
           auto const& resources = Params<WINDOW>::s__resources;
           auto const  resource  = resources.find(file);
           if (resource != resources.end()) {
              std::vector<char> data{};
              data.resize(resource->second.size());
              std::ranges::copy(
                resource->second,
                reinterpret_cast<  // NOLINT(cppcoreguidelines-pro-type-reinterpret-cast)
                  std::byte*>(data.data())
              );

              std::string const contentType{transport::MimeType(file)};

              return webview::http::response_t{
                .body         = data,
                .reasonPhrase = "Ok",
                .statusCode   = HTTP_OK_STATUS,
                .headers = {{"Content-Type", contentType}, {"Access-Control-Allow-Origin", "*"}}
              };
           }
        }

        return webview::http::response_t{
          .body         = {},
          .reasonPhrase = "Not Found",
          .statusCode   = HTTP_NOT_FOUND_STATUS,
          .headers      = {}
        };
     }
   );

   webview_->InstallResourceHandler();
}
#endif

template <WIN WINDOW>
template <class RETURN, class... ARGS>
void
Window<WINDOW>::Bind(std::string_view name, RETURN (Window::*member_ptr)(ARGS...)) {
   [&]<std::size_t... INDEX>(std::index_sequence<INDEX...>) constexpr {
      webview_->Bind(
        name, std::function<RETURN(ARGS...)>{[this, member_ptr](ARGS... args) -> RETURN {
           return std::invoke(member_ptr, this, std::forward<ARGS>(args)...);
        }}
      );
   }(std::make_index_sequence<sizeof...(ARGS)>());
}

template <WIN WINDOW>
template <class... STR>
void
Window<WINDOW>::Warning(STR&&... message) {
   if constexpr (
     (sizeof...(STR) == 1) && !(std::is_constructible_v<std::string_view, STR> && ...)
   ) {
      // message is already a vector
      webview_->Eval(
        R"(window.display_warning()" + js::Stringify(std::forward<STR>(message)...) + R"();)"
      );
   } else {
      webview_->Eval(
        R"(window.display_warning()"
        + js::Stringify(std::vector<std::string_view>{std::forward<STR>(message)...}) + R"();)"
      );
   }
}

template <WIN WINDOW>
template <class... STR>
void
Window<WINDOW>::Error(STR&&... message) {
   if constexpr (
     (sizeof...(STR) == 1) && !(std::is_constructible_v<std::string_view, STR> && ...)
   ) {
      // message is already a vector
      webview_->Eval(
        R"(window.display_error()" + js::Stringify(std::forward<STR>(message)...) + R"();)"
      );
   } else {
      webview_->Eval(
        R"(window.display_error()"
        + js::Stringify(std::vector<std::string_view>{std::forward<STR>(message)...}) + R"();)"
      );
   }
}

template <WIN WINDOW>
template <class... STR>
void
Window<WINDOW>::Fatal(STR&&... message) {

   if constexpr (
     (sizeof...(STR) == 1) && !(std::is_constructible_v<std::string_view, STR> && ...)
   ) {
      // message is already a vector
      webview_->Eval(
        R"(window.display_fatal()" + js::Stringify(std::forward<STR>(message)...) + R"();)"
      );
   } else {
      webview_->Eval(
        R"(window.display_fatal()"
        + js::Stringify(std::vector<std::string_view>{std::forward<STR>(message)...}) + R"();)"
      );
   }
}

template <WIN WINDOW>
webview::webview&
Window<WINDOW>::Webview() const noexcept(false) {
   if (webview_) {
      return *webview_;
   }

   throw webview::Exception{
     webview::error_t::WEBVIEW_ERROR_INVALID_STATE, "Webview is not available"
   };
}

template <WIN WINDOW>
template <class... STR>
void
Window<WINDOW>::Info(STR&&... message) {
   if constexpr (
     (sizeof...(STR) == 1) && !(std::is_constructible_v<std::string_view, STR> && ...)
   ) {
      // message is already a vector
      webview_->Eval(
        R"(window.display_info()" + js::Stringify(std::forward<STR>(message)...) + R"();)"
      );
   } else {
      webview_->Eval(
        R"(window.display_info()"
        + js::Stringify(std::vector<std::string_view>{std::forward<STR>(message)...}) + R"();)"
      );
   }
}

#include "Bindings.inl"
