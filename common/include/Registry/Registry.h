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

#include "AlxHome.h"
#include "Install.h"
#include "Run.h"

namespace registry {

/** @brief Forward declaration. */
template <Store STORE, class PARENT>
class CurrentVersion
   : public Key<STORE, R"(Software\Microsoft\Windows\CurrentVersion)", PARENT, false> {
public:
   CurrentVersion() = default;

   /** @brief uninstall declaration. */
   KeyPtr<Uninstall<STORE, CurrentVersion>> uninstall_;
   /** @brief run declaration. */
   KeyPtr<Run<STORE, CurrentVersion>> run_;

   /** @brief VALUES declaration. */
   static constexpr Values VALUES{};
   /** @brief KEYS declaration. */
   static constexpr KeysPtr KEYS{&CurrentVersion::uninstall_, &CurrentVersion::run_};
};

namespace details {

/** @brief Registry class. */
template <Store STORE>
class Registry : public registry::Key<STORE, "", void> {
public:
   /** @brief current_version declaration. */
   KeyPtr<CurrentVersion<STORE, Registry>> current_version_;
   /** @brief alx_home declaration. */
   KeyPtr<AlxHome<STORE, Registry>> alx_home_;

protected:
   Registry() = default;

public:
   /** @brief KEYS declaration. */
   static constexpr KeysPtr KEYS{&Registry::current_version_, &Registry::alx_home_};
};

}  // namespace details

/** @brief Get declaration. */
template <Store STORE = Store::EHKEY_CURRENT_USER>
inline constexpr auto&
Get() {
   return Registry<STORE, details::Registry<STORE>>::Get();
}

}  // namespace registry

/** @brief Forward declaration. */
template <Store STORE>
using Registry = registry::Registry<STORE, registry::details::Registry<STORE>>;
