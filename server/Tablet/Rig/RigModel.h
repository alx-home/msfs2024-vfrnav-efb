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

#include <json/json.h>
#include <array>
#include <cstddef>
#include <optional>
#include <string>
#include <vector>
#include <vector>

namespace tablet {

namespace rig_schema {

/** @brief Asset declaration. */
struct Asset {
   /** @brief Member declaration. */
   std::string version_{};
   /** @brief Member declaration. */
   std::string generator_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"version", &Asset::version_},
     js::_{"generator", &Asset::generator_}
   };
};

/** @brief Scene declaration. */
struct Scene {
   /** @brief Member declaration. */
   std::vector<std::size_t> nodes_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{js::_{"nodes", &Scene::nodes_}};
};

/** @brief BufferView declaration. */
struct BufferView {
   /** @brief Member declaration. */
   std::size_t buffer_{};
   /** @brief Member declaration. */
   std::size_t byte_offset_{};
   /** @brief Member declaration. */
   std::size_t byte_length_{};
   /** @brief Member declaration. */
   std::optional<int> target_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"buffer", &BufferView::buffer_},
     js::_{"byteOffset", &BufferView::byte_offset_},
     js::_{"byteLength", &BufferView::byte_length_},
     js::_{"target", &BufferView::target_}
   };
};

/** @brief Accessor declaration. */
struct Accessor {
   /** @brief Member declaration. */
   std::size_t buffer_view_{};
   /** @brief component_type declaration. */
   unsigned component_type_{};
   /** @brief Member declaration. */
   std::size_t count_{};
   /** @brief Member declaration. */
   std::string type_{};
   /** @brief Member declaration. */
   std::optional<std::vector<double>> min_{};
   /** @brief Member declaration. */
   std::optional<std::vector<double>> max_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"bufferView", &Accessor::buffer_view_},
     js::_{"componentType", &Accessor::component_type_},
     js::_{"count", &Accessor::count_},
     js::_{"type", &Accessor::type_},
     js::_{"min", &Accessor::min_},
     js::_{"max", &Accessor::max_}
   };
};

/** @brief Buffer declaration. */
struct Buffer {
   /** @brief Member declaration. */
   std::string uri_{};
   /** @brief Member declaration. */
   std::size_t byte_length_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"uri", &Buffer::uri_},
     js::_{"byteLength", &Buffer::byte_length_}
   };
};

/** @brief UniqueId declaration. */
struct UniqueId {
   /** @brief Member declaration. */
   std::string id_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{js::_{"id", &UniqueId::id_}};
};

/** @brief NodeExtensions declaration. */
struct NodeExtensions {
   /** @brief unique_id declaration. */
   UniqueId unique_id_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{js::_{"ASOBO_unique_id", &NodeExtensions::unique_id_}};
};

/** @brief Node declaration. */
struct Node {
   /** @brief Member declaration. */
   std::string name_{};
   /** @brief Member declaration. */
   std::optional<std::vector<std::size_t>> children_{};
   /** @brief Member declaration. */
   std::optional<NodeExtensions> extensions_{};
   /** @brief Member declaration. */
   std::optional<std::size_t> mesh_{};
   /** @brief Member declaration. */
   std::optional<std::array<double, 3>> translation_{};
   /** @brief Member declaration. */
   std::optional<std::array<double, 3>> scale_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"name", &Node::name_},
     js::_{"children", &Node::children_},
     js::_{"extensions", &Node::extensions_},
     js::_{"mesh", &Node::mesh_},
     js::_{"translation", &Node::translation_},
     js::_{"scale", &Node::scale_}
   };
};

/** @brief AnimationSampler declaration. */
struct AnimationSampler {
   /** @brief Member declaration. */
   std::size_t input_{};
   /** @brief Member declaration. */
   std::size_t output_{};
   /** @brief Member declaration. */
   std::string interpolation_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"input", &AnimationSampler::input_},
     js::_{"output", &AnimationSampler::output_},
     js::_{"interpolation", &AnimationSampler::interpolation_}
   };
};

/** @brief AnimationTarget declaration. */
struct AnimationTarget {
   /** @brief Member declaration. */
   std::size_t node_{};
   /** @brief Member declaration. */
   std::string path_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"node", &AnimationTarget::node_},
     js::_{"path", &AnimationTarget::path_}
   };
};

/** @brief AnimationChannel declaration. */
struct AnimationChannel {
   /** @brief Member declaration. */
   std::size_t sampler_{};
   /** @brief target declaration. */
   AnimationTarget target_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"sampler", &AnimationChannel::sampler_},
     js::_{"target", &AnimationChannel::target_}
   };
};

/** @brief Animation declaration. */
struct Animation {
   /** @brief Member declaration. */
   std::string name_{};
   /** @brief Member declaration. */
   std::vector<AnimationSampler> samplers_{};
   /** @brief Member declaration. */
   std::vector<AnimationChannel> channels_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"name", &Animation::name_},
     js::_{"samplers", &Animation::samplers_},
     js::_{"channels", &Animation::channels_}
   };
};

/** @brief MeshAttributes declaration. */
struct MeshAttributes {
   /** @brief Member declaration. */
   std::size_t position_{};
   /** @brief Member declaration. */
   std::size_t normal_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"POSITION", &MeshAttributes::position_},
     js::_{"NORMAL", &MeshAttributes::normal_}
   };
};

/** @brief MeshPrimitive declaration. */
struct MeshPrimitive {
   /** @brief attributes declaration. */
   MeshAttributes attributes_{};
   /** @brief Member declaration. */
   std::size_t material_{};
   /** @brief mode declaration. */
   int mode_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"attributes", &MeshPrimitive::attributes_},
     js::_{"material", &MeshPrimitive::material_},
     js::_{"mode", &MeshPrimitive::mode_}
   };
};

/** @brief Mesh declaration. */
struct Mesh {
   /** @brief Member declaration. */
   std::string name_{};
   /** @brief Member declaration. */
   std::vector<MeshPrimitive> primitives_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"name", &Mesh::name_},
     js::_{"primitives", &Mesh::primitives_}
   };
};

/** @brief MetallicRoughness declaration. */
struct MetallicRoughness {
   /** @brief Member declaration. */
   std::vector<double> base_color_factor_{};
   /** @brief metallic_factor declaration. */
   float metallic_factor_{};
   /** @brief roughness_factor declaration. */
   float roughness_factor_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"baseColorFactor", &MetallicRoughness::base_color_factor_},
     js::_{"metallicFactor", &MetallicRoughness::metallic_factor_},
     js::_{"roughnessFactor", &MetallicRoughness::roughness_factor_}
   };
};

/** @brief InvisibleMaterial declaration. */
struct InvisibleMaterial {
   /** @brief enabled declaration. */
   bool enabled_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{js::_{"enabled", &InvisibleMaterial::enabled_}};
};

/** @brief MaterialExtensions declaration. */
struct MaterialExtensions {
   /** @brief invisible declaration. */
   InvisibleMaterial invisible_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"ASOBO_material_invisible", &MaterialExtensions::invisible_}
   };
};

/** @brief Material declaration. */
struct Material {
   /** @brief Member declaration. */
   std::string name_{};
   /** @brief double_sided declaration. */
   bool double_sided_{};
   /** @brief Member declaration. */
   std::optional<MetallicRoughness> pbr_metallic_roughness_{};
   /** @brief Member declaration. */
   std::optional<MaterialExtensions> extensions_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"name", &Material::name_},
     js::_{"doubleSided", &Material::double_sided_},
     js::_{"pbrMetallicRoughness", &Material::pbr_metallic_roughness_},
     js::_{"extensions", &Material::extensions_}
   };
};

/** @brief Document declaration. */
struct Document {
   /** @brief asset declaration. */
   Asset asset_{};
   /** @brief Member declaration. */
   std::size_t scene_{};
   /** @brief Member declaration. */
   std::vector<Scene> scenes_{};
   /** @brief Member declaration. */
   std::vector<Accessor> accessors_{};
   /** @brief Member declaration. */
   std::vector<BufferView> buffer_views_{};
   /** @brief Member declaration. */
   std::vector<Buffer> buffers_{};
   /** @brief Member declaration. */
   std::vector<Node> nodes_{};
   /** @brief Member declaration. */
   std::vector<Animation> animations_{};
   /** @brief Member declaration. */
   std::vector<Mesh> meshes_{};
   /** @brief Member declaration. */
   std::vector<Material> materials_{};
   /** @brief Member declaration. */
   std::vector<std::string> extensions_used_{};

   /** @brief JSON prototype metadata for this message type. */
   static constexpr js::Proto PROTOTYPE{
     js::_{"asset", &Document::asset_},
     js::_{"scene", &Document::scene_},
     js::_{"scenes", &Document::scenes_},
     js::_{"accessors", &Document::accessors_},
     js::_{"bufferViews", &Document::buffer_views_},
     js::_{"buffers", &Document::buffers_},
     js::_{"nodes", &Document::nodes_},
     js::_{"animations", &Document::animations_},
     js::_{"meshes", &Document::meshes_},
     js::_{"materials", &Document::materials_},
     js::_{"extensionsUsed", &Document::extensions_used_}
   };
};

/** Generated glTF document and its little-endian binary buffer. */
struct Data {
   /** @brief model declaration. */
   Document model_{};
   /** @brief Member declaration. */
   std::vector<char> bytes_{};
};
}  // namespace rig_schema

/** Builds procedural geometry independently of authored behavior templates. */
class RigModel {
public:
   /** @brief glTF schema type alias. */
   using Asset = rig_schema::Asset;
   /** @brief glTF schema type alias. */
   using Scene = rig_schema::Scene;
   /** @brief glTF schema type alias. */
   using BufferView = rig_schema::BufferView;
   /** @brief glTF schema type alias. */
   using Accessor = rig_schema::Accessor;
   /** @brief glTF schema type alias. */
   using Buffer = rig_schema::Buffer;
   /** @brief glTF schema type alias. */
   using UniqueId = rig_schema::UniqueId;
   /** @brief glTF schema type alias. */
   using NodeExtensions = rig_schema::NodeExtensions;
   /** @brief glTF schema type alias. */
   using Node = rig_schema::Node;
   /** @brief glTF schema type alias. */
   using AnimationSampler = rig_schema::AnimationSampler;
   /** @brief glTF schema type alias. */
   using AnimationTarget = rig_schema::AnimationTarget;
   /** @brief glTF schema type alias. */
   using AnimationChannel = rig_schema::AnimationChannel;
   /** @brief glTF schema type alias. */
   using Animation = rig_schema::Animation;
   /** @brief glTF schema type alias. */
   using MeshAttributes = rig_schema::MeshAttributes;
   /** @brief glTF schema type alias. */
   using MeshPrimitive = rig_schema::MeshPrimitive;
   /** @brief glTF schema type alias. */
   using Mesh = rig_schema::Mesh;
   /** @brief glTF schema type alias. */
   using MetallicRoughness = rig_schema::MetallicRoughness;
   /** @brief glTF schema type alias. */
   using InvisibleMaterial = rig_schema::InvisibleMaterial;
   /** @brief glTF schema type alias. */
   using MaterialExtensions = rig_schema::MaterialExtensions;
   /** @brief glTF schema type alias. */
   using Material = rig_schema::Material;
   /** @brief glTF schema type alias. */
   using Document = rig_schema::Document;
   /** @brief glTF schema type alias. */
   using Data = rig_schema::Data;

   /** @brief Build the ordered transform hierarchy, animations, and editing controls.
    *
    * @return Generated model and binary buffer.
    *
    * @throws std::invalid_argument If the generated document does not contain exactly one scene.
    * @throws std::out_of_range If an internal model, point, or axis index is out of bounds.
    * @throws std::bad_alloc If model or buffer allocation fails. */
   static Data Build();
};

}  // namespace tablet

extern template void js::JsonImpl<tablet::rig_schema::BufferView>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<tablet::rig_schema::Buffer>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<tablet::rig_schema::NodeExtensions>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<tablet::rig_schema::AnimationSampler>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<tablet::rig_schema::AnimationChannel>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<tablet::rig_schema::MeshAttributes>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<tablet::rig_schema::Mesh>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<tablet::rig_schema::InvisibleMaterial>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<tablet::rig_schema::Material>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<tablet::rig_schema::Asset>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<tablet::rig_schema::Scene>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<tablet::rig_schema::Accessor>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<tablet::rig_schema::UniqueId>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<tablet::rig_schema::Node>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<tablet::rig_schema::AnimationTarget>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<tablet::rig_schema::Animation>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<tablet::rig_schema::MeshPrimitive>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<tablet::rig_schema::MetallicRoughness>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<tablet::rig_schema::MaterialExtensions>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<tablet::rig_schema::Document>(); ///< @brief Explicit central JSON instantiation declaration.

extern template void js::JsonImpl<std::string>(); ///< @brief Explicit central JSON instantiation declaration.
