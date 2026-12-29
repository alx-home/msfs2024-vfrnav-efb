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

#include "SimConnect.h"

#include <cstring>
#include <span>
#include <utils/MessageQueue.h>
#include <Windows.h>
#include <SimConnect.h>
#include <synchapi.h>
#include <winbase.h>
#include <winuser.h>
#include <type_traits>

using namespace std::chrono_literals;

namespace smc {

template <class TYPE, size_t N>
Promise<void>
SimConnect::SetDataOnSimObject(
  DataId                     id,
  SIMCONNECT_OBJECT_ID       objectId,
  DWORD                      flags,
  std::array<TYPE, N> const& data
) {
   std::vector<std::byte> raw_data(sizeof(TYPE) * N);
   auto const             source = std::span{data};
   std::memcpy(raw_data.data(), source.data(), raw_data.size());
   return SetDataOnSimObjectImpl(id, objectId, flags, sizeof(TYPE), N, std::move(raw_data));
}

template <class TYPE>
Promise<void>
SimConnect::SetDataOnSimObject(
  DataId                   id,
  SIMCONNECT_OBJECT_ID     objectId,
  DWORD                    flags,
  std::vector<TYPE> const& data
) {
   std::vector<std::byte> raw_data(sizeof(TYPE) * data.size());
   auto const             source = std::span{data};
   std::memcpy(raw_data.data(), source.data(), raw_data.size());
   return SetDataOnSimObjectImpl(
     id, objectId, flags, sizeof(TYPE), data.size(), std::move(raw_data)
   );
}

template <class TYPE>
   requires(!IS_STD_ARRAY<TYPE> && !IS_VECTOR<TYPE>)
Promise<void>
SimConnect::SetDataOnSimObject(DataId id, SIMCONNECT_OBJECT_ID objectId, DWORD flags, TYPE&& data) {
   if constexpr (std::is_floating_point_v<TYPE>) {
      assert(
        !std::isnan(data) && !std::isinf(data)
        && "Data contains NaN or infinity, which is not allowed"
      );
   }
   return SetDataOnSimObject(
     id, objectId, flags, std::array<std::remove_cvref_t<TYPE>, 1>{std::forward<TYPE>(data)}
   );
}

}  // namespace smc
