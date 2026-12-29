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

#include "Resources.h"
#include "main.h"
#include "Registry/Install.h"
#include "Registry/Registry.h"
#include "Utils/LaunchMode.h"
#include "windows/Env.h"
#include "windows/Lock.h"
#include "windows/Process.h"
#include "windows/Registry/impl/Registry.h"
#include "windows/Shortcuts.h"
#include "Utils/FindMSFS.h"

#include "Community/InstallCommunity.h"

#include <filesystem>
#include <fstream>
#include <string>
#include <system_error>
#include <handleapi.h>
#include <json/json.h>
#include <processthreadsapi.h>
#include <synchapi.h>

namespace {

constexpr std::uint16_t DEFAULT_SERVER_PORT{48578};

}  // namespace

Promise<>
Main::Validate(
  js::Enum<"Startup", "Login", "Never"> startupOption,
  std::string                           addonPath,
  std::string                           installPath
) {
   auto const lock = win32::CreateLock("MSFS_VFR_NAV_SERVER");
   if (!lock) {
      co_return Error(
        "MSFS2024 VFRNav' Server is already running.",
        "Please close the program before retrying the installation process!"
      );
   }

   if (
     std::filesystem::path const path{installPath};
     !path.has_parent_path() || !std::filesystem::exists(path.parent_path())
   ) {
      co_return Fatal("Parent path not found : ", "\"" + installPath + "\"");
   }

   if (
     std::filesystem::path const path{addonPath};
     !path.has_parent_path() || !std::filesystem::exists(path.parent_path())
   ) {
      co_return Fatal("Parent path not found : ", "\"" + addonPath + "\"");
   }

   auto& registry = registry::Get();
   auto& settings = registry.alx_home_->settings_;

   if (
     auto const addon = settings->addon_       ? *settings->addon_
                        : settings->community_ ? *settings->community_
                                               : "";
     addon.size() && std::filesystem::exists(addon)
   ) {
      if (co_await webview_.Call<bool>("clean_path", addon)) {
         std::error_code ec{};
         if (std::filesystem::remove_all(addon, ec) == static_cast<std::uintmax_t>(-1)) {
            co_return Fatal("Couldn't cleanup previous version : ", ec.message(), addon);
         }
      } else {
         co_return;
      }
   }

   if (std::filesystem::exists(addonPath)) {
      if (co_await webview_.Call<bool>("clean_path", addonPath)) {
         std::error_code ec{};
         if (std::filesystem::remove_all(addonPath, ec) == static_cast<std::uintmax_t>(-1)) {
            co_return Fatal("Couldn't cleanup : ", ec.message(), addonPath);
         }
      } else {
         co_return;
      }
   }

   if (
     auto const oldInstall = (settings->destination_ ? *settings->destination_ : "");
     oldInstall.size() && (installPath != oldInstall) && std::filesystem::exists(oldInstall)
   ) {
      if (co_await webview_.Call<bool>("clean_path", oldInstall)) {
         std::error_code ec{};
         if (std::filesystem::remove_all(oldInstall, ec) == static_cast<std::uintmax_t>(-1)) {
            co_return Fatal("Couldn't cleanup : ", ec.message(), oldInstall);
         }
      } else {
         co_return;
      }
   }

   if (auto result = launch_mode::Never(); result.size()) {
      Warning(result);
   }

   auto const default_fuel_preset =
     settings->default_fuel_preset_ ? *settings->default_fuel_preset_ : "";
   auto const default_deviation_preset =
     settings->default_deviation_preset_ ? *settings->default_deviation_preset_ : "";
   auto const server_port =
     settings->server_port_ ? static_cast<int32_t>(*settings->server_port_) : -1;

   registry.Clear();

   auto& uninstall = registry.current_version_->uninstall_;

   uninstall->icon_      = installPath + "\\msfs2024-vfrnav_server.exe";
   uninstall->name_      = "MSFS2024 VFRNav' Server";
   uninstall->version_   = "1.0.0";
   uninstall->publisher_ = "alx-home";
   uninstall->uninstall_ = installPath + "\\msfs2024-vfrnav_server.exe --uninstall";

   settings->addon_             = addonPath;
   settings->destination_       = installPath;
   settings->auto_start_server_ = true;
   settings->server_port_ =
     server_port == -1 ? DEFAULT_SERVER_PORT : static_cast<uint16_t>(server_port);

   settings->lang_ = lang_;

   if (default_deviation_preset.size()) {
      settings->default_deviation_preset_ = default_deviation_preset;
   }

   if (default_fuel_preset.size()) {
      settings->default_fuel_preset_ = default_fuel_preset;
   }

   {
      std::error_code ec{};
      std::filesystem::create_directory(installPath, ec);
      if (ec) {
         co_return Fatal("Couldn't create directory : ", ec.message(), "\"" + installPath + "\"");
      }
   }

   {
      std::ofstream file(
        installPath + "\\msfs2024-vfrnav_server.exe", std::ios::trunc | std::ios::binary
      );

      if (!file.is_open()) {
         co_return Fatal(
           "Couldn't create file : ", "\"" + installPath + "\\msfs2024-vfrnav_server.exe" + "\""
         );
      }

      file.write(
        reinterpret_cast<char const*>(  // NOLINT(cppcoreguidelines-pro-type-reinterpret-cast)
          SERVER_BIN.data()
        ),
        static_cast<std::streamsize>(SERVER_BIN.size())  // NOLINT(*-narrowing-conversions)
      );
   }

   auto const shortcutPath =
     GetAppData() + R"(\Microsoft\Windows\Start Menu\Programs\MSFS2024 VFRNav' Server.lnk)";
   if (
     auto result = win32::CreateLink(
       installPath + "\\msfs2024-vfrnav_server.exe", shortcutPath, "MSFS2024 VFRNav' Server"
     );
     !SUCCEEDED(result)
   ) {
      Warning("Couldn't create shortcut (" + std::to_string(result) + "):", shortcutPath);
   }

   if (startupOption == "Startup"_sv) {
      if (auto result = launch_mode::Startup(); result.size()) {
         Warning(result);
      }
   } else if (startupOption == "Login"_sv) {
      if (auto result = launch_mode::Login(); result.size()) {
         Warning(result);
      }
   } else {
      if (auto result = launch_mode::Never(); result.size()) {
         Warning(result);
      }
   }

   try {
      vfrnav::installer::InstallCommunity(addonPath);
   } catch (std::exception const& e) {
      co_return Fatal(e.what());
   }

   // Open your newly crafted toy ? :)

   if (co_await webview_.Call<bool>("start_program")) {
      webview_.Dispatch([this, installPath]() {
         win32::NewProcess(installPath + "\\msfs2024-vfrnav_server.exe", "--configure");
         Promise _{[this]() -> Promise<> {
            return Abort();
         }};
      });
   } else {
      webview_.Dispatch([this]() {
         Promise _{[this]() -> Promise<> {
            return Abort();
         }};
      });
   }

   co_return;
}
