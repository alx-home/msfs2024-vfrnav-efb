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

#include "SimConnect.inl"

#include "Data/GroundInfo.h"
#include "Data/ServerPort.h"
#include "Data/TrafficInfo.h"

#include <chrono>
#include <cstdint>
#include <functional>
#include <iostream>
#include <memory>
#include <SimConnect.h>
#include <string_view>
#include <synchapi.h>
#include <thread>
#include <utils/MessageQueue.h>
#include <utils/Scoped.h>
#include <winbase.h>
#include <Windows.h>
#include <winspool.h>
#include <winuser.h>

namespace smc {

namespace {

constexpr auto RETRY_DELAY = 5s;

}  // namespace

Promise<SIMCONNECT_RECV_ASSIGNED_OBJECT_ID>
SimConnect::AICreateSimulatedObject(std::string_view title, SIMCONNECT_DATA_INITPOSITION pos) {
   return Proxy(
     [this, title = std::string{title}, pos] -> Promise<SIMCONNECT_RECV_ASSIGNED_OBJECT_ID> {
        auto handle = handle_.lock();

        if (!handle) {
           throw Disconnected();
        }

        return AICreateSimulatedObject(title, pos, handle);
     }
   );
}

[[nodiscard]] Promise<void>
SimConnect::TransmitClientEvent(
  SIMCONNECT_OBJECT_ID objectId,
  smc::EventId         eventId,
  DWORD                eventData
) {
   return Proxy(
     [this,
      object_id  = std::move(objectId),
      event_id   = std::move(eventId),
      event_data = std::move(eventData)]() mutable -> Promise<void> {
        co_await Connected();

        assert(std::this_thread::get_id() == MessageQueue::ThreadId());

        auto handle = handle_.lock();

        if (!handle) {
           throw Disconnected();
        }

        if (
          SimConnect_TransmitClientEvent(
            *handle,
            object_id,
            static_cast<SIMCONNECT_CLIENT_EVENT_ID>(event_id),
            event_data,
            SIMCONNECT_GROUP_PRIORITY_HIGHEST,
            SIMCONNECT_EVENT_FLAG_GROUPID_IS_PRIORITY
          )
          != S_OK
        ) {
           throw UnknownError("Failed to transmit client event");
        }
     }
   );
}

[[nodiscard]] Promise<void>
SimConnect::AIReleaseControl(SIMCONNECT_OBJECT_ID objectId) {
   return Proxy([this, object_id = std::move(objectId)]() mutable -> Promise<void> {
      co_await Connected();

      assert(std::this_thread::get_id() == MessageQueue::ThreadId());

      auto handle = handle_.lock();

      if (!handle) {
         throw Disconnected();
      }

      auto const request_id = ++request_id_;
      if (SimConnect_AIReleaseControl(*handle, object_id, request_id) != S_OK) {
         throw UnknownError("Failed to release AI control");
      }
   });
}

Promise<bool>
SimConnect::SetServerPort(uint32_t port) {
   server_port_ = port;
   return PublishServerPort();
}

Promise<bool>
SimConnect::PublishServerPort() {
   auto const set_port_send_id{std::make_shared<std::optional<DWORD>>(std::nullopt)};
   return Proxy([this, set_port_send_id] {
      auto const port = server_port_.load();

      return Promise{
        [this, port, set_port_send_id](
          Resolve<bool> const& resolve, Reject const& reject
        ) mutable -> Promise<bool> {
           while (true) {
              co_await Connected();

              try {
                 assert(std::this_thread::get_id() == MessageQueue::ThreadId());

                 if (server_port_ != port) {
                    resolve(false);
                    co_return;
                 }

                 auto handle = handle_.lock();

                 if (!handle) {
                    std::cout << "SimConnect: Not connected to simulator, server port will "
                                 "be set on "
                                 "next connection"
                              << std::endl;
                    resolve(true);
                    co_return;
                 }

                 auto server_port{static_cast<double>(port)};

                 std::cout << "SimConnect: Setting server port to " << port << std::endl;
                 auto const result = SimConnect_SetDataOnSimObject(
                   *handle,
                   static_cast<uint32_t>(DataId::SET_PORT),
                   SIMCONNECT_OBJECT_ID_USER,
                   0,
                   0,
                   sizeof(server_port),
                   &server_port
                 );

                 if (result != S_OK) {
                    if (ReconnectIfPipeBroken(result)) {
                       throw Disconnected();
                    }

                    throw UnknownError(
                      "SimConnect: Failed to set server port to " + std::to_string(port)
                      + " (result " + std::to_string(static_cast<uint32_t>(result)) + ")"
                    );
                 } else {
                    assert(std::this_thread::get_id() == MessageQueue::ThreadId());
                    if (*set_port_send_id) {
                       this->send_id_to_reject_.erase(**set_port_send_id);
                    }

                    *set_port_send_id = TrackPendingSendId(handle, reject.shared_from_this());
                    if (!*set_port_send_id) {
                       throw UnknownError("Failed to track server port send request");
                    }

                    auto const& data =
                      co_await RequestDataOnSimObject<DataId::SET_PORT, ServerPort>(
                        SIMCONNECT_OBJECT_ID_USER, handle
                      );
                    assert(std::this_thread::get_id() == MessageQueue::ThreadId());

                    auto const sim_port = data.dw_data_.value_;

                    if (server_port_ != port) {
                       resolve(false);
                       co_return;
                    }

                    if (sim_port == port) {
                       std::cout << "SimConnect: Server port " << sim_port
                                 << " set successfully in simulator" << std::endl;
                       resolve(true);
                       co_return;
                    } else {
                       reject.Apply<UnknownError>(
                         "Failed to set server port in simulator, got " + std::to_string(sim_port)
                         + " expected " + std::to_string(port)
                       );
                       co_return;
                    }
                 }

                 assert(false);
                 co_return;
              } catch (Disconnected const&) {
                 throw;
              } catch (std::exception const& e) {
                 std::cerr << "SimConnect: Failed to set server port: " << e.what() << std::endl;
              }

              // Retry setting the port after some delay, in case the failure is due to a
              // temporary issue with the connection to the simulator
              co_await Wait(RETRY_DELAY);
              assert(std::this_thread::get_id() == MessageQueue::ThreadId());
           }

           throw Disconnected();
        }
      }.Finally([this, set_port_send_id] {
         assert(std::this_thread::get_id() == MessageQueue::ThreadId());
         assert(set_port_send_id);
         if (*set_port_send_id) {
            this->send_id_to_reject_.erase(**set_port_send_id);
         }
      });
   });
}

Promise<double>
SimConnect::GetGroundInfo(double lat, double lon) {
   using enum DataId;

   return Proxy([this, lat, lon]() -> Promise<double> {
      assert(std::this_thread::get_id() == MessageQueue::ThreadId());

      auto handle = handle_.lock();
      if (!handle) {
         throw Disconnected();
      }

      // Create a temporary AI object on the ground at the specified location, then request
      // its ground altitude. This is a workaround to get the ground altitude at a specific
      // location,
      auto const ai_object = co_await AICreateSimulatedObject(
        "TerrainProbe",
        {
          .Latitude  = lat,
          .Longitude = lon,
          .Altitude  = 1,
          // The next fields doesn't matter, as the object will be teleported to
          // ground immediately after creation
          .Pitch = 0,

          .Bank    = 0,
          .Heading = 0,
          // Force the object to be on the ground so that we can get the
          // ground altitude immediately
          .OnGround = 1,
          .Airspeed = INITPOSITION_AIRSPEED_KEEP,
        },
        handle
      );
      assert(std::this_thread::get_id() == MessageQueue::ThreadId());

      ScopeExit _{[this, &handle, &ai_object]() {
         (void)this;
         assert(std::this_thread::get_id() == MessageQueue::ThreadId());
         // Remove the probe object
         SimConnect_AIRemoveObject(*handle, ai_object.dwObjectID, ai_object.dwRequestID);
      }};

      // Request ground altitude once the probe exists
      auto const ground_object =
        co_await RequestDataOnSimObject<GROUND_INFO, GroundInfo>(ai_object.dwObjectID, handle);
      assert(std::this_thread::get_id() == MessageQueue::ThreadId());

      auto const& ground_info = ground_object.dw_data_;
      co_return ground_info.altitude_;
   });
}

Promise<TrafficInfo>
SimConnect::GetUserAircraftInfo() {
   using enum DataId;

   return Proxy([this]() -> Promise<TrafficInfo> {
      assert(std::this_thread::get_id() == MessageQueue::ThreadId());

      auto handle = handle_.lock();
      if (!handle) {
         throw Disconnected();
      }

      co_return std::move((co_await RequestDataOnSimObject<TRAFFIC_INFO, TrafficInfo>(
                             SIMCONNECT_OBJECT_ID_USER, handle
                           ))
                            .dw_data_);
   });
}

Promise<TrafficInfo>
SimConnect::GetAircraftInfo(ObjectId id) {
   using enum DataId;

   return Proxy([this, id = std::move(id)]() -> Promise<TrafficInfo> {
      assert(std::this_thread::get_id() == MessageQueue::ThreadId());

      auto handle = handle_.lock();
      if (!handle) {
         throw Disconnected();
      }

      co_return std::move(
        (co_await RequestDataOnSimObject<TRAFFIC_INFO, TrafficInfo>(id.dwObjectID, handle)).dw_data_
      );
   });
}

Promise<TrafficStaticInfo>
SimConnect::GetAircraftStaticInfo(ObjectId id) {
   using enum DataId;

   return Proxy([this, id = std::move(id)]() -> Promise<TrafficStaticInfo> {
      assert(std::this_thread::get_id() == MessageQueue::ThreadId());

      auto handle = handle_.lock();
      if (!handle) {
         throw Disconnected();
      }

      co_return std::move((co_await RequestDataOnSimObject<TRAFFIC_STATIC_INFO, TrafficStaticInfo>(
                             id.dwObjectID, handle
                           ))
                            .dw_data_);
   });
}

Promise<facility::AirportData>
SimConnect::GetAirportFacility(std::string_view icao, std::string_view region) {
   using enum DataId;

   return Proxy([this, icao = std::string{icao}, region = std::string{region}] {
      assert(std::this_thread::get_id() == MessageQueue::ThreadId());

      auto handle = handle_.lock();
      if (!handle) {
         throw Disconnected();
      }

      return RequestFacilityData<GET_AIRPORT_FACILITY, facility::AirportData>(
        std::move(icao), std::move(region)
      );
   });
}

Promise<SIMCONNECT_RECV_ASSIGNED_OBJECT_ID>
SimConnect::AICreateNonATCAircraft(
  std::string_view             title,
  std::string_view             livery,
  std::string_view             tail_number,
  SIMCONNECT_DATA_INITPOSITION pos
) {
   return Proxy(
     [this,
      title       = std::string{title},
      livery      = std::string{livery},
      tail_number = std::string{tail_number},
      pos] -> Promise<SIMCONNECT_RECV_ASSIGNED_OBJECT_ID> {
        assert(std::this_thread::get_id() == MessageQueue::ThreadId());

        auto handle = handle_.lock();
        if (!handle) {
           throw Disconnected();
        }

        return AICreateNonATCAircraft(title, livery, tail_number, pos, handle);
     }
   );
}

Promise<Liveries>
SimConnect::EnumerateSimObjectsAndLiveries(SIMCONNECT_SIMOBJECT_TYPE objectType) {
   auto const request_id = ++request_id_;

   return Proxy([this, objectType, request_id] {
      return Promise{
        [this,
         objectType,
         request_id](Resolve<Liveries> const& resolve, Reject const& reject) -> Promise<Liveries> {
           assert(std::this_thread::get_id() == MessageQueue::ThreadId());

           auto const handle = handle_.lock();
           if (!handle) {
              throw Disconnected();
           }

           auto const remaining =
             std::make_shared<std::size_t>(std::numeric_limits<std::size_t>::max());

           Promise handler{
             [this, reject = reject.shared_from_this(), remaining]() -> Promise<void> {
                assert(std::this_thread::get_id() == MessageQueue::ThreadId());

                std::size_t last_remaining = *remaining;
                while (last_remaining && *reject) {
                   co_await Wait(RETRY_DELAY);
                   assert(std::this_thread::get_id() == MessageQueue::ThreadId());

                   if (*remaining == last_remaining) {
                      reject->Apply<Timeout>("Timed out while requesting data on sim object");
                      break;
                   }

                   last_remaining = *remaining;
                }
                co_return;
             }
           };

           try {
              auto result = std::make_shared<Liveries>();
              pending_enumerated_simobjects_.try_emplace(
                request_id,
                [result,
                 resolve = resolve.shared_from_this(),
                 reject  = reject.shared_from_this(),
                 handler = std::move(handler),
                 remaining](
                  SIMCONNECT_RECV_ENUMERATE_SIMOBJECT_AND_LIVERY_LIST const& data
                ) mutable {
                   try {
                      if (*remaining == std::numeric_limits<std::size_t>::max()) {
                         *remaining = data.dwOutOf;
                      }
                      if (*remaining == 0) {
                         reject->Apply<UnknownError>(
                           "Received sim object enumeration with zero total count"
                         );
                         return;
                      }

                      --*remaining;

                      for (std::size_t i = 0; i < data.dwArraySize; ++i) {
                         auto const& livery = data.rgData[i];
                         result->emplace(livery.AircraftTitle, livery.LiveryName);
                      }

                      if (data.dwEntryNumber == (data.dwOutOf - 1)) {
                         assert(*remaining == 0);
                         (*resolve)(std::move(*result));
                      }
                   } catch (std::exception const& error) {
                      reject->Apply<UnknownError>(
                        std::string("Failed to process sim object enumeration: ") + error.what()
                      );
                   } catch (...) {
                      reject->Apply<UnknownError>(
                        "Failed to process sim object enumeration: unknown failure"
                      );
                   }
                },
                reject.shared_from_this()
              );
           } catch (std::exception const& error) {
              reject.Apply<UnknownError>(
                std::string("Failed to register sim object enumeration: ") + error.what()
              );

              co_return;
           } catch (...) {
              reject.Apply<UnknownError>(
                "Failed to register sim object enumeration: unknown failure"
              );

              co_return;
           }

           if (SimConnect_EnumerateSimObjectsAndLiveries(*handle, request_id, objectType) != S_OK) {
              throw UnknownError("Failed to enumerate sim objects and liveries");
           }

           if (!TrackRequestSendId(handle, request_id)) {
              throw UnknownError("Failed to track sim object enumeration request");
           }

           co_return;
        }
      }.Finally([this, request_id] {
         assert(std::this_thread::get_id() == MessageQueue::ThreadId());
         ClearTrackedSendId(request_id);
         pending_enumerated_simobjects_.erase(request_id);
      });
   });
}

Promise<void>
SimConnect::SetDataOnSimObjectImpl(
  DataId                   id,
  SIMCONNECT_OBJECT_ID     objectId,
  DWORD                    flags,
  DWORD                    unitSize,
  size_t                   count,
  std::vector<std::byte>&& data
) {
   assert(data.size() == (unitSize * count));
   return Proxy([this, id, objectId, flags, unitSize, count, data = std::move(data)] mutable {
      assert(std::this_thread::get_id() == MessageQueue::ThreadId());

      auto handle = handle_.lock();
      if (!handle) {
         throw Disconnected();
      }

      std::array<SIMCONNECT_DATA_WAYPOINT, 1> empty_wp{};
      void*                                   pdata = data.data();

      if (count == 0) {
         pdata = empty_wp.data();
      }

      auto const result = SimConnect_SetDataOnSimObject(
        *handle,
        static_cast<uint32_t>(id),
        objectId,
        flags,
        static_cast<DWORD>(count),
        static_cast<DWORD>(unitSize),
        pdata
      );
      assert(std::this_thread::get_id() == MessageQueue::ThreadId());

      if (result == S_OK) {
         return Promise<void>::Resolve();
      }
      return Promise<void>::Reject<UnknownError>("Failed to set data on sim object");
   });
}

}  // namespace smc
