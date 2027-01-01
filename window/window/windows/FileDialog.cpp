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

#include "window/FileDialog.h"
#include "utils/Scoped.h"
#include "utils/String.h"

#include <ShObjIdl_core.h>
#include <WinUser.h>
#include <array>
#include <atomic>
#include <combaseapi.h>
#include <cstdint>
#include <exception>
#include <filesystem>
#include <json/json.h>
#include <objbase.h>
#include <promise/Pool.h>
#include <promise/promise.h>
#include <ranges>
#include <span>
#include <string>
#include <string_view>
#include <windows/Env.h>
#include <windows/Window.h>
#include <winnt.h>
#include <winuser.h>

#include <algorithm>
#include <cassert>
#include <memory>
#include <vector>

namespace dialog {
struct Exception : std::exception {
   explicit Exception(std::string_view msg)
      : std::exception{}
      , message_{msg} {}

   [[nodiscard]] char const* what() const noexcept override { return message_.c_str(); }

   std::string message_;
};

class DialogCancellationAccess {
public:
   static void Attach(Cancellation& cancellation, HWND window) {
      cancellation.dialog_.store(
        reinterpret_cast<std::uintptr_t>(window)  // NOLINT(cppcoreguidelines-pro-type-reinterpret-cast)
      );
   }

   static void Detach(Cancellation& cancellation) { cancellation.dialog_.store(0); }

   static bool Cancelled(Cancellation const& cancellation) { return cancellation.cancelled_.load(); }
};

namespace {

enum class Type { FILE, FOLDER, SAVE };
constexpr wchar_t     FIRST_PRINTABLE_CHARACTER = L' ';
constexpr std::size_t DIALOG_CLASS_NAME_LENGTH  = 16;
constexpr UINT        DIALOG_WATCH_INTERVAL_MS  = 50;
constexpr std::size_t DIALOG_POOL_SIZE          = 4;
constexpr UINT        DIALOG_TOP_MOST_FLAGS =
  SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW;
constexpr int   NO_WINDOW_CLASS_CHARACTERS = 0;
constexpr DWORD NO_THREAD_ID               = 0;

struct DialogWindowSearch {
   HWND window_{nullptr};
};

BOOL CALLBACK
FindDialogWindowCallback(HWND window, LPARAM lparam) {
   auto* search = reinterpret_cast<DialogWindowSearch*>(  // NOLINT(cppcoreguidelines-pro-type-reinterpret-cast)
     lparam
   );

   if (!IsWindowVisible(window)) {
      return TRUE;
   }

   std::array<wchar_t, DIALOG_CLASS_NAME_LENGTH> class_name{};
   auto const                                    count = GetClassNameW(
     window, class_name.data(), static_cast<int>(class_name.size())
   );
   if (count == NO_WINDOW_CLASS_CHARACTERS) {
      return TRUE;
   }

   if (std::wstring_view{class_name.data(), static_cast<std::size_t>(count)} == L"#32770") {
      search->window_ = window;
      return FALSE;
   }

   return TRUE;
}

HWND
FindDialogWindow(DWORD thread_id) {
   DialogWindowSearch search{};
   EnumThreadWindows(
     thread_id,
     FindDialogWindowCallback,
     reinterpret_cast<LPARAM>(&search)  // NOLINT(cppcoreguidelines-pro-type-reinterpret-cast)
   );
   return search.window_;
}

void
ApplyTopMost(HWND window) {
   SetWindowPos(window, HWND_TOPMOST, 0, 0, 0, 0, DIALOG_TOP_MOST_FLAGS);
}

void
BringDialogToForeground(HWND window, DWORD dialog_thread) {
   ApplyTopMost(window);
   ShowWindow(window, SW_SHOWNORMAL);

   auto const  foreground          = GetForegroundWindow();
   DWORD const foreground_thread   = foreground != nullptr
                                       ? GetWindowThreadProcessId(foreground, nullptr)
                                       : NO_THREAD_ID;
   DWORD const current_thread      = GetCurrentThreadId();
   bool const  attached_foreground = foreground_thread != NO_THREAD_ID
                                  && foreground_thread != current_thread
                                  && AttachThreadInput(current_thread, foreground_thread, TRUE)
                                       != FALSE;
   bool const  attached_dialog     = dialog_thread != NO_THREAD_ID
                                 && dialog_thread != current_thread
                                 && AttachThreadInput(current_thread, dialog_thread, TRUE) != FALSE;

   BringWindowToTop(window);
   SetForegroundWindow(window);
   SetFocus(window);

   if (attached_dialog) {
      AttachThreadInput(current_thread, dialog_thread, FALSE);
   }

   if (attached_foreground) {
      AttachThreadInput(current_thread, foreground_thread, FALSE);
   }
}

void
KeepDialogAbove(HWND window, HWND tracked_window, DWORD thread_id) {
   if (window != tracked_window) {
      BringDialogToForeground(window, thread_id);
      return;
   }

   if ((GetWindowLongPtrW(window, GWL_EXSTYLE) & WS_EX_TOPMOST) == 0) {
      ApplyTopMost(window);
   }
}

void
CancelDialogIfRequested(
  HWND                                 window,
  std::shared_ptr<Cancellation> const& cancellation
) {
   if (!cancellation) {
      return;
   }

   DialogCancellationAccess::Attach(*cancellation, window);

   if (DialogCancellationAccess::Cancelled(*cancellation)) {
      PostMessageW(window, WM_CLOSE, 0, 0);
   }
}

constexpr UINT_PTR DIALOG_WATCH_TIMER_ID = 1;

struct DialogWatcher {
   DWORD                         thread_id_{};
   std::shared_ptr<Cancellation> cancellation_{};
   HWND                          tracked_window_{nullptr};

   LRESULT OnMessage(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
      if (msg == WM_TIMER) {
         Tick();
         return 0;
      }

      return DefWindowProcW(hwnd, msg, wp, lp);
   }

   void Tick() {
      auto const window = FindDialogWindow(thread_id_);
      if (window != nullptr) {
         CancelDialogIfRequested(window, cancellation_);
         KeepDialogAbove(window, tracked_window_, thread_id_);
         tracked_window_ = window;
      } else {
         tracked_window_ = nullptr;
      }
   }
};

promise::Pool<DIALOG_POOL_SIZE>&
DialogPool() {
   static promise::Pool<DIALOG_POOL_SIZE> s__pool{"FileDialog"};
   return s__pool;
}

class FileDialog {
public:
   using Fdialog = std::unique_ptr<IFileDialog, void (*)(IFileDialog*)>;

   explicit FileDialog(bool save)
      : fdialog_{[save]() {
         // CREATE FileOpenDialog or FileSaveDialog OBJECT
         IFileDialog* fdialog_ptr = nullptr;

#ifdef __clang__
#   pragma clang diagnostic push
#   pragma clang diagnostic ignored "-Wlanguage-extension-token"
#endif
         if (
           HRESULT result = CoCreateInstance(
             save ? CLSID_FileSaveDialog : CLSID_FileOpenDialog,
             nullptr,
             CLSCTX_INPROC_SERVER,
             IID_PPV_ARGS(&fdialog_ptr)
           );
           FAILED(result)
         ) {
            throw Exception{"FileDialog::CoCreateInstance error: " + std::to_string(result)};
         }
#ifdef __clang__
#   pragma clang diagnostic pop
#endif
         return Fdialog{fdialog_ptr, [](IFileDialog* fdialog) {
                           fdialog->Release();
                        }};
      }()} {
   }

   void SetFileName(std::wstring name) {
      if (HRESULT result = fdialog_->SetFileName(name.c_str()); FAILED(result)) {
         throw Exception{"FileDialog::SetFileName error: " + std::to_string(result)};
      }
   }

   void SetFileTypes(std::span<COMDLG_FILTERSPEC> types) {
      fdialog_->SetFileTypes(static_cast<UINT>(types.size()), types.data());
   }

   void AddOptions(FILEOPENDIALOGOPTIONS option) {
      DWORD flags = 0;
      if (HRESULT result = fdialog_->GetOptions(&flags); FAILED(result)) {
         throw Exception{"FileDialog::GetOption error: " + std::to_string(result)};
      }

      if (HRESULT result = fdialog_->SetOptions(flags | option); FAILED(result)) {
         throw Exception{"FileDialog::SetOptions error: " + std::to_string(result)};
      }
   }

   void SetFolder(std::wstring path) {
      std::ranges::transform(path, path.begin(), [](wchar_t value) {
         return value == L'/' ? L'\\' : value;
      });

      std::unique_ptr<IShellItem, void (*)(IShellItem*)> item{nullptr, [](IShellItem*) {}};
      {
         IShellItem* cur_folder = nullptr;

#ifdef __clang__
#   pragma clang diagnostic push
#   pragma clang diagnostic ignored "-Wlanguage-extension-token"
#endif
         if (
           HRESULT result =
             SHCreateItemFromParsingName(path.c_str(), nullptr, IID_PPV_ARGS(&cur_folder));
           FAILED(result)
         ) {
            throw Exception{
              "FileDialog::SHCreateItemFromParsingName error: " + std::to_string(result)
            };
         }
#ifdef __clang__
#   pragma clang diagnostic pop
#endif

         item = {cur_folder, [](IShellItem* pCurFolder) {
                    pCurFolder->Release();
                 }};
      };

      if (HRESULT result = fdialog_->SetFolder(item.get()); FAILED(result)) {
         throw Exception{"FileDialog::SetFolder error: " + std::to_string(result)};
      }
   }

   bool Show(std::shared_ptr<Cancellation> const& cancellation = {}) {
      DialogWatcher watcher{
        .thread_id_    = GetCurrentThreadId(),
        .cancellation_ = cancellation,
      };
      auto          watcher_window = win32::CreateMessageWindow<"FileDialogWatcher">(watcher);
      if (!watcher_window) {
         throw Exception{"FileDialog::CreateMessageWindow error"};
      }

      UINT_PTR const timer = SetTimer(
        watcher_window.get(), DIALOG_WATCH_TIMER_ID, DIALOG_WATCH_INTERVAL_MS, nullptr
      );
      if (timer == 0) {
         throw Exception{"FileDialog::SetTimer error"};
      }

      ScopeExit cleanup{[&]() {
         KillTimer(watcher_window.get(), DIALOG_WATCH_TIMER_ID);
         if (cancellation) {
            DialogCancellationAccess::Detach(*cancellation);
         }
      }};

      HRESULT result = fdialog_->Show(nullptr);

      if (FAILED(result)) {
         if (result == HRESULT_FROM_WIN32(ERROR_CANCELLED)) {
            return false;
         }
         throw Exception{"FileDialog::Show error: " + std::to_string(result)};
      }

      return true;
   }

   std::wstring GetResult() {

      std::unique_ptr<IShellItem, void (*)(IShellItem*)> files{nullptr, [](IShellItem*) {}};
      {
         //  RETRIEVE FILE NAME FROM THE SELECTED ITEM
         IShellItem* files_ptr = nullptr;
         if (HRESULT result = fdialog_->GetResult(&files_ptr); FAILED(result)) {
            throw Exception{"FileDialog::GetResult error: " + std::to_string(result)};
         }

         files = {files_ptr, [](IShellItem* files) {
                     files->Release();
                  }};
      };

      LPWSTR result_ptr = nullptr;
      if (HRESULT result = files->GetDisplayName(SIGDN_FILESYSPATH, &result_ptr); FAILED(result)) {
         throw Exception{"FileDialog::GetDisplayName error: " + std::to_string(result)};
      }

      std::wstring result{result_ptr};
      CoTaskMemFree(result_ptr);
      return result;
   }

   auto operator->() { return fdialog_.get(); }

   auto operator->() const { return fdialog_.get(); }

private:
   Fdialog fdialog_;
};

void
ConfigureFilters(FileDialog& fdialog, std::vector<Filter> const& filters) {
   std::vector<std::pair<std::wstring, std::wstring>> wfilters{};
   for (auto const& filter : filters) {
      wfilters.emplace_back(
        utils::WidenString(filter.name_),
        utils::WidenString(
          filter.value_ | std::views::join_with(';') | std::ranges::to<std::string>()
        )
      );
   }

   std::vector<COMDLG_FILTERSPEC> file_types{};
   file_types.reserve(wfilters.size());
   for (auto const& [name, filter] : wfilters) {
      file_types.emplace_back(
        COMDLG_FILTERSPEC{.pszName = name.c_str(), .pszSpec = filter.c_str()}
      );
   }

   fdialog.SetFileTypes(file_types);
}

void
SetInitialFolder(FileDialog& fdialog, std::filesystem::path const& value) {
   if (!std::filesystem::exists(value)) {
      return;
   }

   auto path{value};
   if (!std::filesystem::is_directory(path)) {
      path = path.parent_path();
   }

   fdialog.SetFolder(path);
}

template <Type TYPE>
std::string
RunDialog(
  std::vector<Filter> const&          filters,
  std::filesystem::path const&        value,
  std::wstring const&                 name         = {},
  std::shared_ptr<Cancellation> const& cancellation = {}
) {
   FileDialog fdialog{TYPE == Type::SAVE};

   if constexpr (TYPE == Type::FILE || TYPE == Type::SAVE) {
      if (!filters.empty()) {
         ConfigureFilters(fdialog, filters);
      }
   } else {
      fdialog.AddOptions(FOS_PICKFOLDERS);
   }

   SetInitialFolder(fdialog, value);

   if constexpr (TYPE == Type::SAVE) {
      if (!name.empty()) {
         std::wstring suggested{name};
         std::ranges::transform(suggested, suggested.begin(), [](wchar_t value) {
            return (value < FIRST_PRINTABLE_CHARACTER) ? FIRST_PRINTABLE_CHARACTER : value;
         });
         fdialog.SetFileName(suggested);
      }
   }

   if (!fdialog.Show(cancellation)) {
      throw Exception{"FileDialog closed"};
   }

   return utils::NarrowString(fdialog.GetResult());
}

template <Type TYPE>
Promise<std::string>
Open(
  std::string_view                    path,
  std::vector<Filter>                 filters,
  std::string_view                    name,
  std::shared_ptr<Cancellation> const& cancellation
) {
   return DialogPool().Dispatch(
     [filters  = std::move(filters),
      name     = name.empty() ? std::wstring{} : utils::WidenString(name),
      value    = std::filesystem::path{ReplaceEnv(std::string{path})},
      cancellation]() {
        HRESULT const result =
          CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
        ScopeExit uninitialize{[result]() constexpr {
           if (SUCCEEDED(result)) {
              CoUninitialize();
           }
        }};

        return RunDialog<TYPE>(filters, value, name, cancellation);
     }
   );
}
}  // namespace

void
Cancellation::Cancel() noexcept {
   cancelled_.store(true);

   auto const window = reinterpret_cast<HWND>(  // NOLINT(cppcoreguidelines-pro-type-reinterpret-cast)
     dialog_.load()
   );
   if (window != nullptr && IsWindow(window) != FALSE) {
      PostMessageW(window, WM_CLOSE, 0, 0);
   }
}

Promise<std::string>
OpenFile(
  std::string_view                    path,
  std::vector<Filter>                 filters,
  std::shared_ptr<Cancellation> const& cancellation
) {
   return MakePromise(
     Open<Type::FILE>, path, std::move(filters), std::string_view{}, cancellation
   );
}

Promise<std::string>
SaveFile(
  std::string_view                    name,
  std::vector<Filter>                 filters,
  std::shared_ptr<Cancellation> const& cancellation
) {
   return MakePromise(Open<Type::SAVE>, std::string_view{}, std::move(filters), name, cancellation);
}

Promise<std::string>
OpenFolder(std::string_view path, std::shared_ptr<Cancellation> const& cancellation) {
   return MakePromise(
     Open<Type::FOLDER>, path, std::vector<dialog::Filter>{}, std::string_view{}, cancellation
   );
}
}  // namespace dialog
