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

#include <Windows.h>
#include <SimConnect.h>
#include <functional>
#include <memory>
#include <string>
#include <string_view>
#include <tuple>

namespace smc::facility {

/** @brief Forward declaration. */
template <class CLASS, class T>
struct Member {
   /** @brief Member declaration. */
   std::string_view name_{};
   /** @brief CLASS declaration. */
   T CLASS::* member_{};

   /** @brief GetName declaration. */
   [[nodiscard]] constexpr auto const& GetName() const noexcept { return name_; }
   /** @brief GetMember declaration. */
   [[nodiscard]] constexpr auto const& GetMember() const noexcept { return member_; }
};

template <class CLASS, class T>
constexpr auto
MemberEntry(std::string_view name, T CLASS::* member) {
   return Member<CLASS, T>{name, member};
}

struct Processor;
/** @brief Type alias. */
using ProcessorReturn = std::tuple<std::shared_ptr<Processor>, std::string>;

/** @brief Processor declaration. */
struct Processor : std::function<ProcessorReturn(SIMCONNECT_RECV_FACILITY_DATA const&)> {};

/** @brief Forward declaration. */
template <class SELF>
struct ProcessorImpl {
   /** @brief Construct the CRTP base for a derived facility type. */
   ProcessorImpl() = default;  // NOLINT(bugprone-crtp-constructor-accessibility)
   /** @brief Copy-construct the CRTP base. */
   ProcessorImpl(ProcessorImpl const&) =
     default;  // NOLINT(bugprone-crtp-constructor-accessibility)
   /** @brief Copy-assign the CRTP base. */
   ProcessorImpl& operator=(ProcessorImpl const&) = default;
   /** @brief Move-construct the CRTP base. */
   ProcessorImpl(ProcessorImpl&&) = default;  // NOLINT(bugprone-crtp-constructor-accessibility)
   /** @brief Move-assign the CRTP base. */
   ProcessorImpl& operator=(ProcessorImpl&&) = default;
   /** @brief Destroy the CRTP base. */
   ~ProcessorImpl() = default;

protected:
   /** @brief Return the processor handling one facility message type.
    *
    * @param self Derived facility object receiving decoded members and sections.
    * @param parent_processor Processor to return to once all sections are consumed.
    * @return Processor callback for the facility stream.
    * @throws std::bad_alloc If the processor allocation or callback storage cannot be allocated. */
   std::shared_ptr<Processor> GetProcessor(
     this SELF&                        self,
     std::shared_ptr<Processor> const& parent_processor = nullptr
   ) noexcept(false);

private:
   /** @brief Decode fixed-size member fields from a facility data chunk.
    *
    * @param self Derived facility object receiving decoded member values.
    * @param data Raw SimConnect facility chunk.
    * @return Empty string on success, otherwise a diagnostic message.
    * @throws std::bad_alloc If an error message cannot be allocated.
    * @throws std::out_of_range If a received list item index is inconsistent with the target
    * container. */
   template <class...>
      requires(requires { SELF::MEMBERS; })
   std::string ProcessMembers(this SELF& self, SIMCONNECT_RECV_FACILITY_DATA const& data) noexcept(
     false
   );

   /** @brief Build the processor for one section index.
    *
    * @param self Derived facility object receiving decoded sections.
    * @param parent_processor Processor to return to after the final section.
    * @return Processor callback for this section index.
    * @throws std::bad_alloc If the processor allocation or callback storage cannot be allocated. */
   template <std::size_t INDEX>
      requires(requires { SELF::SECTIONS; })
   std::shared_ptr<Processor> MakeSectionProcessor(
     this SELF&                        self,
     std::shared_ptr<Processor> const& parent_processor
   ) noexcept(false);

   /** @brief Build the processor following one section index.
    *
    * @param self Derived facility object receiving decoded sections.
    * @param parent_processor Processor to return to after the final section.
    * @return Processor for the next section, or parent_processor after the last section.
    * @throws std::bad_alloc If the next processor allocation fails. */
   template <std::size_t INDEX>
      requires(requires { SELF::SECTIONS; })
   std::shared_ptr<Processor> NextSectionProcessor(
     this SELF&                        self,
     std::shared_ptr<Processor> const& parent_processor
   ) noexcept(false);

   /** @brief Append and process one list section entry.
    *
    * @param self Derived facility object receiving the list entry.
    * @param item_index Zero-based index of the received list item.
    * @param list_size Total number of items in the list.
    * @param data Raw SimConnect facility chunk.
    * @param parent_processor Processor to continue with after the final list item.
    * @param self_ptr Shared processor kept for remaining list items.
    * @return Updated processor and optional error message.
    * @throws std::bad_alloc If the list entry or processor allocation fails. */
   template <std::size_t INDEX>
      requires(requires { SELF::SECTIONS; })
   ProcessorReturn ProcessListSection(
     this SELF&                           self,
     std::size_t                          item_index,
     std::size_t                          list_size,
     SIMCONNECT_RECV_FACILITY_DATA const& data,
     std::shared_ptr<Processor> const&    parent_processor,
     std::shared_ptr<Processor> const&    self_ptr
   ) noexcept(false);

   /** @brief Process a non-list section entry.
    *
    * @param self Derived facility object receiving the section value.
    * @param data Raw SimConnect facility chunk.
    * @param parent_processor Processor to continue with after this section.
    * @return Updated processor and optional error message.
    * @throws std::bad_alloc If the processor allocation fails. */
   template <std::size_t INDEX>
      requires(requires { SELF::SECTIONS; })
   ProcessorReturn ProcessSingleSection(
     this SELF&                           self,
     SIMCONNECT_RECV_FACILITY_DATA const& data,
     std::shared_ptr<Processor> const&    parent_processor
   ) noexcept(false);
};

}  // namespace smc::facility
