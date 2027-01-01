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

#include "window/FileDialog.h"

#include <windows/Env.h>
#include <windows/Lock.h>
#include <webview/webview.h>
#include <wrl/client.h>
#include <condition_variable>
#include <functional>
#include <optional>
#include <string>
#include <string_view>
#include <utility>

/** @brief Main declaration. */
class Main {
public:
   /** @brief Main declaration.
    *
    * @throws std::exception If the webview cannot be initialized. */
   Main() noexcept(false);

private:
#ifndef WATCH_MODE
   /** @brief Register the embedded web resource handler.
    *
    * @throws std::exception If the resource handler cannot be installed. */
   void InstallResourceHandler() noexcept(false);
#endif
   /** @brief Bind script-callable methods on the webview.
    *
    * @throws std::exception If a binding cannot be installed. */
   void InstallBindings() noexcept(false);

   /** @brief Terminate the webview application.
    *
    * @return Promise completing once termination starts. */
   Promise<> Abort() noexcept(false);
   /** @brief Report whether a path exists.
    *
    * @param path Path to test.
    * @return Whether the path exists. */
   Promise<bool> Exists(std::string path) noexcept(false);
   /** @brief Report whether a path has an existing parent directory.
    *
    * @param path Path to test.
    * @return Whether the parent exists. */
   Promise<bool> ParentExists(std::string path) noexcept(false);
   /** @brief Log a message to the console.
    *
    * @param value Message to log.
    * @return Promise completing after logging. */
   Promise<> Log(std::string value) noexcept(false);
   /** @brief Open a file picker dialog.
    *
    * @param defaultPath Initial directory.
    * @param filters Supported file filters.
    * @return Selected path, or empty when cancelled. */
   Promise<std::string>
   OpenFile(std::string defaultPath, std::vector<dialog::Filter> const& filters) noexcept(false);
   /** @brief Open a folder picker dialog.
    *
    * @param defaultPath Initial directory.
    * @return Selected folder, or empty when cancelled. */
   Promise<std::string> OpenFolder(std::string defaultPath) noexcept(false);
   /** @brief Locate the simulator Community directory.
    *
    * @return Discovered Community path, or empty when not found. */
   Promise<std::string> FindCommunity() noexcept(false);
   /** @brief Locate the simulator installation.
    *
    * @return Discovered simulator path, or empty when not found. */
   Promise<std::string> FindMSFS() noexcept(false);
   /** @brief Return the default installation directory.
    *
    * @return Default installation path. */
   Promise<std::string> DefaultInstallPath() noexcept(false);

   /** @brief Offer to close a running server and wait for it to exit.
    *
    * @return Whether the server is closed and the installation may continue. */
   Promise<bool> CloseRunningServer() noexcept(false);

   /** @brief Acquire the server mutex, offering to close a running server first.
    *
    * @return Whether the mutex was acquired. */
   Promise<bool> AcquireServerLock() noexcept(false);

   /** @brief Store the selected language.
    *
    * @param lang Language code. */
   Promise<> SetLang(std::string lang) noexcept(false);
   /** @brief Return the selected language.
    *
    * @return Language code. */
   Promise<std::string> GetLang() noexcept(false);

   /** @brief Remove previously installed files after user confirmation.
    *
    * @param addonPath Requested addon installation path.
    * @param installPath Requested installation path.
    *
    * @return Whether validation may continue and an error message when cleanup failed.
    * @throws std::bad_alloc If prompt or path strings cannot be allocated. */
   Promise<std::pair<bool, std::string>> CleanupPreviousPaths(
     std::string const& addonPath,
     std::string const& installPath
   ) noexcept(false);

   /** @brief Persist settings and write the installer payload.
    *
    * @param addonPath Addon installation path.
    * @param installPath Installation directory.
    *
    * @return Empty string on success, or an error message.
    * @throws std::bad_alloc If path or diagnostic strings cannot be allocated.
    * @throws std::filesystem::filesystem_error If path access fails. */
   std::string
   WriteInstallation(std::string const& addonPath, std::string const& installPath) noexcept(false);

   /** @brief Apply the selected launch mode and report warnings.
    *
    * @param startupOption Selected startup mode.
    * @throws std::bad_alloc If launch configuration allocates strings. */
   void ApplyStartupOption(js::Enum<"Startup", "Login", "Never"> const& startupOption) noexcept(
     false
   );

   /** @brief Validate installer inputs and install the addon payload.
    *
    * @param startupOption Selected startup mode.
    * @param communityPath Community addon destination.
    * @param installPath Installer payload directory.
    * @throws std::bad_alloc If validation or installation data cannot be allocated. */
   Promise<> Validate(
     js::Enum<"Startup", "Login", "Never"> startupOption,
     std::string                           communityPath,
     std::string                           installPath
   ) noexcept(false);

   /** @brief Display a warning message to the user.
    *
    * @param message Warning text or values.
    * @throws std::bad_alloc If message formatting allocates strings. */
   template <class... STR>
   void Warning(STR&&... message) noexcept(false);
   /** @brief Display an error message to the user.
    *
    * @param message Error text or values.
    * @throws std::bad_alloc If message formatting allocates strings. */
   template <class... STR>
   void Error(STR&&... message) noexcept(false);
   /** @brief Display a fatal message to the user.
    *
    * @param message Fatal text or values.
    * @throws std::bad_alloc If message formatting allocates strings. */
   template <class... STR>
   void Fatal(STR&&... message) noexcept(false);
   /** @brief Display an informational message to the user.
    *
    * @param message Information text or values.
    * @throws std::bad_alloc If message formatting allocates strings. */
   template <class... STR>
   void Info(STR&&... message) noexcept(false);

private:
   struct InstallSucess {
      using Resolvers = std::
        pair<std::reference_wrapper<Resolve<bool> const>, std::reference_wrapper<Reject const>>;

      Promise<> promise_;
      Resolvers resolvers_;
   };

   std::optional<win32::Mutex>    server_lock_{};
   std::string                    lang_{"default"};
   std::unique_ptr<InstallSucess> install_success_{};
   std::mutex                     install_success_mutex_;
   std::condition_variable        install_success_cv_;

   webview::webview webview_;

   /** @brief Bind a non-const member as a script-callable function.
    *
    * @param name Script-visible name.
    * @param member_ptr Member to expose.
    * @throws std::exception If the platform binding fails. */
   template <class RETURN, class... ARGS>
   void Bind(std::string_view name, RETURN (Main::*member_ptr)(ARGS...)) noexcept(false);

   /** @brief Bind a const member as a script-callable function.
    *
    * @param name Script-visible name.
    * @param member_ptr Member to expose.
    * @throws std::exception If the platform binding fails. */
   template <class RETURN, class... ARGS>
   void Bind(std::string_view name, RETURN (Main::*member_ptr)(ARGS...) const) noexcept(false);
};

template <class... STR>
void
Main::Warning(STR&&... message) noexcept(false) {
   if constexpr (
     (sizeof...(STR) == 1) && !(std::is_constructible_v<std::string_view, STR> && ...)
   ) {
      // message is already a vector
      webview_.Eval(
        R"(window.display_warning()" + js::Stringify(std::forward<STR>(message)...) + R"();)"
      );
   } else {
      webview_.Eval(
        R"(window.display_warning()"
        + js::Stringify(std::vector<std::string_view>{std::forward<STR>(message)...}) + R"();)"
      );
   }
}

template <class... STR>
void
Main::Error(STR&&... message) noexcept(false) {
   if constexpr (
     (sizeof...(STR) == 1) && !(std::is_constructible_v<std::string_view, STR> && ...)
   ) {
      // message is already a vector
      webview_.Eval(
        R"(window.display_error()" + js::Stringify(std::forward<STR>(message)...) + R"();)"
      );
   } else {
      webview_.Eval(
        R"(window.display_error()"
        + js::Stringify(  // NOLINT(cppcoreguidelines-pro-bounds-array-to-pointer-decay)
          std::vector<std::string_view>{
            std::forward<STR>(message)...  // NOLINT(cppcoreguidelines-pro-bounds-array-to-pointer-decay)
          }
        )
        + R"();)"
      );
   }
}

template <class... STR>
void
Main::Fatal(STR&&... message) noexcept(false) {
   if constexpr (
     (sizeof...(STR) == 1) && !(std::is_constructible_v<std::string_view, STR> && ...)
   ) {
      // message is already a vector
      webview_.Eval(
        R"(window.display_fatal()" + js::Stringify(std::forward<STR>(message)...) + R"();)"
      );
   } else {
      webview_.Eval(
        R"(window.display_fatal()"
        + js::Stringify(  // NOLINT(cppcoreguidelines-pro-bounds-array-to-pointer-decay)
          std::vector<std::string_view>{
            std::forward<STR>(message)...  // NOLINT(cppcoreguidelines-pro-bounds-array-to-pointer-decay)
          }
        )
        + R"();)"
      );
   }
}

template <class... STR>
void
Main::Info(STR&&... message) noexcept(false) {
   if constexpr (
     (sizeof...(STR) == 1) && !(std::is_constructible_v<std::string_view, STR> && ...)
   ) {
      // message is already a vector
      webview_.Eval(
        R"(window.display_info()" + js::Stringify(std::forward<STR>(message)...) + R"();)"
      );
   } else {
      webview_.Eval(
        R"(window.display_info()"
        + js::Stringify(std::vector<std::string_view>{std::forward<STR>(message)...}) + R"();)"
      );
   }
}
