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

#include "Data/TrafficInfo.h"
#include "Data/TrafficStaticInfo.h"
#include "FacilityData/AirportFacility.h"
#include "promise/StatePromise.h"

#include <promise/promise.h>
#include <promise/MessageQueue.h>
#include <array>
#include <atomic>
#include <chrono>
#include <functional>
#include <map>
#include <variant>
#include <type_traits>
#include <utils/MessageQueueProxy.inl>
#include <windows/Event.h>
#include <windows/Window.h>

#include <Windows.h>
#include <SimConnect.h>
#include <handleapi.h>
#include <intsafe.h>
#include <minwindef.h>
#include <synchapi.h>
#include <windef.h>
#include <winnt.h>
#include <winuser.h>
#include <cstdint>
#include <memory>
#include <string>
#include <stdexcept>
#include <thread>

class Main;

namespace smc {

/** @brief Disconnected declaration. */
struct Disconnected : std::runtime_error {
   /** @brief Disconnected declaration. */
   Disconnected()
      : std::runtime_error("MSFS not connected!") {}
};

/** @brief Timeout declaration. */
struct Timeout : std::runtime_error {
   using std::runtime_error::runtime_error;
};

/** @brief UnknownError declaration. */
struct UnknownError : std::runtime_error {
   /** @brief UnknownError declaration. */
   UnknownError(std::string_view message)
      : std::runtime_error(
          "MSFS error " + (message.size() ? (": " + std::string{message}) : ""_str) + "!"
        ) {
      assert(false);
   }
};

/** @brief class declaration. */
enum class Message : UINT {
   /** @brief SIMCONNECT_SET_SERVER_PORT = WM_APP, operation. */
   SIMCONNECT_SET_SERVER_PORT = WM_APP,
};

template <Message MESSAGE>
struct Parameter;

/** @brief Forward declaration. */
template <>
struct Parameter<Message::SIMCONNECT_SET_SERVER_PORT> {
   /** @brief port declaration. */
   uint32_t port_;
};

/** @brief Type alias. */
using ServerPortParam = Parameter<Message::SIMCONNECT_SET_SERVER_PORT>;

/** @brief class declaration. */
enum class DataId : uint32_t {
   /** @brief Error code SET_PORT. */
   SET_PORT,
   /** @brief Error code EVENT_FRAME. */
   EVENT_FRAME,
   /** @brief Error code TRAFFIC. */
   TRAFFIC,
   /** @brief Error code TRAFFIC_INFO. */
   TRAFFIC_INFO,
   /** @brief Error code TRAFFIC_STATIC_INFO. */
   TRAFFIC_STATIC_INFO,
   /** @brief Error code HELI_TRAFFIC_INFO. */
   HELI_TRAFFIC_INFO,
   /** @brief Error code TAXIWAY_PATH. */
   TAXIWAY_PATH,
   /** @brief Error code USER_INFO. */
   USER_INFO,
   /** @brief Error code GROUND_INFO. */
   GROUND_INFO,

   /** @brief Error code SET_WAYPOINTS. */
   SET_WAYPOINTS,
   /** @brief Error code WAYPOINT_INDEX. */
   WAYPOINT_INDEX,
   /** @brief Error code SET_AI_HEADING. */
   SET_AI_HEADING,
   /** @brief Error code SET_AI_SPEED. */
   SET_AI_SPEED,

   /** @brief Error code GET_SIMRATE. */
   GET_SIMRATE,

   /** @brief Error code GET_AIRPORT_FACILITY. */
   GET_AIRPORT_FACILITY,

   /** @brief Error code SET_AIRSPEED_CONTROL. */
   SET_AIRSPEED_CONTROL,
   /** @brief Error code SET_ALTITUDE_CONTROL. */
   SET_ALTITUDE_CONTROL,
   /** @brief Error code SET_BANK_CONTROL. */
   SET_BANK_CONTROL,
   /** @brief Error code SET_BREAK. */
   SET_BREAK,
   /** @brief Error code SET_CONTROL_SURFACES. */
   SET_CONTROL_SURFACES,
   /** @brief Error code SET_FLAPS. */
   SET_FLAPS,
   /** @brief Error code SET_GEAR. */
   SET_GEAR,
   /** @brief Error code SET_GROUND_ALTITUDE_CONTROL. */
   SET_GROUND_ALTITUDE_CONTROL,
   /** @brief Error code SET_GROUND_ALTITUDE. */
   SET_GROUND_ALTITUDE,
   /** @brief Error code SET_HEADING_CONTROL. */
   SET_HEADING_CONTROL,
   /** @brief Error code SET_ON_GROUND. */
   SET_ON_GROUND,
   /** @brief Error code SET_PITCH_CONTROL. */
   SET_PITCH_CONTROL,
   /** @brief Error code SET_ROTATION_CONTROL. */
   SET_ROTATION_CONTROL,
   /** @brief Error code SET_SPEED_CONTROL. */
   SET_SPEED_CONTROL,
   /** @brief Error code SET_VSPEED_CONTROL. */
   SET_VSPEED_CONTROL,
   /** @brief Error code SET_THROTTLE. */
   SET_THROTTLE,

   /** @brief Error code SET_INIT_POSISION. */
   SET_INIT_POSISION,

   /** @brief Error code MAX_VALUE. */
   MAX_VALUE,
};

/** @brief class declaration. */
enum class EventId : uint32_t {
   /** @brief Error code AP_MASTER. */
   AP_MASTER,
   /** @brief Error code AP_ALT_HOLD. */
   AP_ALT_HOLD,
   /** @brief Error code AP_ATT_HOLD. */
   AP_ATT_HOLD,
   /** @brief Error code FREEZE_LATLON_SET. */
   FREEZE_LATLON_SET,
   /** @brief Error code FREEZE_ALTITUDE_SET. */
   FREEZE_ALTITUDE_SET,
   /** @brief Error code FREEZE_ATTITUDE_SET. */
   FREEZE_ATTITUDE_SET,
   /** @brief Error code FREEZE_SLEW. */
   FREEZE_SLEW,
   /** @brief Error code SET_SLEW. */
   SET_SLEW,
   /** @brief Error code AXIS_SLEW_BANK_SET. */
   AXIS_SLEW_BANK_SET,
   /** @brief Error code AXIS_ELEVATOR_SET. */
   AXIS_ELEVATOR_SET,
   /** @brief Error code AXIS_AILERONS_SET. */
   AXIS_AILERONS_SET,
   /** @brief Error code AXIS_RUDDER_SET. */
   AXIS_RUDDER_SET,
   /** @brief THROTTLE_SET declaration. */
   THROTTLE_SET
};

/** @brief class declaration. */
enum class ClientEventId : uint32_t {
   /** @brief FLAPS_SET = 0x10000, operation. */
   FLAPS_SET = 0x10000,
   /** @brief Error code PARKING_BRAKES_SET. */
   PARKING_BRAKES_SET,
   /** @brief Error code GET_PORT. */
   GET_PORT,
};

/** @brief Forward declaration. */
template <class DATA_TYPE>
struct SimobjectData {
   /** @brief dw_version declaration. */
   DWORD dw_version_{};  // interface version
   /** @brief dw_id declaration. */
   DWORD dw_id_{};  // see SIMCONNECT_RECV_ID

   /** @brief dw_request_id declaration. */
   DWORD dw_request_id_{};
   /** @brief dw_object_id declaration. */
   DWORD dw_object_id_{};
   /** @brief dw_define_id declaration. */
   DWORD dw_define_id_{};
   /** @brief dw_flags declaration. */
   DWORD dw_flags_{};  // SIMCONNECT_DATA_REQUEST_FLAG
   /** @brief dw_entry_number declaration. */
   DWORD dw_entry_number_{};  // if multiple objects returned, this is number <entrynumber> out of
                              // <outof>.
   /** @brief dw_out_of declaration. */
   DWORD dw_out_of_{};  // note: starts with 1, not 0.
   /** @brief dw_define_count declaration. */
   DWORD dw_define_count_{};  // data count (number of datums, *not* byte count)
                              //
                              //
   /** @brief last_update_time declaration. */
   std::chrono::steady_clock::time_point last_update_time_{};
   // not part of SimConnect data, but useful for tracking when the data was received
   /** @brief dw_data declaration. */
   DATA_TYPE dw_data_{};  // data begins here, dw_define_count_ data items
};

/** @brief Type alias. */
using Liveries = std::multimap<std::string, std::string>;

/** @brief AirportInfo declaration. */
struct AirportInfo {
   /** @brief Member declaration. */
   std::string indent_;
   /** @brief Member declaration. */
   std::string region_;
   /** @brief lat declaration. */
   double lat_;
   /** @brief lon declaration. */
   double lon_;
   /** @brief altitude declaration. */
   double altitude_;
};
/** @brief Type alias. */
using Airports = std::vector<AirportInfo>;

/** @brief Forward declaration. */
template <class T>
struct IsStdArray : std::false_type {};

/** @brief Member declaration. */
template <class T, std::size_t N>
struct IsStdArray<std::array<T, N>> : std::true_type {};

/** @brief Forward declaration. */
template <class T>
inline constexpr bool IS_STD_ARRAY = IsStdArray<std::remove_cvref_t<T>>::value;

/** @brief Detect whether a type is a std::vector. */
template <class T>
struct IsVector : std::false_type {};

/** @brief Detect whether a type is a std::vector. */
template <class T, class ALLOC>
struct IsVector<std::vector<T, ALLOC>> : std::true_type {};

/** @brief Whether T is a std::vector. */
template <class T>
inline constexpr bool IS_VECTOR = IsVector<std::remove_cvref_t<T>>::value;

/** @brief SimConnect client managing the simulator connection and message queue. */
class SimConnect : promise::MessageQueue {
public:
   /** @brief Type alias. */
   using ObjectId = SIMCONNECT_RECV_ASSIGNED_OBJECT_ID;

   /** @brief DEFAULT_SERVER_PORT declaration. */
   static constexpr uint32_t DEFAULT_SERVER_PORT = 48578;

   /** @brief SimConnect declaration. */
   SimConnect(Main& main);
   /** @brief Release resources. */
   ~SimConnect() noexcept;
   SimConnect(SimConnect const&)            = delete;
   SimConnect& operator=(SimConnect const&) = delete;
   SimConnect(SimConnect&&)                 = delete;
   SimConnect& operator=(SimConnect&&)      = delete;

   /** @brief Stop declaration. */
   void Stop();

   /** @brief template <class TYPE, size_t N> operation. */
   template <class TYPE, size_t N>
   [[nodiscard]] Promise<void> SetDataOnSimObject(
     DataId                     id,
     SIMCONNECT_OBJECT_ID       objectId,
     DWORD                      flags,
     std::array<TYPE, N> const& data
   );

   /** @brief Forward declaration. */
   template <class TYPE>
   [[nodiscard]] Promise<void> SetDataOnSimObject(
     DataId                   id,
     SIMCONNECT_OBJECT_ID     objectId,
     DWORD                    flags,
     std::vector<TYPE> const& data
   );

   /** @brief Forward declaration. */
   template <class TYPE>
      requires(!IS_STD_ARRAY<TYPE> && !IS_VECTOR<TYPE>)
   [[nodiscard]] Promise<void>
   SetDataOnSimObject(DataId id, SIMCONNECT_OBJECT_ID objectId, DWORD flags, TYPE&& data);

   /** @brief GetGroundInfo declaration. */
   [[nodiscard]] Promise<double> GetGroundInfo(double lat, double lon);
   /** @brief GetUserAircraftInfo declaration. */
   [[nodiscard]] Promise<TrafficInfo> GetUserAircraftInfo();
   /** @brief GetAircraftInfo declaration. */
   [[nodiscard]] Promise<TrafficInfo> GetAircraftInfo(ObjectId id);
   /** @brief GetAircraftStaticInfo declaration. */
   [[nodiscard]] Promise<TrafficStaticInfo> GetAircraftStaticInfo(ObjectId id);
   /** @brief GetAirportFacility declaration. */
   [[nodiscard]] Promise<facility::AirportData>
   GetAirportFacility(std::string_view icao, std::string_view region = {});

   /** @brief AICreateSimulatedObject declaration. */
   [[nodiscard]] Promise<SIMCONNECT_RECV_ASSIGNED_OBJECT_ID>
   AICreateSimulatedObject(std::string_view title, SIMCONNECT_DATA_INITPOSITION pos);

   /** @brief AICreateNonATCAircraft declaration. */
   [[nodiscard]] Promise<SIMCONNECT_RECV_ASSIGNED_OBJECT_ID> AICreateNonATCAircraft(
     std::string_view             title,
     std::string_view             livery,
     std::string_view             tail_number,
     SIMCONNECT_DATA_INITPOSITION pos
   );

   /** @brief EnumerateSimObjectsAndLiveries declaration. */
   [[nodiscard]] Promise<Liveries> EnumerateSimObjectsAndLiveries(
     SIMCONNECT_SIMOBJECT_TYPE objectType
   );

   /** @brief TransmitClientEvent declaration. */
   [[nodiscard]] Promise<void>
   TransmitClientEvent(SIMCONNECT_OBJECT_ID objectId, smc::EventId eventId, DWORD eventData);
   /** @brief AIReleaseControl declaration. */
   [[nodiscard]] Promise<void> AIReleaseControl(SIMCONNECT_OBJECT_ID objectId);
   /** @brief SetServerPort declaration. */
   [[nodiscard]] Promise<bool> SetServerPort(uint32_t port);

   /** @brief SetDataOnSimObjectImpl declaration. */
   Promise<void> SetDataOnSimObjectImpl(
     DataId                   id,
     SIMCONNECT_OBJECT_ID     objectId,
     DWORD                    flags,
     DWORD                    unitSize,
     size_t                   count,
     std::vector<std::byte>&& data
   );

   /** @brief Connected declaration. */
   Promise<void> Connected() const;
   /** @brief Done declaration. */
   Promise<void> Done() const;

private:
   /** @brief ShouldStop declaration. */
   bool ShouldStop(std::stop_token const& stoken) const noexcept;
   /** @brief ReconnectIfPipeBroken declaration. */
   bool ReconnectIfPipeBroken(HRESULT result);
   /** @brief PublishServerPort declaration. */
   Promise<bool> PublishServerPort();
   /** @brief Run declaration. */
   void Run(std::stop_token const& stoken);
   /** @brief Wait declaration. */
   Promise<void> Wait(std::chrono::milliseconds timeout) const;

   /** @brief Wait for connection and message-queue ownership. */
   Promise<void> WaitProxyReady() const;
   /** @brief Invoke a proxy operation after it is bound to the message queue. */
   template <class FUN>
   [[nodiscard]] Promise<promise::return_t<promise::return_t<FUN>>> InvokeProxy(FUN& func) const;
   /** @brief Forward declaration. */
   template <class FUN>
   [[nodiscard]] Promise<promise::return_t<promise::return_t<FUN>>> Proxy(FUN func) const;
   /** @brief Complete the connection promise and clear pending requests. */
   void ClearPendingRequests();
   /** @brief Register all SimConnect data definitions. */
   bool ConfigureDataDefinitions(std::shared_ptr<void*> const& handle);
   /** @brief Register all SimConnect event mappings. */
   bool ConfigureEvents(std::shared_ptr<void*> const& handle);
   /** @brief Subscribe to server port query events. */
   bool SubscribeServerPortRequests(std::shared_ptr<void*> const& handle);
   /** @brief Dispatch one available SimConnect message batch. */
   void ProcessPendingMessages(std::shared_ptr<void*> const& handle);
   /** @brief Read and dispatch messages until the queue is exhausted or fails. */
   void DrainPendingMessages(std::shared_ptr<void*> const& handle);
   /** @brief Report a failed SimConnect dispatch retrieval. */
   void ReportDispatchFailure(HRESULT result);
   /** @brief Run the SimConnect dispatch loop until stopped. */
   void RunDispatchLoop(std::stop_token const& stoken, std::shared_ptr<void*> const& handle);

   /** @brief Attempt one server-port publication exchange. */
   Promise<void> PublishServerPortAttempt(
     uint32_t                              port,
     std::shared_ptr<std::optional<DWORD>> set_port_send_id,
     Resolve<bool> const&                  resolve,
     Reject const&                         reject
   );
   /** @brief Watch a sim-object enumeration for timeout. */
   Promise<void> WatchEnumerationTimeout(
     std::shared_ptr<std::size_t>  remaining,
     std::shared_ptr<Reject const> reject
   );
   /** @brief Process one sim-object enumeration response. */
   static void ProcessEnumeratedLiveries(
     SIMCONNECT_RECV_ENUMERATE_SIMOBJECT_AND_LIVERY_LIST const& data,
     std::shared_ptr<Liveries>                                  result,
     std::shared_ptr<Resolve<Liveries> const>                   resolve,
     std::shared_ptr<Reject const>                              reject,
     std::shared_ptr<std::size_t>                               remaining
   );
   /** @brief Register a pending sim-object enumeration request. */
   bool RegisterEnumeratedRequest(
     SIMCONNECT_DATA_REQUEST_ID               request_id,
     std::shared_ptr<Liveries>                result,
     std::shared_ptr<Resolve<Liveries> const> resolve,
     std::shared_ptr<Reject const>            reject,
     std::shared_ptr<std::size_t>             remaining
   );

   /** @brief Forward declaration. */
   template <DataId ID>
   [[nodiscard]] bool AddToDataDefinition(
     std::string_view                datumName,
     SIMCONNECT_DATATYPE             datumType,
     std::optional<std::string_view> unitsName = std::nullopt,
     DWORD                           groupId   = 0
   );
   /** @brief Forward declaration. */
   template <DataId ID>
   [[nodiscard]] bool AddToDataDefinition(
     std::shared_ptr<void*> const&   handle,
     std::string_view                datumName,
     SIMCONNECT_DATATYPE             datumType,
     std::optional<std::string_view> unitsName = std::nullopt,
     std::optional<DWORD>            groupId   = std::nullopt
   );
   /** @brief template <DataId ID, class T> operation. */
   template <DataId ID, class T>
   [[nodiscard]] bool AddToDataDefinition(std::shared_ptr<void*> const& handle);
   /** @brief template <DataId ID, class T> operation. */
   template <DataId ID, class T>
   [[nodiscard]] bool AddToDataDefinition();

   /** @brief Forward declaration. */
   template <DataId ID>
   [[nodiscard]] bool AddToFacilityDefinition(std::string_view datumName);
   /** @brief Forward declaration. */
   template <DataId ID>
   [[nodiscard]] bool
   AddToFacilityDefinition(std::shared_ptr<void*> const& handle, std::string_view datumName);
   /** @brief Add facility member field definitions. */
   template <DataId ID, class T>
   [[nodiscard]] bool AddFacilityMembers(std::shared_ptr<void*> const& handle);
   /** @brief Add one facility section definition. */
   template <DataId ID, class T, class SECTION>
   [[nodiscard]] bool
   AddFacilitySection(std::shared_ptr<void*> const& handle, SECTION const& section);
   /** @brief Add facility section definitions. */
   template <DataId ID, class T>
   [[nodiscard]] bool AddFacilitySections(std::shared_ptr<void*> const& handle);
   /** @brief template <DataId ID, class T> operation. */
   template <DataId ID, class T>
   [[nodiscard]] bool AddToFacilityDefinition(std::shared_ptr<void*> const& handle);
   /** @brief template <DataId ID, class T> operation. */
   template <DataId ID, class T>
   [[nodiscard]] bool AddToFacilityDefinition();

   /** @brief Process one sim-object data response. */
   template <DataId ID, class DATA_TYPE>
   void ProcessSimObjectTypeData(
     SIMCONNECT_RECV_SIMOBJECT_DATA_BYTYPE const& data,
     std::vector<DATA_TYPE>&                      result,
     Reject const&                                reject
   );
   /** @brief Wait for a quiet period and resolve collected sim-object data. */
   template <class DATA_TYPE>
   Promise<void> WaitAndResolveSimObjectType(
     std::shared_ptr<std::vector<DATA_TYPE>>                result,
     std::shared_ptr<Resolve<std::vector<DATA_TYPE>> const> resolve,
     std::shared_ptr<Reject const>                          reject
   ) const;
   /** @brief template <DataId ID, class DATA_TYPE> operation. */
   template <DataId ID, class DATA_TYPE>
   [[nodiscard]] Promise<std::vector<DATA_TYPE>> RequestDataOnSimObjectType(
     SIMCONNECT_SIMOBJECT_TYPE objectType,
     uint32_t                  radius = 0,
     std::shared_ptr<void*>    handle = nullptr
   );

   /** @brief Accumulates streamed facility data until its end marker. */
   template <class DATA_TYPE>
   struct FacilityDataCollector;
   /** @brief Accumulates one facilities list response. */
   template <class TYPE>
   struct FacilitiesListCollector;
   /** @brief Watch a facilities list request for timeout. */
   Promise<void> WatchFacilitiesListTimeout(
     std::shared_ptr<std::size_t>  remaining,
     std::shared_ptr<Reject const> reject
   ) const;

   /** @brief template <DataId ID, class DATA_TYPE> operation. */
   template <DataId ID, class DATA_TYPE>
   [[nodiscard]] Promise<DATA_TYPE>
   RequestFacilityData(std::string_view icao, std::string_view region = {});

   /** @brief Forward declaration. */
   template <class TYPE>
   using FacilityType = std::remove_cvref_t<decltype(std::declval<TYPE>().rgData[0])>;
   /** @brief Forward declaration. */
   template <class TYPE>
   [[nodiscard]] Promise<std::vector<FacilityType<TYPE>>> RequestFacilitiesList(
     SIMCONNECT_FACILITY_LIST_TYPE type
   );

   /** @brief template <DataId ID, class DATA_TYPE> operation. */
   template <DataId ID, class DATA_TYPE>
   [[nodiscard]] Promise<SimobjectData<DATA_TYPE>>
   RequestDataOnSimObject(uint32_t objectId, std::shared_ptr<void*> handle);

   /** @brief AICreateSimulatedObject declaration. */
   [[nodiscard]] Promise<SIMCONNECT_RECV_ASSIGNED_OBJECT_ID> AICreateSimulatedObject(
     std::string_view             title,
     SIMCONNECT_DATA_INITPOSITION pos,
     std::shared_ptr<void*>       handle
   );

   /** @brief AICreateNonATCAircraft declaration. */
   [[nodiscard]] Promise<SIMCONNECT_RECV_ASSIGNED_OBJECT_ID> AICreateNonATCAircraft(
     std::string_view             title,
     std::string_view             livery,
     std::string_view             tail_number,
     SIMCONNECT_DATA_INITPOSITION pos,
     std::shared_ptr<void*>       handle
   );

   /** @brief Forward declaration. */
   template <class T>
   static T StaticCast(DWORD const& data);

   /** @brief Forward declaration. */
   template <class T>
   static std::size_t Size();

   /** @brief TrackRequestSendId declaration. */
   [[nodiscard]] bool
   TrackRequestSendId(std::shared_ptr<void*> const& handle, SIMCONNECT_DATA_REQUEST_ID requestId);
   /** @brief TrackPendingSendId declaration. */
   [[nodiscard]] std::optional<DWORD>
   TrackPendingSendId(std::shared_ptr<void*> const& handle, std::shared_ptr<Reject const> reject);
   /** @brief ClearTrackedSendId declaration. */
   void ClearTrackedSendId(SIMCONNECT_DATA_REQUEST_ID requestId);
   /** @brief Member declaration. */
   [[nodiscard]] std::optional<SIMCONNECT_DATA_REQUEST_ID> FindRequestIdForSendId(
     DWORD sendId
   ) const;
   /** @brief Member declaration. */
   [[nodiscard]] std::shared_ptr<Reject const> FindRejectForSendId(DWORD sendId) const;

   /** @brief Dispatch declaration. */
   void Dispatch(SIMCONNECT_RECV const& data);

   /** @brief Dispatch a client event notification. */
   void HandleEventMessage(SIMCONNECT_RECV const& data);
   /** @brief Handle a connection opened notification. */
   void HandleOpenMessage(SIMCONNECT_RECV const& data);
   /** @brief Handle a SimConnect exception. */
   void HandleExceptionMessage(SIMCONNECT_RECV const& data);
   /** @brief Handle an assigned object id notification. */
   void HandleAssignedMessage(SIMCONNECT_RECV const& data);
   /** @brief Handle an enumerated sim-object list. */
   void HandleEnumeratedMessage(SIMCONNECT_RECV const& data);
   /** @brief Handle one facilities list variant. */
   template <class LIST>
   void HandleFacilityListMessage(SIMCONNECT_RECV const& data, std::string_view label);
   /** @brief Handle an airport list notification. */
   void HandleAirportListMessage(SIMCONNECT_RECV const& data);
   /** @brief Handle a VOR list notification. */
   void HandleVorListMessage(SIMCONNECT_RECV const& data);
   /** @brief Handle an NDB list notification. */
   void HandleNdbListMessage(SIMCONNECT_RECV const& data);
   /** @brief Handle a waypoint list notification. */
   void HandleWaypointListMessage(SIMCONNECT_RECV const& data);
   /** @brief Handle sim-object data. */
   void HandleSimObjectDataMessage(SIMCONNECT_RECV const& data);
   /** @brief Handle facility data chunks. */
   void HandleFacilityDataMessage(SIMCONNECT_RECV const& data);
   /** @brief Handle facility data completion. */
   void HandleFacilityDataEndMessage(SIMCONNECT_RECV const& data);
   /** @brief Handle sim-object data filtered by type. */
   void HandleSimObjectDataTypeMessage(SIMCONNECT_RECV const& data);
   /** @brief Handle simulator shutdown notification. */
   void HandleQuitMessage(SIMCONNECT_RECV const& data);
   /** @brief Forward one pending response or log an unknown request id. */
   template <class PENDING, class PAYLOAD>
   static void ForwardPending(
     PENDING&         pending,
     DWORD            request_id,
     PAYLOAD const&   payload,
     std::string_view label
   );

   /** @brief request_id declaration. */
   SIMCONNECT_DATA_REQUEST_ID request_id_{0};

   /** @brief connection_promise declaration. */
   StatePromise connection_promise_{};

   /** @brief Type alias. */
   using WaitingSimObject = std::map<
     SIMCONNECT_DATA_REQUEST_ID,
     std::pair<
       std::function<
         void(SIMCONNECT_RECV_SIMOBJECT_DATA const&, std::chrono::steady_clock::time_point const&)>,
       std::shared_ptr<Reject const>>>;
   /** @brief pending_simobject declaration. */
   WaitingSimObject pending_simobject_{};

   /** @brief Facility payload variant delivered to a pending request. */
   using FacilityData = std::variant<
     std::reference_wrapper<SIMCONNECT_RECV_FACILITY_DATA const>,
     std::reference_wrapper<SIMCONNECT_RECV_FACILITY_DATA_END const>>;
   /** @brief Pending facility request callbacks. */
   using WaitingFacility = std::map<
     SIMCONNECT_DATA_REQUEST_ID,
     std::pair<std::function<void(FacilityData const&)>, std::shared_ptr<Reject const>>>;
   /** @brief pending_facility declaration. */
   WaitingFacility pending_facility_{};

   /** @brief Type alias. */
   using WaitingSimObjectType = std::map<
     SIMCONNECT_DATA_REQUEST_ID,
     std::pair<
       std::function<void(SIMCONNECT_RECV_SIMOBJECT_DATA_BYTYPE const&)>,
       std::shared_ptr<Reject const>>>;
   /** @brief pending_simobject_type declaration. */
   WaitingSimObjectType pending_simobject_type_{};

   /** @brief Type alias. */
   using WaitingEnumeratedSimObjects = std::map<
     SIMCONNECT_DATA_REQUEST_ID,
     std::pair<
       std::function<void(SIMCONNECT_RECV_ENUMERATE_SIMOBJECT_AND_LIVERY_LIST const&)>,
       std::shared_ptr<Reject const>>>;
   /** @brief pending_enumerated_simobjects declaration. */
   WaitingEnumeratedSimObjects pending_enumerated_simobjects_{};
   /** @brief Type alias. */
   using WaitingFacilitiesList = std::map<
     SIMCONNECT_DATA_REQUEST_ID,
     std::pair<
       std::function<void(SIMCONNECT_RECV_FACILITIES_LIST const&)>,
       std::shared_ptr<Reject const>>>;
   /** @brief pending_facilities_list declaration. */
   WaitingFacilitiesList pending_facilities_list_{};

   /** @brief Type alias. */
   using WaitingAssignedObject = std::map<
     SIMCONNECT_DATA_REQUEST_ID,
     std::pair<
       std::function<void(SIMCONNECT_RECV_ASSIGNED_OBJECT_ID const&)>,
       std::shared_ptr<Reject const>>>;
   /** @brief pending_assigned declaration. */
   WaitingAssignedObject pending_assigned_{};

   /** @brief PENDING_MEMBERS declaration. */
   static constexpr auto PENDING_MEMBERS = std::make_tuple(
     &SimConnect::pending_simobject_,
     &SimConnect::pending_facility_,
     &SimConnect::pending_simobject_type_,
     &SimConnect::pending_enumerated_simobjects_,
     &SimConnect::pending_facilities_list_,
     &SimConnect::pending_assigned_
   );

   /** @brief Member declaration. */
   std::map<DWORD, SIMCONNECT_DATA_REQUEST_ID> send_id_to_request_id_{};
   /** @brief Member declaration. */
   std::map<SIMCONNECT_DATA_REQUEST_ID, DWORD> request_id_to_send_id_{};
   /** @brief Member declaration. */
   std::map<DWORD, std::shared_ptr<Reject const>> send_id_to_reject_{};

   /** @brief Type alias. */
   using time_point = std::chrono::steady_clock::time_point;

   /** @brief Member declaration. */
   mutable std::shared_mutex mutex_{};

   /** @brief main declaration. */
   Main& main_;
   /** @brief win32 declaration. */
   win32::Event event_{win32::CreateEvent()};
   /** @brief Member declaration. */
   std::atomic<uint32_t> server_port_{DEFAULT_SERVER_PORT};
   /** @brief Member declaration. */
   std::atomic<bool> reconnect_requested_{false};

   /** @brief Member declaration. */
   std::weak_ptr<HANDLE> handle_{};

   /** @brief Member declaration. */
   std::jthread thread_{};
};

}  // namespace smc

/** @brief Type alias. */
using SimConnect = smc::SimConnect;
