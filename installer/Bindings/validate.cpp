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
#include "AppVersion.h"
#include "Registry/Install.h"
#include "Registry/Registry.h"
#include "Utils/LaunchMode.h"
#include "Utils/ServerInstance.h"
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

struct CleanupCandidate {
   std::string path_{};
   std::string prefix_{};
};

/**
 * @brief Tell whether two path spellings designate the same existing directory or file.
 *
 * @param left First path.
 * @param right Second path.
 *
 * @return True when both paths designate the same filesystem entry.
 * @throws std::bad_alloc If normalizing the paths allocates memory.
 */
bool
SamePath(std::string const& left, std::string const& right) noexcept(false) {
   if (left == right) {
      return true;
   }

   std::error_code ec{};
   if (std::filesystem::equivalent(left, right, ec)) {
      return true;
   }

   return std::filesystem::path{left}.lexically_normal()
          == std::filesystem::path{right}.lexically_normal();
}

/**
 * @brief Build the ordered, de-duplicated list of previous installation paths to remove.
 *
 * The previous addon path and the newly selected addon path are often the same directory when
 * reinstalling in place. Keeping only one candidate per filesystem entry ensures the user is
 * prompted once for each directory that will actually be removed.
 *
 * @param previousAddon Addon path stored by a previous installation.
 * @param addonPath Newly selected addon path.
 * @param installPath Newly selected server installation path.
 * @param oldInstall Server installation path stored by a previous installation.
 *
 * @return Existing cleanup candidates in removal order.
 * @throws std::bad_alloc If candidate paths or path strings cannot be allocated.
 */
std::vector<CleanupCandidate>
CollectCleanupCandidates(
  std::string const& previousAddon,
  std::string const& addonPath,
  std::string const& installPath,
  std::string const& oldInstall
) noexcept(false) {
   std::vector<CleanupCandidate> candidates{};
   auto const                    addCandidate =
     [&candidates](std::string const& path, std::string const& prefix) noexcept(false) {
        if (path.empty() || !std::filesystem::exists(path)) {
           return;
        }

        for (auto const& candidate : candidates) {
           if (SamePath(candidate.path_, path)) {
              return;
           }
        }

        candidates.push_back({.path_ = path, .prefix_ = prefix});
     };

   addCandidate(previousAddon, "Couldn't cleanup previous version : ");
   addCandidate(addonPath, "Couldn't cleanup : ");
   if (oldInstall != installPath) {
      addCandidate(oldInstall, "Couldn't cleanup : ");
   }

   return candidates;
}

bool
HasExistingParent(std::string const& value) {
   std::filesystem::path const path{value};
   return path.has_parent_path() && std::filesystem::exists(path.parent_path());
}

bool
HasCleanupError(std::pair<bool, std::string> const& cleanup) {
   return !cleanup.first || !cleanup.second.empty();
}

}  // namespace

Promise<std::pair<bool, std::string>>
Main::CleanupPreviousPaths(std::string const& addonPath, std::string const& installPath) noexcept(
  false
) {
   auto& settings = registry::Get().alx_home_->settings_;

   auto const previousAddon = settings->addon_       ? *settings->addon_
                              : settings->community_ ? *settings->community_
                                                     : "";
   auto const oldInstall    = settings->destination_ ? *settings->destination_ : "";

   auto const candidates =
     CollectCleanupCandidates(previousAddon, addonPath, installPath, oldInstall);

   for (auto const& candidate : candidates) {
      if (!co_await webview_.Call<bool>("clean_path", candidate.path_)) {
         co_return std::pair{false, std::string{}};
      }

      std::error_code ec{};
      if (std::filesystem::remove_all(candidate.path_, ec) == static_cast<std::uintmax_t>(-1)) {
         co_return std::pair{false, candidate.prefix_ + ec.message() + candidate.path_};
      }
   }

   co_return std::pair{true, std::string{}};
}

std::string
Main::WriteInstallation(std::string const& addonPath, std::string const& installPath) noexcept(
  false
) {
   auto& registry = registry::Get();
   auto& settings = registry.alx_home_->settings_;

   auto const defaultFuelPreset =
     settings->default_fuel_preset_ ? *settings->default_fuel_preset_ : "";
   auto const defaultDeviationPreset =
     settings->default_deviation_preset_ ? *settings->default_deviation_preset_ : "";
   auto const serverPort =
     settings->server_port_ ? static_cast<int32_t>(*settings->server_port_) : -1;

   registry.Clear();

   auto& uninstall = registry.current_version_->uninstall_;

   uninstall->icon_      = installPath + "\\msfs2024-vfrnav_server.exe";
   uninstall->name_      = "MSFS2024 VFRNav' Server";
   uninstall->version_   = std::string{vfrnav::APP_VERSION};
   uninstall->publisher_ = "alx-home";
   uninstall->uninstall_ = installPath + "\\msfs2024-vfrnav_server.exe --uninstall";

   settings->addon_             = addonPath;
   settings->destination_       = installPath;
   settings->auto_start_server_ = true;
   settings->server_port_ =
     serverPort == -1 ? DEFAULT_SERVER_PORT : static_cast<uint16_t>(serverPort);
   settings->lang_ = lang_;

   if (!defaultDeviationPreset.empty()) {
      settings->default_deviation_preset_ = defaultDeviationPreset;
   }

   if (!defaultFuelPreset.empty()) {
      settings->default_fuel_preset_ = defaultFuelPreset;
   }

   std::error_code ec{};
   std::filesystem::create_directory(installPath, ec);
   if (ec) {
      return "Couldn't create directory : " + ec.message() + " \"" + installPath + "\"";
   }

   std::ofstream file(
     installPath + "\\msfs2024-vfrnav_server.exe", std::ios::trunc | std::ios::binary
   );

   if (!file.is_open()) {
      return "Couldn't create file : \"" + installPath + "\\msfs2024-vfrnav_server.exe\"";
   }

   file.write(
     reinterpret_cast<char const*>(  // NOLINT(cppcoreguidelines-pro-type-reinterpret-cast)
       SERVER_BIN.data()
     ),
     static_cast<std::streamsize>(SERVER_BIN.size())  // NOLINT(*-narrowing-conversions)
   );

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

   return {};
}

void
Main::ApplyStartupOption(js::Enum<"Startup", "Login", "Never"> const& startupOption) noexcept(
  false
) {
   if (startupOption == "Startup"_sv) {
      if (auto result = launch_mode::Startup(); result.size()) {
         Warning(result);
      }
   } else if (startupOption == "Login"_sv) {
      if (auto result = launch_mode::Login(); result.size()) {
         Warning(result);
      }
   } else if (auto result = launch_mode::Never(); result.size()) {
      Warning(result);
   }
}

Promise<>
Main::Validate(
  js::Enum<"Startup", "Login", "Never"> startupOption,
  std::string                           addonPath,
  std::string                           installPath
) noexcept(false) {
   if (!co_await AcquireServerLock()) {
      co_return Error(
        "MSFS2024 VFRNav' Server is already running.",
        "Please close the program before retrying the installation process!"
      );
   }

   if (!HasExistingParent(installPath)) {
      co_return Fatal("Parent path not found : ", "\"" + installPath + "\"");
   }

   if (!HasExistingParent(addonPath)) {
      co_return Fatal("Parent path not found : ", "\"" + addonPath + "\"");
   }

   if (
     auto const cleanup = co_await CleanupPreviousPaths(addonPath, installPath);
     HasCleanupError(cleanup)
   ) {
      if (cleanup.second.empty()) {
         co_return;
      }
      co_return Fatal(cleanup.second);
   }

   if (auto const error = WriteInstallation(addonPath, installPath); !error.empty()) {
      co_return Fatal(error);
   }

   if (auto result = launch_mode::Never(); result.size()) {
      Warning(result);
   }

   ApplyStartupOption(startupOption);

   try {
      vfrnav::installer::InstallCommunity(addonPath);
   } catch (std::exception const& e) {
      co_return Fatal(e.what());
   }

   server_lock_.reset();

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
