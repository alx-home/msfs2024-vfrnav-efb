/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright © 2026 Alexandre GARCIN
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

#include "Utils/ServerInstance.h"
#include "windows/Lock.h"

#include <Windows.h>
#include <TlHelp32.h>

#include <chrono>
#include <iterator>
#include <string_view>
#include <thread>
#include <vector>

namespace {

constexpr auto CLOSE_TIMEOUT{std::chrono::milliseconds(10000)};
constexpr auto POLL_INTERVAL{std::chrono::milliseconds(100)};

/**
 * @brief Wait for the single-instance mutex to be released.
 *
 * @param timeout Maximum time to wait.
 * @return Whether the server released its lock before the timeout.
 */
bool
WaitForServerStop(std::chrono::milliseconds timeout) {
   auto const deadline = std::chrono::steady_clock::now() + timeout;
   while (std::chrono::steady_clock::now() < deadline) {
      if (auto lock = win32::CreateLock(SERVER_MUTEX_NAME); lock) {
         return true;
      }

      std::this_thread::sleep_for(POLL_INTERVAL);
   }

   auto lock = win32::CreateLock(SERVER_MUTEX_NAME);
   return static_cast<bool>(lock);
}

/**
 * @brief Mark the running server's tray window as unresponsive.
 *
 * @return Whether the server's tray window was found.
 */
bool
RequestGracefulStop() {
   auto const window = FindWindowA(SERVER_WINDOW_CLASS, SERVER_WINDOW_TITLE);
   if (!window) {
      return false;
   }

   SendMessageA(window, WM_CLOSE_SERVER, 0ul, 0ul);
   return true;
}

/**
 * @brief Terminate remaining server processes when the graceful close did not complete.
 *
 * @return Whether the server mutex is free after terminating every matching process.
 */
bool
TerminateRemainingServers() {
   std::vector<HANDLE> processes{};
   auto const          snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
   if (snapshot == INVALID_HANDLE_VALUE) {
      return false;
   }

   PROCESSENTRY32W entry{};
   entry.dwSize = sizeof(PROCESSENTRY32W);
   for (auto valid = Process32FirstW(snapshot, &entry); valid;
        valid = Process32NextW(snapshot, &entry)) {
      if (std::wstring_view{std::data(entry.szExeFile)} != SERVER_PROCESS_NAME) {
         continue;
      }

      auto const process =
        OpenProcess(SYNCHRONIZE | PROCESS_TERMINATE, FALSE, entry.th32ProcessID);
      if (!process) {
         continue;
      }

      TerminateProcess(process, EXIT_FAILURE);
      processes.push_back(process);
   }

   CloseHandle(snapshot);

   if (!processes.empty()) {
      WaitForMultipleObjects(
        static_cast<DWORD>(processes.size()),
        processes.data(),
        TRUE,
        static_cast<DWORD>(CLOSE_TIMEOUT.count())
      );
   }

   for (auto const process : processes) {
      CloseHandle(process);
   }

   return WaitForServerStop(POLL_INTERVAL);
}

}  // namespace

Promise<bool>
Main::AcquireServerLock() noexcept(false) {
   if (server_lock_) {
      co_return true;
   }

   if (
     auto lock = win32::CreateLock(SERVER_MUTEX_NAME);
     lock
   ) {
      server_lock_.emplace(std::move(lock));
      co_return true;
   }

   if (!co_await CloseRunningServer()) {
      co_return false;
   }

   auto lock = win32::CreateLock(SERVER_MUTEX_NAME);
   if (!lock) {
      co_return false;
   }

   server_lock_.emplace(std::move(lock));
   co_return true;
}

Promise<bool>
Main::CloseRunningServer() noexcept(false) {
   if (
     auto lock = win32::CreateLock(SERVER_MUTEX_NAME);
     lock
   ) {
      co_return true;
   }

   if (!co_await webview_.Call<bool>("close_running_server_popup")) {
      co_return false;
   }

   if (
     auto lock = win32::CreateLock(SERVER_MUTEX_NAME);
     lock
   ) {
      co_return true;
   }

   if (RequestGracefulStop() && WaitForServerStop(CLOSE_TIMEOUT)) {
      co_return true;
   }

   co_return TerminateRemainingServers();
}
