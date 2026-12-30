/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright ? 2024 Alexandre GARCIN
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

#include "SimConnect.h"
#include "SimConnectInterface.inl"

#include "main.h"

#include <cstdint>
#include <exception>
#include <memory>
#include <SimConnect.h>
#include <synchapi.h>
#include <utils/MessageQueue.h>
#include <utils/Pool.h>
#include <winbase.h>
#include <Windows.h>
#include <winuser.h>

using namespace std::chrono_literals;

namespace smc {
namespace {
constexpr std::chrono::seconds FACILITY_RESPONSE_TIMEOUT{5};

}  // namespace

inline Promise<void>
SimConnect::WaitProxyReady() const {
   std::exception_ptr exception{};

   try {
      co_await Connected();
   } catch (...) {
      exception = std::current_exception();
   }

   if (exception) {
      co_await main_.MainPool::Dispatch();
      std::rethrow_exception(exception);
   }

   co_await Ensure();
}

template <class FUN>
Promise<promise::return_t<promise::return_t<FUN>>>
SimConnect::InvokeProxy(FUN& func) const {
   using RETURN       = promise::return_t<FUN>;
   using PROMISE_TYPE = promise::return_t<RETURN>;
   std::exception_ptr exception{};
   try {
      assert(std::this_thread::get_id() == MessageQueue::ThreadId());
      if constexpr (std::is_void_v<PROMISE_TYPE>) {
         if constexpr (promise::IS_PROMISE_FUNCTION<FUN>) {
            co_await func;
         } else {
            static_assert(
              promise::IS_WPROMISE<RETURN>,
              "FUN must return a Promise if it's not a promise function"
            );
            co_await func();
         }
         co_await main_.MainPool::Dispatch();
         co_return;
      } else if constexpr (promise::IS_PROMISE_FUNCTION<FUN>) {
         auto result = co_await func;
         co_await main_.MainPool::Dispatch();
         co_return result;
      } else {
         static_assert(
           promise::IS_WPROMISE<RETURN>, "FUN must return a Promise if it's not a promise function"
         );
         auto result = co_await func();
         co_await main_.MainPool::Dispatch();
         co_return result;
      }
   } catch (QueueStopped const&) {
      throw;
   } catch (...) {
      exception = std::current_exception();
   }

   assert(exception);
   co_await main_.MainPool::Dispatch();
   std::rethrow_exception(exception);
}

template <class FUN>
[[nodiscard]] Promise<promise::return_t<promise::return_t<FUN>>>
SimConnect::Proxy(FUN func) const {
   using RETURN       = promise::return_t<FUN>;
   using PROMISE_TYPE = promise::return_t<RETURN>;

   return [this, func = std::move(func)] mutable -> Promise<PROMISE_TYPE> {
      co_await WaitProxyReady();

      if constexpr (std::is_void_v<PROMISE_TYPE>) {
         co_await InvokeProxy(func);
         co_return;
      } else {
         co_return co_await InvokeProxy(func);
      }
   };
}

template <typename>
inline constexpr bool ALWAYS_FALSE = false;

template <DataId ID>
bool
SimConnect::AddToDataDefinition(
  std::string_view                datumName,
  SIMCONNECT_DATATYPE             datumType,
  std::optional<std::string_view> unitsName,
  DWORD                           groupId
) {
   auto handle = handle_.lock();
   if (!handle) {
      return false;
   }

   return AddToDataDefinition<ID>(handle, datumName, datumType, unitsName, groupId);
}

template <DataId ID>
bool
SimConnect::AddToDataDefinition(
  std::shared_ptr<void*> const&   handle,
  std::string_view                datumName,
  SIMCONNECT_DATATYPE             datumType,
  std::optional<std::string_view> unitsName,
  std::optional<DWORD>            groupId
) {
   std::string const datum_name{datumName};
   std::string const units_name{unitsName.value_or(std::string_view{})};
   return SimConnect_AddToDataDefinition(
            *handle,
            static_cast<uint32_t>(ID),
            datum_name.c_str(),
            unitsName ? units_name.c_str() : nullptr,
            datumType,
            0,
            groupId.value_or(SIMCONNECT_UNUSED)
          )
          == S_OK;
}

template <DataId ID, class T>
bool
SimConnect::AddToDataDefinition(std::shared_ptr<void*> const& handle) {
   return std::apply(
     [&](auto&&... member) constexpr {
        return (
          AddToDataDefinition<ID>(
            handle, member.name_, member.type_.VALUE_S, member.unit_, member.group_id_
          )
          && ...
        );
     },
     T::MEMBERS
   );
}

template <DataId ID>
bool
SimConnect::AddToFacilityDefinition(std::string_view fieldName) {
   auto handle = handle_.lock();
   if (!handle) {
      return false;
   }

   return AddToFacilityDefinition<ID>(handle, fieldName);
}

template <DataId ID, class T>
bool
SimConnect::AddFacilityMembers(std::shared_ptr<void*> const& handle) {
   if constexpr (requires { T::MEMBERS; }) {
      return std::apply(
        [&](auto const&... member) constexpr {
           return (AddToFacilityDefinition<ID>(handle, member.GetName()) && ...);
        },
        T::MEMBERS
      );
   } else {
      return true;
   }
}

template <DataId ID, class T, class SECTION>
bool
SimConnect::AddFacilitySection(std::shared_ptr<void*> const& handle, SECTION const& section) {
   auto const name = section.GetName();
   if (!AddToFacilityDefinition<ID>(handle, "OPEN " + std::string{name})) {
      return false;
   }

   using MEMBER = std::remove_cvref_t<decltype(std::declval<T>().*section.GetMember())>;
   if constexpr (requires { typename MEMBER::value_type; }) {
      if (!AddToFacilityDefinition<ID, typename MEMBER::value_type>(handle)) {
         return false;
      }
   } else if (!AddToFacilityDefinition<ID, MEMBER>(handle)) {
      return false;
   }

   return AddToFacilityDefinition<ID>(handle, "CLOSE " + std::string{name});
}

template <DataId ID, class T>
bool
SimConnect::AddFacilitySections(std::shared_ptr<void*> const& handle) {
   if constexpr (requires { T::SECTIONS; }) {
      return std::apply(
        [&](auto const&... member) constexpr {
           return (AddFacilitySection<ID, T>(handle, member) && ...);
        },
        T::SECTIONS
      );
   } else {
      return true;
   }
}

template <DataId ID, class T>
bool
SimConnect::AddToFacilityDefinition(std::shared_ptr<void*> const& handle) {
   return AddFacilityMembers<ID, T>(handle) && AddFacilitySections<ID, T>(handle);
}

template <DataId ID>
bool
SimConnect::AddToFacilityDefinition(
  std::shared_ptr<void*> const& handle,
  std::string_view              fieldName
) {
   std::string const name{fieldName};
   return SimConnect_AddToFacilityDefinition(*handle, static_cast<uint32_t>(ID), name.c_str())
          == S_OK;
}

template <DataId ID, class T>
bool
SimConnect::AddToDataDefinition() {
   auto handle = handle_.lock();
   if (!handle) {
      return false;
   }
   return AddToDataDefinition<ID, T>(handle);
}

template <DataId ID, class DATA_TYPE>
void
SimConnect::ProcessSimObjectTypeData(
  SIMCONNECT_RECV_SIMOBJECT_DATA_BYTYPE const& data,
  std::vector<DATA_TYPE>&                      result,
  Reject const&                                reject
) {
   if (data.dwDefineID != static_cast<DWORD>(ID)) {
      MakeReject<UnknownError>(
        reject, "Received data for unknown request ID or data type mismatch"
      );
      return;
   }

   auto const header_size = sizeof(SIMCONNECT_RECV_SIMOBJECT_DATA_BYTYPE) - sizeof(data.dwSize);
   if (Size<DATA_TYPE>() > (data.dwSize - header_size)) {
      MakeReject<UnknownError>(
        reject,
        "Received data size does not match expected size for requested data type ("
          + std::to_string(data.dwSize - header_size) + " vs " + std::to_string(Size<DATA_TYPE>())
          + ")"
      );
      return;
   }

   assert(std::this_thread::get_id() == MessageQueue::ThreadId());
   result.emplace_back(StaticCast<DATA_TYPE>(data.dwData));
}

template <class DATA_TYPE>
Promise<void>
SimConnect::WaitAndResolveSimObjectType(
  std::shared_ptr<std::vector<DATA_TYPE>>                result,
  std::shared_ptr<Resolve<std::vector<DATA_TYPE>> const> resolve,
  std::shared_ptr<Reject const>                          reject
) const {
   std::size_t count = 0;
   while (true) {
      co_await Wait(1s);

      if (!count || (result->size() > count)) {
         count = result->size();
         continue;
      }

      break;
   }

   assert(std::this_thread::get_id() == MessageQueue::ThreadId());
   auto const current = handle_.lock();
   if (!current) {
      MakeReject<Disconnected>(*reject);
      co_return;
   }

   (*resolve)(std::move(*result));
}

template <DataId ID, class DATA_TYPE>
Promise<std::vector<DATA_TYPE>>
SimConnect::RequestDataOnSimObjectType(
  SIMCONNECT_SIMOBJECT_TYPE objectType,
  uint32_t                  radius,
  std::shared_ptr<void*>    handle
) {
   auto const request_id = ++request_id_;

   return Promise{
     [this, handle, objectType, radius, request_id](
       Resolve<std::vector<DATA_TYPE>> const& resolve, Reject const& reject
     ) mutable -> Promise<std::vector<DATA_TYPE>> {
        if (!handle) {
           handle = handle_.lock();
           if (!handle) {
              MakeReject<Disconnected>(reject);
              co_return;
           }
        }

        auto const result = std::make_shared<std::vector<DATA_TYPE>>();
        pending_simobject_type_.try_emplace(
          request_id,
          [this,
           reject = reject.shared_from_this(),
           result](SIMCONNECT_RECV_SIMOBJECT_DATA_BYTYPE const& data) {
             ProcessSimObjectTypeData<ID, DATA_TYPE>(data, *result, *reject);
          },
          reject.shared_from_this()
        );

        WaitAndResolveSimObjectType(result, resolve.shared_from_this(), reject.shared_from_this())
          .Detach();
        if (
          SimConnect_RequestDataOnSimObjectType(
            *handle,
            static_cast<SIMCONNECT_DATA_REQUEST_ID>(request_id),
            static_cast<uint32_t>(ID),
            static_cast<DWORD>(radius),
            objectType
          )
          != S_OK
        ) {
           MakeReject<UnknownError>(reject, "Failed to request data on sim object");
           co_return;
        }

        if (!TrackRequestSendId(handle, request_id)) {
           reject.Apply<UnknownError>("Failed to track data-on-simobject-type request");
           co_return;
        }
     }
   }.Finally([this, request_id]() {
      assert(std::this_thread::get_id() == MessageQueue::ThreadId());
      ClearTrackedSendId(request_id);
      pending_simobject_type_.erase(request_id);
   });
}

template <class DATA_TYPE>
struct SimConnect::FacilityDataCollector {
   /** @brief Collect streamed facility chunks and resolve on completion. */
   DATA_TYPE                                 result_{};
   std::shared_ptr<facility::Processor>      process_{};
   std::shared_ptr<Reject const>             reject_{};
   std::shared_ptr<Resolve<DATA_TYPE> const> resolve_{};

   /** @brief Process one facility data chunk or its end marker. */
   void operator()(std::variant<
                   std::reference_wrapper<SIMCONNECT_RECV_FACILITY_DATA const>,
                   std::reference_wrapper<SIMCONNECT_RECV_FACILITY_DATA_END const>> const& data) {
      if (!process_) {
         process_ = result_.GetProcessor();
      }

      if (
        std::holds_alternative<std::reference_wrapper<SIMCONNECT_RECV_FACILITY_DATA_END const>>(
          data
        )
      ) {
         Finish();
         return;
      }

      ProcessChunk(data);
   }

private:
   /** @brief Resolve or reject once the end marker arrives. */
   void Finish() {
      if (!process_) {
         MakeReject<UnknownError>(
           *reject_, "Received facility data end without receiving any data"
         );
      } else {
         (*resolve_)(std::move(result_));
      }
   }

   /** @brief Process one streamed facility chunk. */
   void ProcessChunk(
     std::variant<
       std::reference_wrapper<SIMCONNECT_RECV_FACILITY_DATA const>,
       std::reference_wrapper<SIMCONNECT_RECV_FACILITY_DATA_END const>> const& data
   ) {
      if (!process_) {
         MakeReject<UnknownError>(
           *reject_, "Failed to get processor for facility data, cannot process data"
         );
         return;
      }

      std::string error{};
      std::tie(process_, error) = (*process_)(
        std::get<std::reference_wrapper<SIMCONNECT_RECV_FACILITY_DATA const>>(data).get()
      );
      if (!error.empty()) {
         MakeReject<UnknownError>(*reject_, "Failed to process facility data: " + error);
      }
   }
};

template <class TYPE>
struct SimConnect::FacilitiesListCollector {
   /** @brief Collect facilities list entries and resolve on the final page. */
   std::vector<FacilityType<TYPE>>                                 result_{};
   std::shared_ptr<Resolve<std::vector<FacilityType<TYPE>>> const> resolve_{};
   std::shared_ptr<Reject const>                                   reject_{};
   std::shared_ptr<std::size_t>                                    remaining_{};

   /** @brief Process one facilities list page. */
   void operator()(SIMCONNECT_RECV_FACILITIES_LIST const& data) {
      if (*remaining_ == std::numeric_limits<std::size_t>::max()) {
         *remaining_ = data.dwOutOf;
      }

      if (*remaining_ == 0) {
         reject_->Apply<UnknownError>("Received facilities list with zero total count");
         return;
      }

      --*remaining_;

      auto const& list = static_cast<TYPE const&>(data);
      for (std::size_t i = 0; i < data.dwArraySize; ++i) {
         result_.emplace_back(list.rgData[i]);
      }

      if (data.dwEntryNumber == (data.dwOutOf - 1)) {
         assert(*remaining_ == 0);
         (*resolve_)(std::move(result_));
      }
   }
};

inline Promise<void>
SimConnect::WatchFacilitiesListTimeout(
  std::shared_ptr<std::size_t>  remaining,
  std::shared_ptr<Reject const> reject
) const {
   co_await Ensure();

   std::size_t last_remaining = *remaining;
   while (last_remaining) {
      co_await Wait(FACILITY_RESPONSE_TIMEOUT);

      if (*remaining == last_remaining) {
         reject->Apply<Timeout>("Timed out while requesting facilities list");
      }

      last_remaining = *remaining;
   }

   co_return;
}

template <DataId ID, class DATA_TYPE>
Promise<DATA_TYPE>
SimConnect::RequestFacilityData(std::string_view icao, std::string_view region) {
   auto const request_id = ++request_id_;
   return Promise{
     [this, request_id, icao = std::string{icao}, region = std::string{region}](
       Resolve<DATA_TYPE> const& resolve, Reject const& reject
     ) -> Promise<DATA_TYPE> {
        co_await Ensure();
        auto const handle = handle_.lock();
        if (!handle) {
           reject.Apply<Disconnected>();
           co_return;
        }

        pending_facility_.try_emplace(
          request_id,
          FacilityDataCollector<DATA_TYPE>{
            .result_  = DATA_TYPE{},
            .reject_  = reject.shared_from_this(),
            .resolve_ = resolve.shared_from_this()
          },
          reject.shared_from_this()
        );

        if (
          SimConnect_RequestFacilityData(
            *handle,
            static_cast<SIMCONNECT_DATA_DEFINITION_ID>(ID),
            static_cast<SIMCONNECT_DATA_REQUEST_ID>(request_id),
            icao.c_str(),
            region.c_str()
          )
          != S_OK
        ) {
           reject.Apply<UnknownError>("Failed to request facility data");
           co_return;
        }

        if (!TrackRequestSendId(handle, request_id)) {
           reject.Apply<UnknownError>("Failed to track facility data request");
           co_return;
        }
     }
   }.Finally([this, request_id]() {
      assert(std::this_thread::get_id() == MessageQueue::ThreadId());
      ClearTrackedSendId(request_id);
      pending_facility_.erase(request_id);
   });
}

template <class TYPE>
Promise<std::vector<SimConnect::FacilityType<TYPE>>>
SimConnect::RequestFacilitiesList(SIMCONNECT_FACILITY_LIST_TYPE type) {
   auto const request_id = ++request_id_;
   return Promise{
     [this, type, request_id](
       Resolve<std::vector<FacilityType<TYPE>>> const& resolve, Reject const& reject
     ) -> Promise<std::vector<FacilityType<TYPE>>> {
        co_await Ensure();
        auto const handle = handle_.lock();
        if (!handle) {
           reject.Apply<Disconnected>();
           co_return;
        }

        auto const remaining =
          std::make_shared<std::size_t>(std::numeric_limits<std::size_t>::max());

        WatchFacilitiesListTimeout(remaining, reject.shared_from_this()).Detach();

        pending_facilities_list_.try_emplace(
          request_id,
          FacilitiesListCollector<TYPE>{
            .result_    = {},
            .resolve_   = resolve.shared_from_this(),
            .reject_    = reject.shared_from_this(),
            .remaining_ = remaining
          },
          reject.shared_from_this()
        );
        if (SimConnect_RequestFacilitiesList(*handle, type, request_id) != S_OK) {
           reject.Apply<UnknownError>("Failed to request facilities list");
           co_return;
        }

        if (!TrackRequestSendId(handle, request_id)) {
           reject.Apply<UnknownError>("Failed to track facilities list request");
           co_return;
        }
     }
   }.Finally([this, request_id]() {
      assert(std::this_thread::get_id() == MessageQueue::ThreadId());
      ClearTrackedSendId(request_id);
      pending_facilities_list_.erase(request_id);
   });
}

template <DataId ID, class DATA_TYPE>
Promise<SimobjectData<DATA_TYPE>>
SimConnect::RequestDataOnSimObject(uint32_t objectId, std::shared_ptr<void*> handle) {
   auto const request_id = ++request_id_;

   return Promise{
     [this, handle, objectId, request_id](
       Resolve<SimobjectData<DATA_TYPE>> const& resolve, Reject const& reject
     ) mutable -> Promise<SimobjectData<DATA_TYPE>> {
        if (!handle) {
           handle = handle_.lock();
           if (!handle) {
              throw Disconnected();
           }
        }

        pending_simobject_.try_emplace(
          request_id,
          [resolve = resolve.shared_from_this(), reject = reject.shared_from_this()](
            SIMCONNECT_RECV_SIMOBJECT_DATA const&        data,
            std::chrono::steady_clock::time_point const& last_update
          ) {
             if (data.dwDefineID != static_cast<DWORD>(ID)) {
                reject->Apply<UnknownError>(
                  "Received data for unknown request ID or data type mismatch"
                );
                return;
             }

             if (
               auto const header_size =
                 sizeof(SIMCONNECT_RECV_SIMOBJECT_DATA) - sizeof(data.dwSize);
               Size<DATA_TYPE>() > (data.dwSize - header_size)
             ) {

                reject->Apply<UnknownError>(
                  "Received data size does not match expected size for requested data type ("
                  + std::to_string(data.dwSize - header_size) + " vs "
                  + std::to_string(Size<DATA_TYPE>()) + ")"
                );
                return;
             }

             SimobjectData<DATA_TYPE> simobject_data{
               .dw_version_       = data.dwVersion,
               .dw_id_            = data.dwID,
               .dw_request_id_    = data.dwRequestID,
               .dw_object_id_     = data.dwObjectID,
               .dw_define_id_     = data.dwDefineID,
               .dw_flags_         = data.dwFlags,
               .dw_entry_number_  = data.dwentrynumber,
               .dw_out_of_        = data.dwoutof,
               .dw_define_count_  = data.dwDefineCount,
               .last_update_time_ = last_update,
               .dw_data_          = StaticCast<DATA_TYPE>(data.dwData),
             };

             (*resolve)(simobject_data);
          },
          reject.shared_from_this()
        );

        if (
          SimConnect_RequestDataOnSimObject(
            *handle,
            static_cast<SIMCONNECT_DATA_REQUEST_ID>(request_id),
            static_cast<uint32_t>(ID),
            static_cast<DWORD>(objectId),
            SIMCONNECT_PERIOD_ONCE
          )
          != S_OK
        ) {
           reject.Apply<UnknownError>("Failed to request data on sim object");
           co_return;
        }

        if (!TrackRequestSendId(handle, request_id)) {
           reject.Apply<UnknownError>("Failed to track data-on-simobject request");
           co_return;
        }
     }
   }.Finally([this, request_id] constexpr {
      assert(std::this_thread::get_id() == MessageQueue::ThreadId());
      ClearTrackedSendId(request_id);
      pending_simobject_.erase(request_id);
   });
}

}  // namespace smc
