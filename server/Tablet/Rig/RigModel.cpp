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

#include "RigModel.h"
#include "../TransformRig.h"
#include <json/json.inl>

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <numbers>
#include <stdexcept>
#include <vector>

namespace tablet {
namespace {

/**
 * Builds the procedural glTF tree, its binary buffers, and native behaviors.
 */
class RigModelBuilder {
private:
   RigModel::Document model_{};
   std::vector<char>  bytes_{};
   std::size_t        buffer_{0};

public:
   /** Initializes the glTF document and binary buffer. */
   RigModelBuilder() { model_.scenes_.emplace_back(); }

   /** Returns the mutable glTF model under construction. */
   RigModel::Document& Model() { return model_; }

   /** Returns the procedural binary buffer. */
   std::vector<char>& Bytes() { return bytes_; }

   /** Appends float values and creates a glTF accessor for them. */
   std::size_t
   Access(std::vector<float> const& values, unsigned width, bool bounds = false, int target = 0) {
      auto& views{model_.buffer_views_};
      views.push_back(
        {.buffer_      = buffer_,
         .byte_offset_ = bytes_.size(),
         .byte_length_ = values.size() * sizeof(float),
         .target_      = target ? std::optional<int>{target} : std::nullopt}
      );
      for (float value : values) {
         static_assert(sizeof(float) == 4);

         std::uint32_t bits{};

         std::memcpy(&bits, &value, sizeof bits);
         for (int n{0}; n < 4; ++n) {
            bytes_.push_back(static_cast<char>((bits >> (n * 8)) & 255));
         }
      }

      RigModel::Accessor accessor{
        .buffer_view_    = views.size() - 1,
        .component_type_ = 5126,
        .count_          = values.size() / width,
        .type_           = width == 1   ? "SCALAR"
                           : width == 3 ? "VEC3"
                                        : "VEC4"
      };

      if (bounds) {
         std::vector<double> low{}, high{};

         for (unsigned c{0}; c < width; ++c) {
            float lo{values.at(c)}, hi{lo};

            for (std::size_t n{c}; n < values.size(); n += width) {
               lo = std::min(lo, values[n]);
               hi = std::max(hi, values[n]);
            }

            low.push_back(lo);
            high.push_back(hi);
         }

         accessor.min_ = std::move(low);
         accessor.max_ = std::move(high);
      }

      auto& accessors{model_.accessors_};
      accessors.push_back(std::move(accessor));
      return accessors.size() - 1;
   }

   /** Adds a uniquely identified node to the glTF model. */
   std::size_t Node(std::string const& name, std::vector<std::size_t> children = {}) {
      auto& nodes{model_.nodes_};
      nodes.push_back(
        {.name_       = name,
         .children_   = std::move(children),
         .extensions_ = RigModel::NodeExtensions{.unique_id_ = {.id_ = name}}}
      );
      return nodes.size() - 1;
   }

   /** Adds animation samplers and channels referenced by the authored behaviors. */
   void Animate(
     std::size_t               node,
     std::string const&        name,
     std::string const&        path,
     std::vector<float> const& values,
     unsigned                  width
   ) {
      unsigned           count{static_cast<unsigned>(values.size()) / width};
      std::vector<float> times{};

      for (unsigned n{0}; n < count; ++n) {
         times.push_back(100.f * n / (count - 1));
      }

      auto input{Access(times, 1, true)};
      auto output{Access(values, width)};

      model_.animations_.push_back(
        {.name_     = name,
         .samplers_ = {{.input_ = input, .output_ = output, .interpolation_ = "LINEAR"}},
         .channels_ = {{.sampler_ = 0, .target_ = {.node_ = node, .path_ = path}}}}
      );
   }

   /** Builds an unindexed flat-shaded box mesh beneath the specified parent. */
   std::size_t Box(
     std::size_t        parent,
     std::string const& name,
     float              x,
     float              y,
     float              z,
     unsigned           color,
     float              hx = .009f,
     float              hy = .009f,
     float              hz = .009f
   ) {
      // Original unindexed flat-shaded cube; no stock mesh is copied into code.
      std::vector<float>                        positions{}, normals{};
      const std::array<std::array<float, 3>, 8> corners{
        {{{-1, -1, -1}},
         {{1, -1, -1}},
         {{1, 1, -1}},
         {{-1, 1, -1}},
         {{-1, -1, 1}},
         {{1, -1, 1}},
         {{1, 1, 1}},
         {{-1, 1, 1}}}
      };
      const std::array<std::array<int, 4>, 6> faces{
        {{{0, 3, 2, 1}},
         {{4, 5, 6, 7}},
         {{0, 4, 7, 3}},
         {{1, 2, 6, 5}},
         {{0, 1, 5, 4}},
         {{3, 7, 6, 2}}}
      };
      const std::array<std::array<float, 3>, 6> ns{
        {{{0, 0, -1}}, {{0, 0, 1}}, {{-1, 0, 0}}, {{1, 0, 0}}, {{0, -1, 0}}, {{0, 1, 0}}}
      };

      for (int face{0}; face < 6; ++face) {
         for (int index : {0, 1, 2, 0, 2, 3}) {
            auto const& p{corners[faces[face][index]]};

            for (int axis{0}; axis < 3; ++axis) {
               positions.push_back(p[axis] * (axis == 0 ? hx : axis == 1 ? hy : hz));
               normals.push_back(ns[face][axis]);
            }
         }
      }

      auto  pos{Access(positions, 3, true, 34962)}, norm{Access(normals, 3, false, 34962)};
      auto& meshes{model_.meshes_};
      auto  mesh{meshes.size()};

      meshes.push_back(
        {.name_       = name,
         .primitives_ = {
           {.attributes_ = {.position_ = pos, .normal_ = norm}, .material_ = color, .mode_ = 4}
         }}
      );

      auto  index{Node(name)};
      auto& node{model_.nodes_.at(index)};

      node.mesh_        = mesh;
      node.translation_ = std::array<double, 3>{x, y, z};
      model_.nodes_.at(parent).children_->push_back(index);
      return index;
   }

   /** Builds a procedural translation arrow or rotation ring beneath parent. */
   void Gizmo(std::size_t parent, std::string const& name, int axis, bool ring, unsigned color) {
      using Point = std::array<float, 3>;
      std::vector<float> positions{}, normals{};
      auto               triangle{[&](Point a, Point c, Point d) {
         Point u{}, v{}, normal{};

         for (int n{0}; n < 3; ++n) {
            u[n] = c[n] - a[n];
            v[n] = d[n] - a[n];
         }

         normal = {u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]};

         float length{
           std::sqrt(normal[0] * normal[0] + normal[1] * normal[1] + normal[2] * normal[2])
         };
         if (length < 1e-10f) {
            return;
         }

         for (auto const& p : {a, c, d}) {
            for (int n{0}; n < 3; ++n) {
               positions.push_back(p[n]);
               normals.push_back(normal[n] / length);
            }
         }
      }};
      auto               point{[axis](float along, float a, float c) {
         Point p{};

         p[axis]           = along;
         p[(axis + 1) % 3] = a;
         p[(axis + 2) % 3] = c;
         return p;
      }};
      constexpr float    tau{2.f * static_cast<float>(std::numbers::pi)};

      if (ring) {
         // Closed, thick 3D torus in the plane normal to the selected axis.
         auto sample{[&](int major, int minor) {
            float a{tau * major / 48}, c{tau * minor / 8};
            float radius{.042f + .0035f * std::cos(c)};

            return point(.0035f * std::sin(c), radius * std::cos(a), radius * std::sin(a));
         }};

         for (int major{0}; major < 48; ++major) {
            for (int minor{0}; minor < 8; ++minor) {
               auto a{sample(major, minor)}, c{sample(major + 1, minor)};
               auto d{sample(major + 1, minor + 1)}, e{sample(major, minor + 1)};

               triangle(a, c, d);
               triangle(a, d, e);
            }
         }
      } else {
         // Double-ended arrow: cylindrical shaft with two conical arrowheads.
         const std::array<float, 6> along{-.06f, -.044f, -.044f, .044f, .044f, .06f};
         const std::array<float, 6> radii{0, .011f, .0035f, .0035f, .011f, 0};

         for (int segment{0}; segment < 5; ++segment) {
            for (int slice{0}; slice < 12; ++slice) {
               auto sample{[&](int end, int side) {
                  float a{tau * side / 12};

                  return point(along[end], radii[end] * std::cos(a), radii[end] * std::sin(a));
               }};
               auto a{sample(segment, slice)}, c{sample(segment, slice + 1)};
               auto d{sample(segment + 1, slice + 1)}, e{sample(segment + 1, slice)};

               triangle(a, c, d);
               triangle(a, d, e);
            }
         }
      }

      auto  pos{Access(positions, 3, true, 34962)}, norm{Access(normals, 3, false, 34962)};
      auto& meshes{model_.meshes_};
      auto  mesh{meshes.size()};

      meshes.push_back(
        {.name_       = name,
         .primitives_ = {
           {.attributes_ = {.position_ = pos, .normal_ = norm}, .material_ = color, .mode_ = 4}
         }}
      );

      auto  index{Node(name)};
      auto& node{model_.nodes_[index]};

      node.mesh_ = mesh;
      // Editing controls are centered in front of the tablet, normal mode hides
      // them so the native screen has no extra left-click interception.
      node.translation_ = std::array<double, 3>{
        RigInfo::SCREEN_CENTER_X,
        RigInfo::SCREEN_CENTER_Y,
        RigInfo::SCREEN_SURFACE_Z - RigInfo::GIZMO_SURFACE_CLEARANCE
      };
      model_.nodes_[parent].children_->push_back(index);
   }
};
}  // namespace

RigModel::Data
RigModel::Build() {
   RigModelBuilder b{};
   auto&           model{b.Model()};
   model.asset_ = {.version_ = "2.0", .generator_ = "VFRNAV procedural transform parent"};
   model.scene_ = 0;
   model.extensions_used_.push_back("ASOBO_unique_id");

   auto& scenes{model.scenes_};
   if (scenes.size() != 1) {
      throw std::invalid_argument("Prototype requires exactly one glTF scene");
   }

   // Node order implements aircraft-local translation, then heading/pitch/bank.
   auto tx{b.Node("VFRNAV_X")}, ty{b.Node("VFRNAV_Y")}, tz{b.Node("VFRNAV_Z")};
   auto heading{b.Node("VFRNAV_HEADING")}, pitch{b.Node("VFRNAV_PITCH")},
     bank{b.Node("VFRNAV_BANK")};
   auto scale{b.Node("VFRNAV_SCALE")};
   auto mount{b.Node(RigInfo::MOUNT_NODE)};
   auto native_mount{b.Node("VFRNAV_NATIVE_TABLET_MOUNT")};
   b.Animate(native_mount, "VFRNAV_ANIM_NATIVE_TABLET", "scale", {1, 1, 1, 0, 0, 0}, 3);

   model.nodes_[mount].children_ = std::vector<std::size_t>{native_mount};

   const std::array chain{tx, ty, tz, heading, pitch, bank, scale, mount};

   for (std::size_t n{0}; n + 1 < chain.size(); ++n) {
      model.nodes_[chain[n]].children_ = std::vector<std::size_t>{chain[n + 1]};
   }

   scenes[0].nodes_              = {tx};
   model.nodes_[ty].translation_ = std::array<double, 3>{0, .35, 0};
   model.nodes_[tz].translation_ = std::array<double, 3>{0, 0, 1.2};
   for (int axis{0}; axis < 3; ++axis) {
      std::vector<float> values{};

      values.resize(6, 0.f);
      // SDK/stock observed attachment X points left; verify raw-glTF sign in sim.
      values[axis]     = axis == 0 ? 20.f : -20.f;
      values[axis + 3] = -values[axis];

      std::string key{axis == 0 ? "X" : axis == 1 ? "Y" : "Z"};

      b.Animate(chain[axis], "VFRNAV_ANIM_" + key, "translation", values, 3);
   }

   for (auto const& rotation : std::array<std::pair<std::size_t, std::string>, 3>{
          {{heading, "HEADING"}, {pitch, "PITCH"}, {bank, "BANK"}}
        }) {
      std::vector<float> values{};
      int axis{rotation.second == "PITCH" ? 0 : rotation.second == "HEADING" ? 1 : 2};

      // Intermediate keys avoid the identical-antipodal +/-180 endpoint
      // shortest-path interpolation collapsing a full rotation.
      for (int degrees{-180}; degrees <= 180; degrees += 45) {
         double angle{degrees * std::numbers::pi / 360.};

         for (int n{0}; n < 3; ++n) {
            values.push_back(n == axis ? static_cast<float>(std::sin(angle)) : 0.f);
         }

         values.push_back(static_cast<float>(std::cos(angle)));
      }

      b.Animate(rotation.first, "VFRNAV_ANIM_" + rotation.second, "rotation", values, 4);
   }

   b.Animate(scale, "VFRNAV_ANIM_SCALE", "scale", {.25f, .25f, .25f, 3, 3, 3}, 3);

   auto material{model.materials_.size()};

   for (std::vector<double> color :
        {std::vector<double>{1, .12, .08, 1},
         std::vector<double>{.1, 1, .15, 1},
         std::vector<double>{.1, .4, 1, 1},
         std::vector<double>{1, .7, .08, 1}}) {
      model.materials_.push_back(
        {.name_                   = "VFRNAV_HANDLE_" + std::to_string(model.materials_.size()),
         .double_sided_           = true,
         .pbr_metallic_roughness_ = RigModel::MetallicRoughness{
           .base_color_factor_ = std::move(color), .metallic_factor_ = 0, .roughness_factor_ = 1
         }}
      );
   }

   auto proxy_material{model.materials_.size()};

   model.materials_.push_back(
     {.name_         = "VFRNAV_RIGHT_CLICK_PROXY",
      .double_sided_ = true,
      .extensions_   = RigModel::MaterialExtensions{.invisible_ = {.enabled_ = true}}}
   );
   model.extensions_used_.push_back("ASOBO_material_invisible");
   // Original narrow frame perimeter, not a screen overlay. Right-only
   // MouseRects are a runtime probe: native left-input arbitration is unverified.
   for (int side{0}; side < 4; ++side) {
      auto name{"VFRNAV_FRAME_PROXY_" + std::to_string(side)};
      bool vertical{side < 2};

      b.Box(
        mount,
        name,
        static_cast<float>(RigInfo::SCREEN_CENTER_X)
          + (vertical ? (side == 0 ? -.065f : .065f) : 0),
        static_cast<float>(RigInfo::SCREEN_CENTER_Y)
          + (vertical ? 0 : (side == 2 ? -.092f : .092f)),
        -.008f,
        static_cast<unsigned>(proxy_material),
        vertical ? .003f : .062f,
        vertical ? .095f : .003f,
        .002f
      );
   }

   auto shield{b.Node("VFRNAV_EDIT_INPUT_SHIELD")};

   model.nodes_[mount].children_->push_back(shield);
   model.nodes_[shield].scale_ = std::array<double, 3>{0, 0, 0};
   b.Animate(shield, "VFRNAV_ANIM_EDIT_TABLET", "scale", {0, 0, 0, 1, 1, 1}, 3);
   // Invisible input surface only; the installed stock model supplies the body.
   b.Box(
     shield,
     "VFRNAV_EDIT_INPUT_SURFACE",
     static_cast<float>(RigInfo::SCREEN_CENTER_X),
     static_cast<float>(RigInfo::SCREEN_CENTER_Y),
     static_cast<float>(RigInfo::SCREEN_SURFACE_Z - RigInfo::GIZMO_SURFACE_CLEARANCE / 2),
     static_cast<unsigned>(proxy_material),
     .062f,
     .09f,
     .00005f
   );
   for (int mode{1}; mode <= 3; ++mode) {
      auto group_name{"VFRNAV_MODE_" + std::to_string(mode)};
      auto group{b.Node(group_name)};

      // Keep handle sizes and pick volumes independent of tablet resizing.
      model.nodes_[bank].children_->push_back(group);

      int count{mode == 3 ? 1 : 3};

      for (int axis{0}; axis < count; ++axis) {
         auto name{"VFRNAV_HANDLE_" + std::to_string(mode) + "_" + std::to_string(axis)};
         int  geometry_axis{mode == 2 ? (axis == 0 ? 0 : axis == 1 ? 2 : 1) : axis};

         b.Gizmo(
           group, name, geometry_axis, mode == 2, static_cast<unsigned>(material + geometry_axis)
         );
      }
   }

   model.buffers_.push_back({.uri_ = "rig.bin", .byte_length_ = b.Bytes().size()});
   return {.model_ = std::move(b.Model()), .bytes_ = std::move(b.Bytes())};
}
}  // namespace tablet
