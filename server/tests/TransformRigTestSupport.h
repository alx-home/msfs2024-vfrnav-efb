/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright (c) 2026 Alexandre GARCIN
 */

#pragma once

#include "../Tablet/FleetError.h"
#include "../Tablet/Rig/RigModel.h"
#include "../Tablet/TransformRig.h"

#include <catch2/catch_session.hpp>
#include <catch2/catch_test_macros.hpp>
#include <catch2/matchers/catch_matchers_exception.hpp>
#include <json/json.inl>

#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <exception>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <limits>
#include <map>
#include <optional>
#include <regex>
#include <set>
#include <span>
#include <sstream>
#include <stdexcept>
#include <string_view>
#include <vector>

namespace transform_rig_test {

namespace fs = std::filesystem;

/** @brief Prefix of an RPN token encoding the greater-than operator after XML escaping. */
inline constexpr std::string_view COMPARISON_GT_PREFIX{"(&gt;"};
/** @brief Default vertical mouse anchor used when a movement omits an anchor. */
inline constexpr double DEFAULT_ANCHOR_Y{.35};
/** @brief Default depth mouse anchor used when a movement omits an anchor. */
inline constexpr double DEFAULT_ANCHOR_Z{1.2};
/** @brief Number of transform registers exposed by the rig local variables. */
inline constexpr std::size_t TRANSFORM_REGISTER_COUNT{50};
/** @brief Degrees per half turn, used to convert between radians and degrees. */
inline constexpr double DEGREES_PER_RADIAN{180};
/** @brief Simulated mouse delta representing one normal movement step. */
inline constexpr double MOUSE_STEP{.1};
/** @brief Initial mouse anchor value exposed by the rig. */
inline constexpr double MOUSE_DEFAULT_ANCHOR{.1};
/** @brief Mouse delta triggering accelerated pointer movement. */
inline constexpr double MOUSE_ACCELERATED{.2};
/** @brief Mouse delta reported when the pointer is released. */
inline constexpr double MOUSE_RELEASED{.3};
/** @brief Transform register index holding the heading angle. */
inline constexpr std::size_t HEADING_REGISTER{31};
/** @brief Transform register index holding the pitch angle. */
inline constexpr std::size_t PITCH_REGISTER{30};
/** @brief Transform register index holding the bank angle. */
inline constexpr std::size_t BANK_REGISTER{32};
/** @brief Tolerance for comparing angles and mapped animation values. */
inline constexpr double ANGLE_EPSILON{1e-8};
/** @brief Tight tolerance for incremental movement comparisons. */
inline constexpr double TINY_EPSILON{1e-10};
/** @brief Tolerance for comparing resting pose transforms. */
inline constexpr double POSE_EPSILON{1e-12};
/** @brief Tolerance for verifying unit quaternion norm. */
inline constexpr double QUATERNION_NORM_EPSILON{1e-6};
/** @brief Minimum dot product required between consecutive rotation keys. */
inline constexpr double MIN_QUATERNION_DOT{.9};
/** @brief Minimum scale expected on the uniform resize animation. */
inline constexpr float RESIZE_MIN_SCALE{.25f};
/** @brief XML tag opening embedded RPN code blocks. */
inline constexpr std::string_view CODE_TAG{"<Code>"};
/** @brief Minimum rotation value accepted by pose mapping. */
inline constexpr double POSE_ROTATION_MIN{-180.};
/** @brief Maximum rotation value accepted by pose mapping. */
inline constexpr double POSE_ROTATION_MAX{180.};
/** @brief Minimum position value accepted by pose mapping. */
inline constexpr double POSE_POSITION_MIN{-20.};
/** @brief Maximum position value accepted by pose mapping. */
inline constexpr double POSE_POSITION_MAX{20.};
/** @brief Minimum scale value accepted by pose mapping. */
inline constexpr double POSE_SCALE_MIN{.25};
/** @brief Maximum scale value accepted by pose mapping. */
inline constexpr double POSE_SCALE_MAX{3.};
/** @brief Expected horizontal extent of the click proxy bound. */
inline constexpr double PROXY_BOUND_X{.062};
/** @brief Expected vertical extent of the click proxy bound. */
inline constexpr double PROXY_BOUND_Y{.09};
/** @brief Number of visibility actions exercised by the behavior checks. */
inline constexpr std::size_t VISIBILITY_ACTION_COUNT{16};
/** @brief Number of simulated frames used for visibility checks. */
inline constexpr unsigned VISIBILITY_FRAMES{60};
/** @brief Length of the Set tag prefix before embedded code. */
inline constexpr std::size_t SET_TAG_PREFIX_LEN{5};
/** @brief Length of the sentinel branch prefix in generated RPN code. */
inline constexpr std::size_t SENTINEL_BRANCH_PREFIX_LEN{13};
/** @brief Number of trigger presses simulated by the trigger checks. */
inline constexpr std::size_t TRIGGER_PRESS_COUNT{8};
/** @brief RPN prefix identifying a local variable write token. */
inline constexpr std::string_view TRIGGER_WRITE_PREFIX{"(&gt;L:"};
/** @brief Argument count of the legacy test invocation. */
inline constexpr std::size_t LEGACY_ARG_COUNT{3};
/** @brief Maximum expected screen X coordinate. */
inline constexpr double SCREEN_MAX_X{.059906091541051865};
/** @brief Minimum expected screen X coordinate. */
inline constexpr double SCREEN_MIN_X{-.060125693678855896};
/** @brief Minimum expected screen Y coordinate. */
inline constexpr double SCREEN_MIN_Y{-.08903692662715912};
/** @brief Maximum expected screen Y coordinate. */
inline constexpr double SCREEN_MAX_Y{.08903694152832031};
/** @brief Minimum expected screen Z depth. */
inline constexpr double SCREEN_MIN_Z{-.006342912558466196};
/** @brief Maximum expected screen Z depth. */
inline constexpr double SCREEN_MAX_Z{.0063429116271436214};
/** @brief Number of bits in one accessor byte. */
inline constexpr int BITS_PER_BYTE{8};
/** @brief Byte width of a decoded accessor element. */
inline constexpr std::size_t BITS_BUFFER_SIZE{4};
/** @brief Number of float components per quaternion key. */
inline constexpr std::size_t QUATERNION_STRIDE{4};
/** @brief Rotation gain applied per mouse movement unit. */
inline constexpr double ROTATE_MOVE_GAIN{.04};
/** @brief Number of repeated movement iterations in drag checks. */
inline constexpr int REPEAT_COUNT{20};
/** @brief Drag speed for normal movement mode. */
inline constexpr double NORMAL_SPEED{.4};
/** @brief Drag speed for scale mode. */
inline constexpr double SCALE_SPEED{2.};
/** @brief Maximum rotation value and drag speed for rotation mode. */
inline constexpr double ROTATE_SPEED{180.};
/** @brief Multiplier applied when the shift modifier is active. */
inline constexpr double SHIFT_GAIN{4.};
/** @brief Generated RPN fragment marking the drag start handler. */
inline constexpr std::string_view DRAG_START_PREFIX{" &lt;= and if{ (O:VFRNAV_DRAG_START) "};
/** @brief Offset length locating the drag start token in a callback. */
inline constexpr std::size_t DRAG_START_TOKEN_LENGTH{15};
/** @brief Maximum translation offset allowed during drag movement. */
inline constexpr double DRAG_MOVE_LIMIT{20.};
/** @brief Maximum scale delta allowed during drag scaling. */
inline constexpr double DRAG_SCALE_LIMIT{3.};
/** @brief Heading angle used by handle movement tests. */
inline constexpr double TEST_HEADING{37};
/** @brief Pitch angle used by handle movement tests. */
inline constexpr double TEST_PITCH{-24};
/** @brief Bank angle used by handle movement tests. */
inline constexpr double TEST_BANK{63};
/** @brief Number of floats in a triangle with three components per vertex. */
inline constexpr std::size_t TRIANGLE_VERTEX_FLOATS{9};
/** @brief Number of floats per vertex. */
inline constexpr std::size_t TRIANGLE_STRIDE{3};
/** @brief Offset of the third vertex within a packed triangle. */
inline constexpr std::size_t TRIANGLE_THIRD_VERTEX_OFFSET{6};

/** @brief 3x3 rotation matrix used to verify rig orientation. */
using Matrix = std::array<std::array<double, 3>, 3>;
/** @brief Transform register bank exposed by the rig local variables. */
using TransformRegisters = std::array<double, TRANSFORM_REGISTER_COUNT>;

/** @brief Paths and generated artifacts loaded for a rig test run. */
struct RigContext {
   /** @brief Temporary rig root directory. */
   fs::path root_;
   /** @brief Generated rig attachment directory. */
   fs::path attachment_;
   /** @brief Captured generated output directory. */
   fs::path output_;
   /** @brief Serialized glTF model text. */
   std::string model_text_;
   /** @brief Parsed generated rig document. */
   tablet::RigModel::Document model_;
   /** @brief Generated model XML text. */
   std::string xml_;
   /** @brief Raw generated binary asset contents. */
   std::string bytes_;
   /** @brief Scheduled XML asset contents. */
   std::string scheduled_xml_;
   /** @brief Generated attachment configuration. */
   std::string cfg_;
   /** @brief Generated edit-mode model contents. */
   std::string edit_model_;
   /** @brief Generated action database contents. */
   std::string actions_;
   /** @brief Generated localization contents. */
   std::string localization_;
   /** @brief Generated keyboard localization contents. */
   std::string keyboard_;
};

/** @brief Summary of generated model nodes collected while checking basics. */
struct ModelSummary {
   /** @brief Names of the nodes in the generated model. */
   std::set<std::string> names_;
   /** @brief Parent index for each generated node. */
   std::vector<unsigned> parents_;
   /** @brief Index of the tablet mount node. */
   std::size_t mount_{};
};

/** Reads a generated asset without newline translation. */
std::string Read(fs::path const& path);

/** Returns a present optional value or fails the current test. */
template <class T>
T const&
Required(std::optional<T> const& value) {
   REQUIRE(value.has_value());
   return *value;
}

template <class T>
T&
Required(std::optional<T>& value) {
   REQUIRE(value.has_value());
   return *value;
}

template <class T>
T
Required(std::optional<T>&& value) {
   REQUIRE(value.has_value());
   return std::move(value).value();
}

inline std::size_t
Number(std::size_t value) {
   return value;
}

/** @brief Computes the rig orientation matrix from heading, pitch, and bank angles. */
Matrix RigOrientation(std::array<double, 3> angles);
/** @brief Verifies a single rotation result against its axis and delta. */
void CheckRotationResult(
  Matrix const&                start,
  std::array<double, 3> const& result,
  int                          axis,
  double                       delta,
  bool                         fast
);
/** @brief Runs rotation tests for the given callback and axis. */
void TestRotation(std::string const& callback, int axis);

/** @brief Applies a visibility code update to the simulated variables. */
void VisibilityUpdate(std::string const& code, std::map<std::string, double>& vars);
/** @brief Evaluates an RPN callback expression for the given input state. */
double
Evaluate(std::string code, double start, double mouse, double mouseAnchor = 0, bool fast = false);
/** @brief Computes the resulting orientation after a mouse movement. */
std::array<double, 3> Move(
  std::string const&    code,
  double                mouse,
  double                heading,
  double                pitch,
  double                bank,
  double                mouseAnchor = 0,
  bool                  fast        = false,
  std::array<double, 3> anchor      = {0, DEFAULT_ANCHOR_Y, DEFAULT_ANCHOR_Z}
);
/** @brief Evaluates a transform callback into its register bank. */
TransformRegisters Transform(std::string const& code, std::map<std::string, double> const& vars);

/** @brief Generates and loads the rig context from the given root. */
RigContext LoadContext(fs::path const& root);
/** @brief Verifies basic model structure and returns a summary. */
ModelSummary CheckModelBasics(RigContext const& ctx);
/** @brief Reads the floats of a glTF accessor by index. */
std::vector<float> ReadAccessorFloats(RigContext const& ctx, std::size_t index);
/** @brief Verifies generated pose and tablet-swap animations. */
void CheckAnimations(RigContext const& ctx);
/** @brief Checks that all expected named nodes are present. */
void CheckModelNames(RigContext const& ctx, ModelSummary const& summary);
/** @brief Verifies generated mesh geometry and normals. */
void CheckMeshes(RigContext const& ctx);
/** @brief Checks interaction nodes against the model summary. */
void CheckInteractionNodes(RigContext const& ctx, ModelSummary const& summary);

/** @brief Verifies a move handle binding for the given node and axis. */
void CheckMoveHandle(
  RigContext const&   ctx,
  ModelSummary const& summary,
  std::size_t         node_index,
  int                 axis,
  std::string const&  callback
);
/** @brief Verifies a drag handle callback for the given mode and axis. */
void CheckDragHandle(std::string const& callback, int mode, int axis);

/** @brief Verifies update logic and localization entries. */
void CheckUpdateAndLocalization(RigContext const& ctx);
/** @brief Verifies keyboard bindings and attachment configuration. */
void CheckKeyboardAndAttachment(RigContext const& ctx);
/** @brief Verifies visibility toggling behavior. */
void CheckVisibilityBehavior(RigContext const& ctx);
/** @brief Verifies trigger sequence behavior. */
void CheckTriggerBehavior(RigContext const& ctx);
/** @brief Verifies initial pose values. */
void CheckPoseInitBehavior(RigContext const& ctx);
/** @brief Verifies alternate rig roots and path traversal rejection. */
void CheckAlternateRootAndTraversal(RigContext const& ctx);

/** Runs the generated-rig regression checks. */
void Run();

}  // namespace transform_rig_test
