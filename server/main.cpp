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

#include "Resources.h"
#include "Tablet/Fleet.h"
#include "Utils/LaunchMode.h"
#include "utils/Scoped.h"
#include "windows/Process.h"

#include <fcntl.h>
#include <fileapi.h>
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
#include <winerror.h>
#include <winnt.h>
#include <winreg.h>
#include <winuser.h>

#include <cstdio>
#include <cstdlib>
#include <exception>
#include <filesystem>
#include <format>
#include <iostream>
#include <string>
#include <string_view>
#include <tuple>
#include <vector>
#include <io.h>

namespace {

constexpr int POOL_SIZE{40};

#ifndef NDEBUG
constexpr int FREOPEN_SUCCESS{0};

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
#endif

}  // namespace

enum class Uninstall {
   NONE,
   STEP1,
   STEP2,
};

void
ShowWarning(std::string const& message, char const* title = "MSFS2024 VFRNav' Server") {
   MessageBox(nullptr, message.c_str(), title, MB_OK | MB_ICONWARNING);
}

std::string
SummarizeLaunchErrors(std::vector<std::string> const& error) {
   std::string result{};
   for (auto const& value : error) {
      result += value + " ";
   }

   return result;
}

int
RunUninstallStep1() {
   if (
     auto const result = MessageBox(
       nullptr,
       "MSFS2024 VFRNav' Server is about to be uninstalled.\nDo you wish to proceed?",
       "MSFS2024 VFRNav' Server uninstaller",
       MB_ICONERROR | MB_OKCANCEL
     );
     result != IDOK
   ) {
      return EXIT_FAILURE;
   }

   auto const uninstaller =
     std::filesystem::temp_directory_path() / "msfs2024-vfrnav_uninstaller.exe";
   auto const path = win32::GetExecutablePath();

   if (!((!std::filesystem::exists(uninstaller) || std::filesystem::remove(uninstaller))
         && std::filesystem::copy_file(path, uninstaller))) {
      MessageBox(
        nullptr,
        ("Couldn't create \"" + uninstaller.string() + "\" file").c_str(),
        "MSFS2024 VFRNav' Server uninstaller",
        MB_OK | MB_ICONERROR
      );
   }

   try {
      win32::NewProcess(uninstaller.string(), "--uninstall2");
   } catch (std::exception const& e) {
      MessageBox(nullptr, e.what(), "MSFS2024 VFRNav' Server uninstaller", MB_OK | MB_ICONERROR);
      return EXIT_FAILURE;
   }

   return EXIT_SUCCESS;
}

void
ScheduleUninstallerCleanup() {
   try {
      win32::NewProcess(
        R"(C:\Windows\System32\cmd.exe)",
        std::format("/c ping localhost -n 3 > nul & del {} & pause", win32::GetExecutablePath()),
        {},
        false,
        true
      );
   } catch (std::exception const& error) {
      static_cast<void>(std::fputs("Cannot launch uninstaller cleanup: ", stderr));
      static_cast<void>(std::fputs(error.what(), stderr));
      static_cast<void>(std::fputc('\n', stderr));
   } catch (...) {
      static_cast<void>(std::fputs("Cannot launch uninstaller cleanup\n", stderr));
   }
}

bool
RemovePathWithWarning(std::string const& path, char const* prefix) {
   if (!std::filesystem::exists(path)) {
      return true;
   }

   if (std::filesystem::remove_all(path)) {
      return true;
   }

   ShowWarning(std::string{prefix} + path, "MSFS2024 VFRNav' Server uninstaller");
   return false;
}

void
RemoveShortcut(std::string const& shortcutPath) {
   if (!std::filesystem::exists(shortcutPath) || std::filesystem::remove(shortcutPath)) {
      return;
   }

   ShowWarning("Couldn't remove shortcut " + shortcutPath, "MSFS2024 VFRNav' Server uninstaller");
}

void
RemovePatchedAircraft() {
   try {
      promise::Pool<POOL_SIZE> pool{"VFRNav' Uninstaller"};
      auto result{tablet::Fleet::Manage(pool, tablet::Fleet::FindPaths(), "standard", "remove")};
      result.WaitDone();

      if (result.Rejected()) {
         std::rethrow_exception(result.Exception());
      }

      std::string failures{};
      for (auto const& entry : result.Value().entries_) {
         if (entry.state_ != "removed") {
            failures += entry.source_ + ": " + entry.message_ + "\n";
         }
      }

      if (!failures.empty()) {
         ShowWarning(
           "Some patched aircraft packages were left in place:\n\n" + failures,
           "MSFS2024 VFRNav' Server uninstaller"
         );
      }
   } catch (std::exception const& error) {
      ShowWarning(
        "Couldn't remove patched aircraft packages: " + std::string{error.what()},
        "MSFS2024 VFRNav' Server uninstaller"
      );
   }
}

int
RunUninstallStep2() {
   ScopeExit cleanup{[]() {
      ScheduleUninstallerCleanup();
   }};

   auto lock = win32::CreateLock("MSFS_VFR_NAV_SERVER");
   while (!lock) {
      auto const result = MessageBox(
        nullptr,
        "Please close all MSFS2024 VFRNav' Server instances",
        "MSFS2024 VFRNav' Server uninstaller",
        MB_ICONERROR | MB_OKCANCEL
      );

      if (result != IDOK) {
         return EXIT_FAILURE;
      }

      lock = win32::CreateLock("MSFS_VFR_NAV_SERVER");
   }

   auto& registry = registry::Get();
   auto& settings = registry.alx_home_->settings_;

   auto const destination = *settings->destination_;
   auto const addon       = *settings->addon_;

   if (auto const error = launch_mode::Never(); error.size()) {
      ShowWarning(SummarizeLaunchErrors(error), "MSFS2024 VFRNav' Server uninstaller");
   }
   registry.Clear();

   auto const shortcutPath =
     GetAppData() + R"(\Microsoft\Windows\Start Menu\Programs\MSFS2024 VFRNav' Server.lnk)";
   RemoveShortcut(shortcutPath);
   RemovePathWithWarning(destination, "Couldn't clean ");
   RemovePatchedAircraft();
   RemovePathWithWarning(addon, "Couldn't clean ");

   MessageBox(
     nullptr,
     "MSFS2024 VFRNav' Server is uninstalled !",
     "MSFS2024 VFRNav' Server uninstaller",
     MB_OK | MB_ICONINFORMATION
   );
   return EXIT_SUCCESS;
}

bool
ForwardToExistingInstance(bool configure, bool open_web, bool open_efb) {
   auto window = FindWindow("system_tray", "MSFS2024 VFRNav' Server");
   if (!window) {
      return false;
   }

   if (configure) {
      SendMessageA(window, WM_OPEN_SETTINGS, 0ul, 0ul);
   }
   if (open_web) {
      SendMessageA(window, WM_OPEN_WEB, 0ul, 0ul);
   }
   if (open_efb) {
      SendMessageA(window, WM_OPEN_EFB, 0ul, 0ul);
   }
   return true;
}

void
ConfigureConsole() {
#ifndef NDEBUG
   if (AttachConsole(ATTACH_PARENT_PROCESS) || AllocConsole()) {
      AttachConsoleOutput();
   }

   SetConsoleOutputCP(CP_UTF8);
   SetConsoleCP(CP_UTF8);
   std::ios_base::sync_with_stdio(false);
   _setmode(_fileno(stdout), _O_BINARY);
#endif
}

namespace {

struct ParsedArgs {
   bool      minimized_{false};
   Uninstall uninstall_{Uninstall::NONE};
   bool      configure_{false};
   bool      open_web_{false};
   bool      open_efb_{false};
};

std::string_view
SplitArg(std::string_view cmd) {
   auto const pos = cmd.find_first_of(' ');
   return pos == std::string::npos ? cmd : cmd.substr(0, pos);
}

std::string_view
NextArg(std::string_view cmd) {
   auto const pos = cmd.find_first_of(' ');
   return pos == std::string::npos ? cmd.substr(cmd.size()) : cmd.substr(pos + 1);
}

void
ApplyArg(std::string_view value, ParsedArgs& args) {
   if (value == "--minimized") {
      args.minimized_ = true;
   } else if (value == "--uninstall") {
      args.uninstall_ = Uninstall::STEP1;
   } else if (value == "--uninstall2") {
      args.uninstall_ = Uninstall::STEP2;
   } else if (value == "--configure") {
      args.configure_ = true;
   } else if (value == "--open-efb") {
      args.open_efb_ = true;
   } else if (value == "--open-web") {
      args.open_web_ = true;
   }
}

}  // namespace

auto
ParseArgs(std::string_view cmd) {
   ParsedArgs args{};

   for (std::string_view value = SplitArg(cmd); cmd.size();
        cmd = NextArg(cmd), value = SplitArg(cmd)) {
      ApplyArg(value, args);
   }

   if (!args.minimized_ && !args.configure_ && !args.open_web_) {
      args.open_efb_ = true;
   }

   return std::make_tuple(
     args.minimized_, args.uninstall_, args.configure_, args.open_web_, args.open_efb_
   );
}

#ifdef _WIN32
int WINAPI
WinMain(HINSTANCE /*hInst*/, HINSTANCE /*hPrevInst*/, LPSTR lpCmdLine, int /*nCmdShow*/) {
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

   if (
     auto const hr = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
     !SUCCEEDED(hr)
   ) {
      std::cerr << "Coinitialized failed (" << hr << ")" << std::endl;
   }

   auto const [minimized, uninstall, configure, open_web, open_efb] = ParseArgs(lpCmdLine);

   if (uninstall == Uninstall::STEP1) {
      return RunUninstallStep1();
   }

   if (uninstall == Uninstall::STEP2) {
      return RunUninstallStep2();
   }

   auto const lock = win32::CreateLock("MSFS_VFR_NAV_SERVER");
   if (!lock) {
      if (ForwardToExistingInstance(configure, open_web, open_efb)) {
         return EXIT_SUCCESS;
      }

      MessageBox(nullptr, "Fatal error !", "MSFS2024 VFRNav' Server", MB_OK | MB_ICONERROR);
      return EXIT_FAILURE;
   }

   try {
      ConfigureConsole();
      Main main{minimized, configure, open_efb, open_web};
   } catch (const webview::Exception& e) {
      std::cerr << e.what() << '\n';
      return 1;
   }

   return 0;
}
