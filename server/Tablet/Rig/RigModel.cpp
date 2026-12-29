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
#include <string_view>
#include <vector>

namespace tablet {
namespace {

constexpr std::uint32_t                   BYTE_MASK                    = 255;
constexpr int                             BITS_PER_BYTE                = 8;
constexpr unsigned                        GL_FLOAT_COMPONENT_TYPE      = 5126;
constexpr int                             GL_ARRAY_BUFFER_TARGET       = 34962;
constexpr int                             CUBE_FACE_COUNT              = 6;
constexpr float                           DEFAULT_HANDLE_EXTENT        = .009f;
constexpr float                           NORMAL_LENGTH_EPSILON        = 1e-10f;
constexpr int                             RING_MAJOR_SEGMENTS          = 48;
constexpr int                             RING_MINOR_SEGMENTS          = 8;
constexpr float                           RING_MAJOR_RADIUS            = .042f;
constexpr float                           RING_MINOR_RADIUS            = .0035f;
constexpr int                             ARROW_SEGMENT_COUNT          = 5;
constexpr int                             ARROW_SLICE_COUNT            = 12;
constexpr std::size_t                     TRANSLATION_KEY_COUNT        = 6;
constexpr float                           TRANSLATION_ANIMATION_OFFSET = 20.f;
constexpr int                             ROTATION_MIN_DEGREES         = -180;
constexpr int                             ROTATION_MAX_DEGREES         = 180;
constexpr int                             ROTATION_STEP_DEGREES        = 45;
constexpr double                          DEGREES_PER_TURN             = 360.;
constexpr float                           SCALE_ANIMATION_VALUE        = .25f;
constexpr double                          MOUNT_Y_OFFSET               = .35;
constexpr double                          MOUNT_Z_OFFSET               = 1.2;
constexpr float                           FRAME_PROXY_X_OFFSET         = .065f;
constexpr float                           FRAME_PROXY_Y_OFFSET         = .092f;
constexpr float                           FRAME_PROXY_Z_OFFSET         = -.008f;
constexpr float                           FRAME_PROXY_SHORT_SIZE       = .003f;
constexpr float                           FRAME_PROXY_LONG_SIZE        = .062f;
constexpr float                           FRAME_PROXY_VERTICAL_SIZE    = .095f;
constexpr float                           FRAME_PROXY_DEPTH            = .002f;
constexpr float                           EDIT_SURFACE_WIDTH           = .062f;
constexpr float                           EDIT_SURFACE_HEIGHT          = .09f;
constexpr float                           EDIT_SURFACE_DEPTH           = .00005f;
constexpr std::array<std::string_view, 3> AXIS_NAMES{"X", "Y", "Z"};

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
            bytes_.push_back(static_cast<char>((bits >> (n * BITS_PER_BYTE)) & BYTE_MASK));
         }
      }

      RigModel::Accessor accessor{
        .buffer_view_    = views.size() - 1,
        .component_type_ = GL_FLOAT_COMPONENT_TYPE,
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
               lo = std::min(lo, values.at(n));
               hi = std::max(hi, values.at(n));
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

   /** Returns the mutable child list of an existing node, creating it when absent. */
   std::vector<std::size_t>& Children(std::size_t index) {
      auto& node{model_.nodes_.at(index)};
      if (!node.children_) {
         node.children_ = std::vector<std::size_t>{};
      }
      return node.children_.value();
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
         times.push_back(100.f * static_cast<float>(n) / static_cast<float>(count - 1));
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
     float              hx = DEFAULT_HANDLE_EXTENT,
     float              hy = DEFAULT_HANDLE_EXTENT,
     float              hz = DEFAULT_HANDLE_EXTENT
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

      for (int face{0}; face < CUBE_FACE_COUNT; ++face) {
         for (int index : {0, 1, 2, 0, 2, 3}) {
            auto const& p{corners.at(faces.at(face).at(index))};

            for (int axis{0}; axis < 3; ++axis) {
               positions.push_back(p.at(axis) * (axis == 0 ? hx : axis == 1 ? hy : hz));
               normals.push_back(ns.at(face).at(axis));
            }
         }
      }

      auto pos{Access(positions, 3, true, GL_ARRAY_BUFFER_TARGET)},
        norm{Access(normals, 3, false, GL_ARRAY_BUFFER_TARGET)};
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
      Children(parent).push_back(index);
      return index;
   }

   /**
    * @brief Builds a procedural translation arrow or rotation ring beneath parent.
    *
    * @param parent Parent node index.
    * @param name Mesh and node name.
    * @param axis Local axis (0, 1 or 2).
    * @param ring Whether to build a rotation ring rather than a translation arrow.
    * @param color Material index.
    *
    * @throws std::out_of_range If an internal point or axis index is invalid.
    * @throws std::bad_alloc If geometry storage allocation fails.
    */
   void Gizmo(std::size_t parent, std::string const& name, int axis, bool ring, unsigned color) {
      using Point = std::array<float, 3>;
      std::vector<float> positions{}, normals{};
      auto               triangle{[&](Point a, Point c, Point d) {
         Point u{}, v{}, normal{};

         for (int n{0}; n < 3; ++n) {
            u.at(n) = c.at(n) - a.at(n);
            v.at(n) = d.at(n) - a.at(n);
         }

         normal = {
           u.at(1) * v.at(2) - u.at(2) * v.at(1),
           u.at(2) * v.at(0) - u.at(0) * v.at(2),
           u.at(0) * v.at(1) - u.at(1) * v.at(0)
         };

         float length{std::sqrt(
           normal.at(0) * normal.at(0) + normal.at(1) * normal.at(1) + normal.at(2) * normal.at(2)
         )};
         if (length < NORMAL_LENGTH_EPSILON) {
            return;
         }

         for (auto const& p : {a, c, d}) {
            for (int n{0}; n < 3; ++n) {
               positions.push_back(p.at(n));
               normals.push_back(normal.at(n) / length);
            }
         }
      }};
      auto               point{[axis](float along, float a, float c) {
         Point p{};

         p.at(axis)           = along;
         p.at((axis + 1) % 3) = a;
         p.at((axis + 2) % 3) = c;
         return p;
      }};
      constexpr float    tau{2.f * static_cast<float>(std::numbers::pi)};

      if (ring) {
         // Closed, thick 3D torus in the plane normal to the selected axis.
         auto sample{[&](int major, int minor) {
            float a{tau * static_cast<float>(major) / static_cast<float>(RING_MAJOR_SEGMENTS)};
            float c{tau * static_cast<float>(minor) / static_cast<float>(RING_MINOR_SEGMENTS)};
            float radius{RING_MAJOR_RADIUS + RING_MINOR_RADIUS * std::cos(c)};

            return point(
              RING_MINOR_RADIUS * std::sin(c), radius * std::cos(a), radius * std::sin(a)
            );
         }};

         for (int major{0}; major < RING_MAJOR_SEGMENTS; ++major) {
            for (int minor{0}; minor < RING_MINOR_SEGMENTS; ++minor) {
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

         for (int segment{0}; segment < ARROW_SEGMENT_COUNT; ++segment) {
            for (int slice{0}; slice < ARROW_SLICE_COUNT; ++slice) {
               auto sample{[&](int end, int side) {
                  float a{tau * static_cast<float>(side) / static_cast<float>(ARROW_SLICE_COUNT)};

                  return point(
                    along.at(end), radii.at(end) * std::cos(a), radii.at(end) * std::sin(a)
                  );
               }};
               auto a{sample(segment, slice)}, c{sample(segment, slice + 1)};
               auto d{sample(segment + 1, slice + 1)}, e{sample(segment + 1, slice)};

               triangle(a, c, d);
               triangle(a, d, e);
            }
         }
      }

      auto pos{Access(positions, 3, true, GL_ARRAY_BUFFER_TARGET)},
        norm{Access(normals, 3, false, GL_ARRAY_BUFFER_TARGET)};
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

      node.mesh_ = mesh;
      // Editing controls are centered in front of the tablet, normal mode hides
      // them so the native screen has no extra left-click interception.
      node.translation_ = std::array<double, 3>{
        RigInfo::SCREEN_CENTER_X,
        RigInfo::SCREEN_CENTER_Y,
        RigInfo::SCREEN_SURFACE_Z - RigInfo::GIZMO_SURFACE_CLEARANCE
      };
      Children(parent).push_back(index);
   }
};
}  // namespace

RigModel::Data
RigModel::Build() {
   RigModelBuilder b{};
   auto&           model{b.Model()};
   model.asset_ = {.version_ = "2.0", .generator_ = "VFRNAV procedural transform parent"};
   model.scene_ = 0;
   model.extensions_used_.emplace_back("ASOBO_unique_id");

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

   model.nodes_.at(mount).children_ = std::vector<std::size_t>{native_mount};

   const std::array chain{tx, ty, tz, heading, pitch, bank, scale, mount};

   for (std::size_t n{0}; n + 1 < chain.size(); ++n) {
      model.nodes_.at(chain.at(n)).children_ = std::vector<std::size_t>{chain.at(n + 1)};
   }

   scenes.at(0).nodes_              = {tx};
   model.nodes_.at(ty).translation_ = std::array<double, 3>{0, MOUNT_Y_OFFSET, 0};
   model.nodes_.at(tz).translation_ = std::array<double, 3>{0, 0, MOUNT_Z_OFFSET};
   for (int axis{0}; axis < 3; ++axis) {
      std::vector<float> values{};

      values.resize(TRANSLATION_KEY_COUNT, 0.f);
      // SDK/stock observed attachment X points left; verify raw-glTF sign in sim.
      values.at(axis) = axis == 0 ? TRANSLATION_ANIMATION_OFFSET : -TRANSLATION_ANIMATION_OFFSET;
      values.at(axis + 3) = -values.at(axis);

      std::string key{AXIS_NAMES.at(static_cast<std::size_t>(axis))};

      b.Animate(chain.at(axis), "VFRNAV_ANIM_" + key, "translation", values, 3);
   }

   for (auto const& rotation : std::array<std::pair<std::size_t, std::string>, 3>{
          {{heading, "HEADING"}, {pitch, "PITCH"}, {bank, "BANK"}}
        }) {
      std::vector<float> values{};
      int axis{rotation.second == "PITCH" ? 0 : rotation.second == "HEADING" ? 1 : 2};

      // Intermediate keys avoid the identical-antipodal +/-180 endpoint
      // shortest-path interpolation collapsing a full rotation.
      for (int degrees{ROTATION_MIN_DEGREES}; degrees <= ROTATION_MAX_DEGREES;
           degrees += ROTATION_STEP_DEGREES) {
         double angle{degrees * std::numbers::pi / DEGREES_PER_TURN};

         for (int n{0}; n < 3; ++n) {
            values.push_back(n == axis ? static_cast<float>(std::sin(angle)) : 0.f);
         }

         values.push_back(static_cast<float>(std::cos(angle)));
      }

      b.Animate(rotation.first, "VFRNAV_ANIM_" + rotation.second, "rotation", values, 4);
   }

   b.Animate(
     scale,
     "VFRNAV_ANIM_SCALE",
     "scale",
     {SCALE_ANIMATION_VALUE, SCALE_ANIMATION_VALUE, SCALE_ANIMATION_VALUE, 3, 3, 3},
     3
   );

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
   model.extensions_used_.emplace_back("ASOBO_material_invisible");
   // Original narrow frame perimeter, not a screen overlay. Right-only
   // MouseRects are a runtime probe: native left-input arbitration is unverified.
   for (int side{0}; side < 4; ++side) {
      auto name{"VFRNAV_FRAME_PROXY_" + std::to_string(side)};
      bool vertical{side < 2};

      b.Box(
        mount,
        name,
        static_cast<float>(RigInfo::SCREEN_CENTER_X)
          + (vertical ? (side == 0 ? -FRAME_PROXY_X_OFFSET : FRAME_PROXY_X_OFFSET) : 0),
        static_cast<float>(RigInfo::SCREEN_CENTER_Y)
          + (vertical ? 0 : (side == 2 ? -FRAME_PROXY_Y_OFFSET : FRAME_PROXY_Y_OFFSET)),
        FRAME_PROXY_Z_OFFSET,
        static_cast<unsigned>(proxy_material),
        vertical ? FRAME_PROXY_SHORT_SIZE : FRAME_PROXY_LONG_SIZE,
        vertical ? FRAME_PROXY_VERTICAL_SIZE : FRAME_PROXY_SHORT_SIZE,
        FRAME_PROXY_DEPTH
      );
   }

   auto shield{b.Node("VFRNAV_EDIT_INPUT_SHIELD")};

   b.Children(mount).push_back(shield);
   model.nodes_.at(shield).scale_ = std::array<double, 3>{0, 0, 0};
   b.Animate(shield, "VFRNAV_ANIM_EDIT_TABLET", "scale", {0, 0, 0, 1, 1, 1}, 3);
   // Invisible input surface only; the installed stock model supplies the body.
   b.Box(
     shield,
     "VFRNAV_EDIT_INPUT_SURFACE",
     static_cast<float>(RigInfo::SCREEN_CENTER_X),
     static_cast<float>(RigInfo::SCREEN_CENTER_Y),
     static_cast<float>(RigInfo::SCREEN_SURFACE_Z - RigInfo::GIZMO_SURFACE_CLEARANCE / 2),
     static_cast<unsigned>(proxy_material),
     EDIT_SURFACE_WIDTH,
     EDIT_SURFACE_HEIGHT,
     EDIT_SURFACE_DEPTH
   );
   for (int mode{1}; mode <= 3; ++mode) {
      auto group_name{"VFRNAV_MODE_" + std::to_string(mode)};
      auto group{b.Node(group_name)};

      // Keep handle sizes and pick volumes independent of tablet resizing.
      b.Children(bank).push_back(group);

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
