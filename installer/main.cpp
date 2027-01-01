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
#include "Community/InstallCommunity.h"
#include "Resources.h"
#include "webview/detail/backends/win32_edge.h"
#include "windows/Process.h"

#include <json/json.h>
#include <promise/promise.h>
#include <webview/webview.h>

#include <ShObjIdl_core.h>
#include <WinUser.h>
#include <dwmapi.h>
#include <errhandlingapi.h>
#include <intsafe.h>
#include <minwindef.h>
#include <shellapi.h>
#include <windef.h>
#include <winnt.h>
#include <winreg.h>

#include <cstdio>
#include <cstdlib>
#include <filesystem>
#include <functional>
#include <iostream>
#include <optional>
#include <span>
#include <string_view>
#include <utility>
#include <vector>

namespace {

constexpr uint8_t   TITLE_BAR_RED{0};
constexpr uint8_t   TITLE_BAR_GREEN{0xb4};
constexpr uint8_t   TITLE_BAR_BLUE{0xff};
constexpr uint8_t   TITLE_BAR_ALPHA{255};
constexpr int       WINDOW_WIDTH{1020};
constexpr int       WINDOW_HEIGHT{680};
constexpr int       MIN_WINDOW_WIDTH{480};
constexpr int       MIN_WINDOW_HEIGHT{320};
constexpr int const FREOPEN_SUCCESS{0};
#ifndef WATCH_MODE
constexpr int HTTP_OK{200};
constexpr int HTTP_NOT_FOUND{404};
#endif

std::string const&
TempDir() {
   static std::string const TEMP_DIR =
     (std::filesystem::temp_directory_path() / "MSFS2024 VFRNav' Installer").string();
   return TEMP_DIR;
}

void
AttachConsoleOutput() {
   FILE* old = nullptr;
   if (freopen_s(&old, "CONOUT$", "w", stdout) != FREOPEN_SUCCESS) {
      std::cerr << "Unable to redirect stdout to the console\n";
   }
   if (freopen_s(&old, "CONOUT$", "w", stderr) != FREOPEN_SUCCESS) {
      std::cerr << "Unable to redirect stderr to the console\n";
   }
}

/**
 * @brief Read the headless community extraction destination from the command line.
 *
 * Supports `--extract-community <path>` and `--extract-community=<path>`.
 *
 * @return The requested destination path, or std::nullopt when the option is absent.
 *
 * @throws std::bad_alloc When allocating the argument views fails.
 * @throws std::filesystem::filesystem_error When constructing the destination path fails.
 */
std::optional<std::filesystem::path>
GetCommunityExtractionPath() {
   int           argc = 0;
   LPWSTR* const argv = CommandLineToArgvW(GetCommandLineW(), &argc);
   if (!argv) {
      return std::nullopt;
   }

   ScopeExit local_free_guard{[&]() {
      LocalFree(static_cast<HLOCAL>(static_cast<void*>(argv)));
   }};

   std::span<LPWSTR> const        raw_args{argv, static_cast<std::size_t>(argc)};
   std::vector<std::wstring_view> args{};
   args.reserve(raw_args.size());
   for (auto const arg : raw_args) {
      args.emplace_back(arg);
   }

   constexpr std::wstring_view FLAG{L"--extract-community"};
   for (std::size_t index = 1; index < args.size(); ++index) {
      std::wstring_view const argument{args.at(index)};
      if (argument == FLAG && index + 1 < args.size()) {
         return std::filesystem::path{args.at(index + 1)};
      }

      if (
        argument.starts_with(FLAG) && argument.size() > FLAG.size()
        && argument.at(FLAG.size()) == L'='
      ) {
         return std::filesystem::path{argument.substr(FLAG.size() + 1)};
      }
   }

   return std::nullopt;
}

int
RunCommunityExtraction(std::filesystem::path const& destination) {
   if (AttachConsole(ATTACH_PARENT_PROCESS)) {
      AttachConsoleOutput();
   }

   try {
      vfrnav::installer::InstallCommunity(destination);
      std::cout << "Community package written to \"" << destination.string() << "\"\n";
      return 0;
   } catch (std::exception const& e) {
      std::cerr << e.what() << '\n';
      return 1;
   }
}

}  // namespace

#ifdef _WIN32
int WINAPI
WinMain(HINSTANCE /*hInst*/, HINSTANCE /*hPrevInst*/, LPSTR /*lpCmdLine*/, int /*nCmdShow*/) {
#else
int
main() {
#endif
   // Opt-in library services: without these two objects the executors stay silent and promises are
   // not tracked. Declared first so they outlive everything they observe.
   promise::Logger logger{};

#ifdef JSPROCPP_MEMCHECK
   auto const memcheck_guard{promise::Memcheck()};
#endif

   try {
      if (auto const communityPath = GetCommunityExtractionPath(); communityPath) {
         return RunCommunityExtraction(*communityPath);
      }

#ifndef NDEBUG
      if (AttachConsole(ATTACH_PARENT_PROCESS) || AllocConsole()) {
         AttachConsoleOutput();
      }
#endif  // DEBUG

      ScopeExit cleanup_on_exit{[&]() {
         try {
            std::this_thread::sleep_for(std::chrono::seconds(3));

            std::error_code ec{};

            std::filesystem::remove_all(TempDir(), ec);
            if (ec) {
               static_cast<void>(
                 std::fputs("Cannot remove installer temporary directory: ", stderr)
               );
               static_cast<void>(std::fputs(ec.message().c_str(), stderr));
               static_cast<void>(std::fputc('\n', stderr));
            }
         } catch (std::exception const& error) {
            static_cast<void>(std::fputs("Cannot remove installer temporary directory: ", stderr));
            static_cast<void>(std::fputs(error.what(), stderr));
            static_cast<void>(std::fputc('\n', stderr));
         } catch (...) {
            static_cast<void>(std::fputs("Cannot remove installer temporary directory\n", stderr));
         }
      }};

      Main main{};
   } catch (std::exception const& e) {
      std::cerr << e.what() << '\n';
      return 1;
   }

   return 0;
}

Main::Main() noexcept(false)
   : webview_{{
       .debug =
#ifndef NDEBUG
         true,
#else
         false,
#endif
       .options =
         []() {
            auto const options{webview::detail::Win32EdgeEngine::MakeOptions()};
            webview::detail::Win32EdgeEngine::SetSchemesOption({"app", "coui"}, options);
            return options;
         }(),
       .user_data_dir = TempDir(),
       .style         = 0,
       .exStyle       = WS_EX_DLGMODALFRAME,
     }} {

   webview_.SetTitleBarColor(TITLE_BAR_RED, TITLE_BAR_GREEN, TITLE_BAR_BLUE, TITLE_BAR_ALPHA);

#ifndef WATCH_MODE
   InstallResourceHandler();
#endif

#ifndef DEBUG
   webview_.AddUserScript(R"_(document.addEventListener("contextmenu", (e) => {
   e.preventDefault();
});)_");
#endif

   webview_.SetSize(WINDOW_WIDTH, WINDOW_HEIGHT, webview::Hint::NONE);
   webview_.SetSize(MIN_WINDOW_WIDTH, MIN_WINDOW_HEIGHT, webview::Hint::MIN);

   InstallBindings();

#ifdef WATCH_MODE
   webview_.Navigate("http://localhost:3999");
#else
   webview_.Navigate("app://app/index.html");
#endif
   webview_.Run();
}

#ifndef WATCH_MODE
void
Main::InstallResourceHandler() noexcept(false) {
   webview_.RegisterUrlHandler(
     "*",
     [](
       webview::http::request_t const& request, std::unique_ptr<webview::MakeDeferred>
     ) -> std::optional<webview::http::response_t> {
        if (std::string const origin = "app://app/"; request.uri.starts_with(origin)) {
           auto const file = request.uri.substr(origin.size());

           auto const resource = EMBEDED_RESOURCES.find(file);
           if (resource != EMBEDED_RESOURCES.end()) {
              std::vector<char> data{};
              data.resize(resource->second.size());
              std::ranges::copy(
                resource->second,
                reinterpret_cast<  // NOLINT(cppcoreguidelines-pro-type-reinterpret-cast)
                  std::byte*>(data.data())
              );

              auto const ext         = file.substr(file.find_last_of('.') + 1);
              auto const contentType = ext == "js" ? "text/javascript" : "text/html";

              webview::http::response_t response{
                .body         = data,
                .reasonPhrase = "Ok",
                .statusCode   = HTTP_OK,
                .headers = {{"Content-Type", contentType}, {"Access-Control-Allow-Origin", "*"}}
              };

              return response;
           }
        }

        return webview::http::response_t{
          .body = {}, .reasonPhrase = "Not Found", .statusCode = HTTP_NOT_FOUND, .headers = {}
        };
     }
   );

   webview_.InstallResourceHandler();
}
#endif

template <class RETURN, class... ARGS>
void
Main::Bind(std::string_view name, RETURN (Main::*member_ptr)(ARGS...)) noexcept(false) {
   webview_.Bind(name, std::function<RETURN(ARGS...)>{[this, member_ptr](ARGS... args) -> RETURN {
                    return (this->*member_ptr)(std::forward<ARGS>(args)...);
                 }});
}

template <class RETURN, class... ARGS>
void
Main::Bind(std::string_view name, RETURN (Main::*member_ptr)(ARGS...) const) noexcept(false) {
   webview_.Bind(name, std::function<RETURN(ARGS...)>{[this, member_ptr](ARGS... args) -> RETURN {
                    return (this->*member_ptr)(std::forward<ARGS>(args)...);
                 }});
}

void
Main::InstallBindings() noexcept(false) {
   Bind("abort", &Main::Abort);

   Bind("exists", &Main::Exists);
   Bind("parentExists", &Main::ParentExists);

   Bind("log", &Main::Log);

   Bind("openFile", &Main::OpenFile);
   Bind("openFolder", &Main::OpenFolder);

   Bind("findCommunity", &Main::FindCommunity);
   Bind("defaultInstallPath", &Main::DefaultInstallPath);

   Bind("validate", &Main::Validate);

   Bind("closeRunningServer", &Main::CloseRunningServer);

   Bind("getLang", &Main::GetLang);
   Bind("setLang", &Main::SetLang);
}
