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
#include <array>
#include <combaseapi.h>
#include <exception>
#include <filesystem>
#include <json/json.h>
#include <mutex>
#include <objbase.h>
#include <promise/promise.h>
#include <ranges>
#include <span>
#include <string>
#include <string_view>
#include <thread>
#include <unordered_map>
#include <windows/Env.h>
#include <winnt.h>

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

namespace {

enum class Type { FILE, FOLDER, SAVE };
constexpr wchar_t FIRST_PRINTABLE_CHARACTER = L' ';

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

   bool Show(HWND owner = nullptr) {
      if (HRESULT result = fdialog_->Show(owner); FAILED(result)) {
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
  std::vector<Filter> const&   filters,
  std::filesystem::path const& value,
  std::wstring const&          name = {}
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

   if (!fdialog.Show()) {
      throw Exception{"FileDialog closed"};
   }

   return utils::NarrowString(fdialog.GetResult());
}

template <Type TYPE>
Promise<std::string>
Open(std::string_view path, std::vector<Filter> filters, std::string_view name = {}) {
   static std::mutex                                        s__thread_mutex{};
   static std::unordered_map<std::thread::id, std::jthread> s__threads{};

   co_return co_await [path, filters = std::move(filters), name = std::string{name}](
                        Resolve<std::string> const& resolve,
                        Reject const&               reject
                      ) -> Promise<std::string> {
      std::scoped_lock lock{s__thread_mutex};
      std::jthread     thread{
        [resolve = resolve.shared_from_this(),
         reject  = reject.shared_from_this(),
         filters = std::move(filters),
         name    = name.empty() ? std::wstring{} : utils::WidenString(name),
         value   = std::filesystem::path{ReplaceEnv(std::string{path})}]() {
           ScopeExit _{[]() constexpr {
              std::scoped_lock lock{s__thread_mutex};

              auto it = s__threads.find(std::this_thread::get_id());
              assert(it != s__threads.end());
              it->second.detach();
              s__threads.erase(it);
           }};

           try {
              return (*resolve)(RunDialog<TYPE>(filters, value, name));
           } catch (...) {
              return (*reject)(std::current_exception());
           }
        }
      };
      s__threads.emplace(thread.get_id(), std::move(thread));

      co_return;
   };
}
}  // namespace

Promise<std::string>
OpenFile(std::string_view path, std::vector<Filter> filters) {
   return MakePromise(Open<Type::FILE>, path, std::move(filters), std::string_view{});
}

Promise<std::string>
SaveFile(std::string_view name, std::vector<Filter> filters) {
   return MakePromise(Open<Type::SAVE>, std::string_view{}, std::move(filters), name);
}

Promise<std::string>
OpenFolder(std::string_view path) {
   return MakePromise(Open<Type::FOLDER>, path, std::vector<dialog::Filter>{}, std::string_view{});
}
}  // namespace dialog
