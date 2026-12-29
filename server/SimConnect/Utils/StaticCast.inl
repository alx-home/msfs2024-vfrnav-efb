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

#include "../SimConnect.h"

#include <Windows.h>
#include <cstring>
#include <span>
#include <tuple>

template <typename>
inline constexpr bool ALWAYS_FALSE = false;

namespace smc {
namespace {
constexpr std::size_t STRING256_BYTES              = 256;
constexpr std::size_t STRING32_BYTES               = 32;
constexpr std::size_t STRING8_BYTES                = 8;
constexpr std::size_t MAX_SIMCONNECT_PAYLOAD_BYTES = std::size_t{1} << 20;
}  // namespace

template <class T>
T
SimConnect::StaticCast(DWORD const& data) {
   T                 result{};
   auto const* const raw =
     reinterpret_cast<std::byte const*>(  // NOLINT(cppcoreguidelines-pro-type-reinterpret-cast)
       &data
     );
   auto remaining = std::span{raw, MAX_SIMCONNECT_PAYLOAD_BYTES};

   std::apply(
     [&](auto const&... member) constexpr {
        (
          [&]<class M>(M const& member) constexpr {
             auto&      target      = result.*member.member_;
             auto const read_string = [&]<std::size_t SIZE>(auto& out) constexpr {
                auto const* const text =
                  reinterpret_cast<  // NOLINT(cppcoreguidelines-pro-type-reinterpret-cast)
                    char const*>(remaining.data());
                out       = std::string_view{text};
                remaining = remaining.subspan(SIZE);
             };
             if constexpr (M::type_type::VALUE_S == SIMCONNECT_DATATYPE_STRING256) {
                read_string.template operator()<STRING256_BYTES>(target);
             } else if constexpr (M::type_type::VALUE_S == SIMCONNECT_DATATYPE_STRING32) {
                read_string.template operator()<STRING32_BYTES>(target);
             } else if constexpr (M::type_type::VALUE_S == SIMCONNECT_DATATYPE_STRING8) {
                read_string.template operator()<STRING8_BYTES>(target);
             } else if constexpr (std::is_arithmetic_v<std::remove_cvref_t<decltype(target)>>) {
                std::memcpy(&target, remaining.data(), sizeof(target));
                remaining = remaining.subspan(sizeof(target));
             } else {
                static_assert(ALWAYS_FALSE<M>, "Unsupported type");
             }
          }(member),
          ...);
     },
     T::MEMBERS
   );

   return result;
}

template <class T>
std::size_t
SimConnect::Size() {
   return [] constexpr {
      std::size_t size = 0;

      std::apply(
        [&](auto const&... member) constexpr {
           (
             [&]<class M>(M const&) constexpr {
                if constexpr (M::type_type::VALUE_S == SIMCONNECT_DATATYPE_STRING256) {
                   size += STRING256_BYTES;
                } else if constexpr (M::type_type::VALUE_S == SIMCONNECT_DATATYPE_STRING32) {
                   size += STRING32_BYTES;
                } else if constexpr (M::type_type::VALUE_S == SIMCONNECT_DATATYPE_STRING8) {
                   size += STRING8_BYTES;
                } else if constexpr (M::type_type::VALUE_S == SIMCONNECT_DATATYPE_FLOAT64) {
                   size += sizeof(double);
                } else if constexpr (M::type_type::VALUE_S == SIMCONNECT_DATATYPE_FLOAT32) {
                   size += sizeof(float);
                } else if constexpr (M::type_type::VALUE_S == SIMCONNECT_DATATYPE_INT8) {
                   size += sizeof(int8_t);
                } else if constexpr (M::type_type::VALUE_S == SIMCONNECT_DATATYPE_INT32) {
                   size += sizeof(int32_t);
                } else if constexpr (M::type_type::VALUE_S == SIMCONNECT_DATATYPE_INT64) {
                   size += sizeof(int64_t);
                } else {
                   static_assert(ALWAYS_FALSE<M>, "Unsupported type");
                }
             }(member),
             ...);
        },
        T::MEMBERS
      );

      return size;
   }();
}
}  // namespace smc
