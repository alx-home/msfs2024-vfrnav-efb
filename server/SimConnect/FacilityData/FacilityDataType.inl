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

#include "FacilityDataType.h"
#include "utils/Scoped.h"
#include <cassert>
#include <cstring>
#include <memory>
#include <span>
#include <tuple>
#include <type_traits>

namespace smc::facility {

template <class>
inline constexpr bool ALWAYS_FALSE = false;

template <class SELF>
std::shared_ptr<Processor>
ProcessorImpl<SELF>::GetProcessor(
  this SELF&                        self,
  std::shared_ptr<Processor> const& parent_processor
) noexcept(false) {
   return std::make_shared<Processor>(
     [&self,
      parent_processor](SIMCONNECT_RECV_FACILITY_DATA const& data) constexpr -> ProcessorReturn {
        if constexpr (requires { SELF::MEMBERS; }) {
           auto const error = self.ProcessMembers(data);
           if (error.size()) {
              return std::make_tuple(nullptr, "Failed to process facility data: " + error);
           }
        }

        if constexpr (requires { SELF::SECTIONS; }) {
           auto processor = self.template MakeSectionProcessor<0>(parent_processor);
           assert(processor);

           return std::make_tuple(processor, "");
        } else {
           return std::make_tuple(parent_processor, "");
        }
     }
   );
}

template <class SELF>
template <class...>
   requires(requires { SELF::MEMBERS; })
std::string
ProcessorImpl<SELF>::ProcessMembers(
  this SELF&                           self,
  SIMCONNECT_RECV_FACILITY_DATA const& data
) noexcept(false) {
   std::size_t const remaining_size =
     data.dwSize + sizeof(data.Data) - sizeof(SIMCONNECT_RECV_FACILITY_DATA);
   auto const* const begin =
     reinterpret_cast<  // NOLINT(cppcoreguidelines-pro-type-reinterpret-cast)
       std::byte const*>(&data.Data);
   auto        remaining = std::span{begin, remaining_size};
   std::string error{};

   auto process_member = [&](auto const& member) constexpr -> bool {
      auto& member_ref  = self.*member.GetMember();
      using MEMBER_TYPE = std::remove_cvref_t<decltype(member_ref)>;
      if constexpr (std::is_arithmetic_v<MEMBER_TYPE> || std::is_enum_v<MEMBER_TYPE>) {
         if (remaining.size() < sizeof(member_ref)) {
            error = "Received data size " + std::to_string(remaining.size())
                    + " is smaller than expected size for facility data member "
                    + std::string{member.GetName()};
            return false;
         }

         std::memcpy(&member_ref, remaining.data(), sizeof(member_ref));
         remaining = remaining.subspan(sizeof(member_ref));

         return true;
      } else if constexpr (requires {
                              typename MEMBER_TYPE::value_type;
                              std::is_arithmetic_v<typename MEMBER_TYPE::value_type>
                                || std::is_enum_v<MEMBER_TYPE>;
                              member_ref.size();
                           }) {
         using value_type = typename MEMBER_TYPE::value_type;
         if (remaining.size() < member_ref.size() * sizeof(value_type)) {
            error = "Received data size " + std::to_string(remaining.size())
                    + " is smaller than expected size for facility data member "
                    + std::string{member.GetName()};
            return false;
         }

         std::memcpy(member_ref.data(), remaining.data(), member_ref.size() * sizeof(value_type));

         remaining = remaining.subspan(member_ref.size() * sizeof(value_type));

         return true;
      } else {
         static_assert(ALWAYS_FALSE<MEMBER_TYPE>, "Unsupported type for facility data member");
         return false;
      }
   };

   bool valid = std::apply(
     [&](auto const&... members) constexpr {
        return (process_member(members) && ...);
     },
     SELF::MEMBERS
   );

   (void)valid;
   assert(error.size() || remaining.empty());
   return error;
}

namespace {

inline ProcessorReturn
ProcessSection(std::shared_ptr<Processor> processor, SIMCONNECT_RECV_FACILITY_DATA const& data) {
   assert(processor);
   std::string error{};
   std::tie(processor, error) = (*processor)(data);

   if (error.empty()) {
      return std::make_tuple(processor, "");
   }

   return std::make_tuple(nullptr, "Failed to process facility data section " + error);
}

}  // namespace

template <class SELF>
template <std::size_t INDEX>
   requires(requires { SELF::SECTIONS; })
std::shared_ptr<Processor>
ProcessorImpl<SELF>::NextSectionProcessor(
  this SELF&                        self,
  std::shared_ptr<Processor> const& parent_processor
) noexcept(false) {
   using SECTIONS_TYPE = std::remove_cvref_t<decltype(SELF::SECTIONS)>;
   if constexpr (INDEX + 1 >= std::tuple_size_v<SECTIONS_TYPE>) {
      static_assert(INDEX + 1 == std::tuple_size_v<SECTIONS_TYPE>);
      return parent_processor;
   } else {
      return self.template MakeSectionProcessor<INDEX + 1>(parent_processor);
   }
}

template <class SELF>
template <std::size_t INDEX>
   requires(requires { SELF::SECTIONS; })
ProcessorReturn
ProcessorImpl<SELF>::ProcessListSection(
  this SELF&                           self,
  std::size_t                          item_index,
  std::size_t                          list_size,
  SIMCONNECT_RECV_FACILITY_DATA const& data,
  std::shared_ptr<Processor> const&    parent_processor,
  std::shared_ptr<Processor> const&    self_ptr
) noexcept(false) {
   auto const& section        = std::get<INDEX>(SELF::SECTIONS);
   auto const  section_member = section.GetMember();
   auto&       member         = self.*section_member;
   member.emplace_back();
   assert(item_index + 1 == member.size());
   auto const next = (item_index + 1 == list_size)
                       ? self.template NextSectionProcessor<INDEX>(parent_processor)
                       : self_ptr;
   return ProcessSection(member.back().GetProcessor(next), data);
}

template <class SELF>
template <std::size_t INDEX>
   requires(requires { SELF::SECTIONS; })
ProcessorReturn
ProcessorImpl<SELF>::ProcessSingleSection(
  this SELF&                           self,
  SIMCONNECT_RECV_FACILITY_DATA const& data,
  std::shared_ptr<Processor> const&    parent_processor
) noexcept(false) {
   auto const& section        = std::get<INDEX>(SELF::SECTIONS);
   auto const  section_member = section.GetMember();
   return ProcessSection((self.*section_member).GetProcessor(parent_processor), data);
}

template <class SELF>
template <std::size_t INDEX>
   requires(requires { SELF::SECTIONS; })
std::shared_ptr<Processor>
ProcessorImpl<SELF>::MakeSectionProcessor(
  this SELF&                        self,
  std::shared_ptr<Processor> const& parent_processor
) noexcept(false) {
   using SECTIONS_TYPE = std::remove_cvref_t<decltype(SELF::SECTIONS)>;
   static_assert(INDEX < std::tuple_size_v<SECTIONS_TYPE>);

   auto const process_ptr = std::make_shared<Processor>();
   *process_ptr           = Processor{
     [&self, parent_processor, self_processor = std::weak_ptr(process_ptr)](
       SIMCONNECT_RECV_FACILITY_DATA const& data
     ) constexpr mutable -> ProcessorReturn {
        auto const self_ptr = self_processor.lock();
        assert(self_ptr && "Section processor should never outlive the facility data processor");

        auto const& section        = std::get<INDEX>(SELF::SECTIONS);
        auto const& section_name   = section.GetName();
        auto const  section_member = section.GetMember();
        using SECTION_TYPE         = std::remove_cvref_t<decltype(self.*section_member)>;
        constexpr bool is_list = requires(SECTION_TYPE& t, typename SECTION_TYPE::value_type v) {
           t.emplace_back(v);
           t.back();
        };

        if constexpr (is_list) {
           if (!data.IsListItem) {
              return std::make_tuple(
                nullptr, "Received non-list data for list section " + std::string{section_name}
              );
           }
           assert(data.ItemIndex < data.ListSize);

           return self.template ProcessListSection<INDEX>(
             data.ItemIndex, data.ListSize, data, parent_processor, self_ptr
           );
        } else {
           if (data.IsListItem) {
              return std::make_tuple(
                nullptr,
                "Received unexpected list item for non-list section " + std::string{section_name}
              );
           }
           return self.template ProcessSingleSection<INDEX>(
             data, self.template NextSectionProcessor<INDEX>(parent_processor)
           );
        }
     }
   };

   return process_ptr;
}

}  // namespace smc::facility
