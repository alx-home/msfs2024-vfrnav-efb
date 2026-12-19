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

#include <cstdlib>
#include <filesystem>
#include <functional>
#include <iostream>
#include <optional>
#include <string_view>
#include <utility>
#include <vector>

namespace {

/**
 * @brief Read the headless community extraction destination from the command line.
 * Supports `--extract-community <path>` and `--extract-community=<path>`.
 */
std::optional<std::filesystem::path>
GetCommunityExtractionPath() {
   int           argc = 0;
   LPWSTR* const argv = CommandLineToArgvW(GetCommandLineW(), &argc);
   if (!argv) {
      return std::nullopt;
   }

   ScopeExit local_free_guard{[&]() {
      LocalFree(argv);
   }};

   constexpr std::wstring_view FLAG{L"--extract-community"};
   for (int index = 1; index < argc; ++index) {
      std::wstring_view const argument{argv[index]};
      if (argument == FLAG && index + 1 < argc) {
         return std::filesystem::path{argv[index + 1]};
      }

      if (
        argument.starts_with(FLAG) && argument.size() > FLAG.size() && argument[FLAG.size()] == L'='
      ) {
         return std::filesystem::path{argument.substr(FLAG.size() + 1)};
      }
   }

   return std::nullopt;
}

int
RunCommunityExtraction(std::filesystem::path const& destination) {
   if (AttachConsole(ATTACH_PARENT_PROCESS)) {
      FILE* old = nullptr;
      freopen_s(&old, "CONOUT$", "w", stdout);
      freopen_s(&old, "CONOUT$", "w", stderr);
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
         FILE* old = nullptr;
         freopen_s(&old, "CONOUT$", "w", stdout);
         freopen_s(&old, "CONOUT$", "w", stderr);
      }
#endif  // DEBUG

      ScopeExit cleanup_on_exit{[&]() {
         std::this_thread::sleep_for(std::chrono::seconds(3));
         std::filesystem::remove_all(Main::TEMP_DIR);
      }};

      Main main{};
   } catch (const webview::Exception& e) {
      std::cerr << e.what() << '\n';
      return 1;
   }

   return 0;
}

std::string const Main::TEMP_DIR =
  (std::filesystem::temp_directory_path() / "MSFS2024 VFRNav' Installer").string();

Main::Main()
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
       .user_data_dir = TEMP_DIR,
       .style         = 0,
       .exStyle       = WS_EX_DLGMODALFRAME,
     }} {

   webview_.SetTitleBarColor(0, 0xb4, 0xff, 255);

#ifndef WATCH_MODE
   InstallResourceHandler();
#endif

#ifndef DEBUG
   webview_.AddUserScript(R"_(document.addEventListener("contextmenu", (e) => {
   e.preventDefault();
});)_");
#endif

   webview_.SetSize(1020, 680, webview::Hint::NONE);
   webview_.SetSize(480, 320, webview::Hint::MIN);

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
Main::InstallResourceHandler() {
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
              std::ranges::copy(resource->second, reinterpret_cast<std::byte*>(data.data()));

              auto const ext         = file.substr(file.find_last_of('.') + 1);
              auto const contentType = ext == "js" ? "text/javascript" : "text/html";

              webview::http::response_t response{
                .body         = data,
                .reasonPhrase = "Ok",
                .statusCode   = 200,
                .headers = {{"Content-Type", contentType}, {"Access-Control-Allow-Origin", "*"}}
              };

              return response;
           }
        }

        return webview::http::response_t{
          .body = {}, .reasonPhrase = "Not Found", .statusCode = 404, .headers = {}
        };
     }
   );

   webview_.InstallResourceHandler();
}
#endif

template <class RETURN, class... ARGS>
void
Main::Bind(std::string_view name, RETURN (Main::*member_ptr)(ARGS...)) {
   [&]<std::size_t... INDEX>(std::index_sequence<INDEX...>) {
      webview_.Bind(
        name, std::function<RETURN(ARGS...)>{std::bind(member_ptr, this, std::_Ph<INDEX + 1>{}...)}
      );
   }(std::make_index_sequence<sizeof...(ARGS)>());
}

template <class RETURN, class... ARGS>
void
Main::Bind(std::string_view name, RETURN (Main::*member_ptr)(ARGS...) const) {
   [&]<std::size_t... INDEX>(std::index_sequence<INDEX...>) {
      webview_.Bind(
        name, std::function<RETURN(ARGS...)>{std::bind(member_ptr, this, std::_Ph<INDEX + 1>{}...)}
      );
   }(std::make_index_sequence<sizeof...(ARGS)>());
}

void
Main::InstallBindings() {
   Bind("abort", &Main::Abort);

   Bind("exists", &Main::Exists);
   Bind("parentExists", &Main::ParentExists);

   Bind("log", &Main::Log);

   Bind("openFile", &Main::OpenFile);
   Bind("openFolder", &Main::OpenFolder);

   Bind("findCommunity", &Main::FindCommunity);
   Bind("defaultInstallPath", &Main::DefaultInstallPath);

   Bind("validate", &Main::Validate);

   Bind("getLang", &Main::GetLang);
   Bind("setLang", &Main::SetLang);
}