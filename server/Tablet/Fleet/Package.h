/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright © 2026 Alexandre GARCIN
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

#include "State.h"
#include <cstdint>
#include <filesystem>
#include <map>
#include <optional>
#include <string>
#include <vector>

namespace tablet {

/** JSON representation of an owned package file. */
struct PackageFileJson {
   /** @brief Member declaration. */
   std::string path_{};
   /** @brief Member declaration. */
   std::string hash_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"path", &PackageFileJson::path_},
     js::_{"hash", &PackageFileJson::hash_}
   };
};

/** JSON representation of captured stock source data. */
struct PackageSourceJson {
   /** @brief Member declaration. */
   std::string path_{};
   /** @brief Member declaration. */
   std::string origin_{};
   /** @brief Member declaration. */
   std::string hash_{};
   /** @brief Member declaration. */
   std::string text_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"path", &PackageSourceJson::path_},
     js::_{"origin", &PackageSourceJson::origin_},
     js::_{"hash", &PackageSourceJson::hash_},
     js::_{"text", &PackageSourceJson::text_}
   };
};

/** JSON ownership marker stored in each generated package. */
struct PackageOwnerJson {
   /** @brief Member declaration. */
   std::string owner_{};
   /** @brief schema declaration. */
   unsigned schema_{};
   /** @brief Member declaration. */
   std::string package_{};
   /** @brief Member declaration. */
   std::optional<std::string> container_{};
   /** @brief Member declaration. */
   std::optional<std::string> efb_{};
   /** @brief Member declaration. */
   std::vector<PackageFileJson> files_{};
   /** @brief Member declaration. */
   std::optional<std::vector<PackageSourceJson>> source_files_{};
   /** @brief Member declaration. */
   std::optional<std::vector<PackageFileJson>> generator_files_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"owner", &PackageOwnerJson::owner_},
     js::_{"schema", &PackageOwnerJson::schema_},
     js::_{"package", &PackageOwnerJson::package_},
     js::_{"container", &PackageOwnerJson::container_},
     js::_{"efb", &PackageOwnerJson::efb_},
     js::_{"files", &PackageOwnerJson::files_},
     js::_{"sourceFiles", &PackageOwnerJson::source_files_},
     js::_{"generatorFiles", &PackageOwnerJson::generator_files_}
   };
};

/** JSON representation of a package layout entry. */
struct PackageLayoutItemJson {
   /** @brief Member declaration. */
   std::string path_{};
   /** @brief Member declaration. */
   std::uint64_t size_{};
   /** @brief Member declaration. */
   std::uint64_t date_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"path", &PackageLayoutItemJson::path_},
     js::_{"size", &PackageLayoutItemJson::size_},
     js::_{"date", &PackageLayoutItemJson::date_}
   };
};

/** JSON representation of a generated package layout. */
struct PackageLayoutJson {
   /** @brief Member declaration. */
   std::vector<PackageLayoutItemJson> content_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{js::_{"content", &PackageLayoutJson::content_}};
};

/** JSON representation of the package manifest emitted by the fleet generator. */
struct PackageManifestJson {
   /** @brief NeutralReleaseNotes declaration. */
   struct NeutralReleaseNotes {
      /** @brief Member declaration. */
      std::string last_update_{};
      /** @brief Member declaration. */
      std::string older_history_{};

      /** @brief JSON prototype metadata for this message type. */
      static constexpr js::Proto PROTOTYPE{
        js::_{"LastUpdate", &NeutralReleaseNotes::last_update_},
        js::_{"OlderHistory", &NeutralReleaseNotes::older_history_}
      };
   };
   /** @brief ReleaseNotes declaration. */
   struct ReleaseNotes {
      /** @brief neutral declaration. */
      NeutralReleaseNotes neutral_{};

      /** @brief JSON prototype metadata for this message type. */
      static constexpr js::Proto PROTOTYPE{js::_{"neutral", &ReleaseNotes::neutral_}};
   };

   /** @brief Member declaration. */
   std::vector<std::string> dependencies_{};
   /** @brief Member declaration. */
   std::string content_type_{};
   /** @brief Member declaration. */
   std::string title_{};
   /** @brief Member declaration. */
   std::string manufacturer_{};
   /** @brief Member declaration. */
   std::string creator_{};
   /** @brief Member declaration. */
   std::string package_version_{};
   /** @brief Member declaration. */
   std::string minimum_game_version_{};
   /** @brief Member declaration. */
   std::string minimum_compatibility_version_{};
   /** @brief Member declaration. */
   std::string export_type_{};
   /** @brief Member declaration. */
   std::string builder_{};
   /** @brief Member declaration. */
   std::string package_order_hint_{};
   /** @brief release_notes declaration. */
   ReleaseNotes release_notes_{};
   /** @brief Member declaration. */
   std::string total_package_size_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"dependencies", &PackageManifestJson::dependencies_},
     js::_{"content_type", &PackageManifestJson::content_type_},
     js::_{"title", &PackageManifestJson::title_},
     js::_{"manufacturer", &PackageManifestJson::manufacturer_},
     js::_{"creator", &PackageManifestJson::creator_},
     js::_{"package_version", &PackageManifestJson::package_version_},
     js::_{"minimum_game_version", &PackageManifestJson::minimum_game_version_},
     js::_{"minimum_compatibility_version", &PackageManifestJson::minimum_compatibility_version_},
     js::_{"export_type", &PackageManifestJson::export_type_},
     js::_{"builder", &PackageManifestJson::builder_},
     js::_{"package_order_hint", &PackageManifestJson::package_order_hint_},
     js::_{"release_notes", &PackageManifestJson::release_notes_},
     js::_{"total_package_size", &PackageManifestJson::total_package_size_}
   };
};

/** @brief Read, verify, and generate managed overlay package metadata and resources. */
class Package {
public:
   /** @brief Read the ownership inventory and recorded source metadata.
    *
    * @param directory Managed package directory.
    *
    * @return Parsed ownership metadata. */
   static Ownership ReadOwner(std::filesystem::path const& directory);

   /** @brief Verify package identity, completeness, and every owned file hash.
    *
    * @param directory Managed package directory.
    * @param owner Expected ownership metadata. */
   static void VerifyOwned(std::filesystem::path const& directory, Ownership const& owner);

   /** @brief Generate layout, manifest, and ownership inventories.
    *
    * @param packageDir Package directory to populate.
    * @param owner Ownership metadata to record.
    * @param title Package title. */
   static void WritePackageFiles(
     std::filesystem::path const& packageDir,
     Ownership const&             owner,
     std::string const&           title
   );

   /** @brief Load and validate the immutable SDK-compiled rig resources.
    *
    * @return Resource paths and bytes. */
   static std::map<std::string, std::string> const& CompiledRig();

   /** @brief Return aircraft-specific copies of the SDK-compiled rig resources.
    *
    * @param aircraftId Stable aircraft identifier.
    *
    * @return Namespaced resource paths and bytes. */
   static std::map<std::string, std::string> CompiledRig(std::string const& aircraftId);

   /** @brief Return the virtual attachment root for one aircraft.
    *
    * @param aircraftId Stable aircraft identifier.
    *
    * @return Aircraft-specific virtual attachment root. */
   static std::string RigRoot(std::string const& aircraftId);

   /** @brief Return the attachment alias for one aircraft.
    *
    * @param aircraftId Stable aircraft identifier.
    *
    * @return Aircraft-specific attachment alias. */
   static std::string RigAlias(std::string const& aircraftId);

   /** @brief Detect installed rig resources from an older generator.
    *
    * @param owner Installed ownership metadata.
    *
    * @return Whether the generator resources differ. */
   static bool GeneratorChanged(Ownership const& owner);

   /** @brief Derive the stable managed package name for an aircraft.
    *
    * @param plan Aircraft patch plan.
    *
    * @return Managed package name. */
   static std::string PackageName(Plan const& plan);

private:
   friend class Fleet;
   friend class Planner;
   friend class Inventory;
   friend class Transaction;

   static constexpr auto OWNER{"alexhome.efb-fleet"};
   static constexpr auto MARKER{"alexhome-efb-owner.json"};
   static constexpr auto MAIN_PACKAGE{"alexhome-msfs2024-vfrnav"};
   static constexpr auto RIG_ROOT{"SimAttachments\\Alexhome\\EFB_Tablet"};
};
}  // namespace tablet
