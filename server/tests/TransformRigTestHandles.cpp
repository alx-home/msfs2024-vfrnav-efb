/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright (c) 2026 Alexandre GARCIN
 */

#include "TransformRigTestSupport.h"

namespace transform_rig_test {

void CheckMoveAxes(std::string const& math, int axis);
void CheckMoveShift(std::string const& math);

std::string
MoveMath(std::string const& callback, int axis) {
   auto const start{callback.find(
     axis == 0 ? "(M:RelativeX) (O:VFRNAV_MOUSE_START) -" : "(M:RelativeY) (O:VFRNAV_MOUSE_START) -"
   )};
   auto const end{callback.find("l1 (L:VFRNAV_EFB_X", start)};
   REQUIRE((start != std::string::npos && end != std::string::npos && end > start));
   return callback.substr(start, end - start);
}

void
CheckMoveNodeLink(RigContext const& ctx, std::size_t move_group, std::size_t bank_node) {
   auto const& nodes{ctx.model_.nodes_};
   INFO("Missing local move hierarchy");
   REQUIRE((move_group < nodes.size() && bank_node < nodes.size()));
   bool local{false};
   for (auto const child : Required(nodes.at(bank_node).children_)) {
      local |= Number(child) == move_group;
   }
   INFO("Move arrows must inherit the same full rotation as the tablet");
   REQUIRE((local));
}

void
CheckMoveInputGuards(std::string const& callback, int axis) {
   INFO("Local movement must guard captured rotations and positions");
   REQUIRE((callback.find("(O:VFRNAV_START_HEADING) abs 180 &lt;= and if{") != std::string::npos));
   INFO("Local movement must retain finite bounded conservative mouse input");
   REQUIRE(
     (callback.find(axis == 0 ? "(M:RelativeX) abs 1 &lt;=" : "(M:RelativeY) abs 1 &lt;=")
        != std::string::npos
      && callback.find("<DragMode>Default</DragMode>") != std::string::npos
      && callback.find("DragPercent") == std::string::npos)
   );
}

void
CheckMoveHierarchy(
  RigContext const&   ctx,
  ModelSummary const& summary,
  std::size_t         node_index,
  int                 axis,
  std::string const&  callback
) {
   auto const& nodes{ctx.model_.nodes_};
   auto        math{MoveMath(callback, axis)};
   INFO("Move handle detached");
   REQUIRE((summary.parents_.at(node_index) == 1));
   std::size_t move_group{nodes.size()}, bank_node{nodes.size()};
   for (std::size_t n{0}; n < nodes.size(); ++n) {
      if (nodes.at(n).name_ == "VFRNAV_MODE_1") {
         move_group = n;
      }
      if (nodes.at(n).name_ == "VFRNAV_BANK") {
         bank_node = n;
      }
   }
   CheckMoveNodeLink(ctx, move_group, bank_node);
   CheckMoveAxes(math, axis);
   CheckMoveShift(math);
   CheckMoveInputGuards(callback, axis);
}

void
CheckMoveAxes(std::string const& math, int axis) {
   for (auto angles :
        std::array<std::array<double, 3>, 4>{{{0, 0, 0}, {90, 0, 0}, {90, 45, 0}, {37, -24, 63}}}) {
      double h{angles.at(0) * std::acos(-1.) / DEGREES_PER_RADIAN},
        p{angles.at(1) * std::acos(-1.) / DEGREES_PER_RADIAN},
        b{angles.at(2) * std::acos(-1.) / DEGREES_PER_RADIAN};
      std::array<double, 3> v{};
      v.at(static_cast<std::size_t>(axis)) = axis == 0 ? -ROTATE_MOVE_GAIN : ROTATE_MOVE_GAIN;
      auto x{v.at(0) * std::cos(b) - v.at(1) * std::sin(b)},
        y{v.at(0) * std::sin(b) + v.at(1) * std::cos(b)}, z{v.at(2)};
      auto yy{y * std::cos(p) - z * std::sin(p)}, zz{y * std::sin(p) + z * std::cos(p)};
      std::array<double, 3> expected{
        -x * std::cos(h) - zz * std::sin(h),
        DEFAULT_ANCHOR_Y + yy,
        DEFAULT_ANCHOR_Z + zz * std::cos(h) - x * std::sin(h)
      };
      for (int repeat{0}; repeat < REPEAT_COUNT; ++repeat) {
         auto actual{Move(math, MOUSE_STEP, angles.at(0), angles.at(1), angles.at(2))};
         for (std::size_t c{0}; c < 3; ++c) {
            INFO("Local axis movement does not match glTF rotation chain");
            REQUIRE((std::abs(actual.at(c) - expected.at(c)) < TINY_EPSILON));
         }
      }
   }
}

void
CheckMoveShift(std::string const& math) {
   INFO("Anchor return must restore pose");
   REQUIRE(
     (Move(math, 0, 90, 45, 12) == std::array<double, 3>{0, DEFAULT_ANCHOR_Y, DEFAULT_ANCHOR_Z})
   );
   std::array<double, 3> initial{0, DEFAULT_ANCHOR_Y, DEFAULT_ANCHOR_Z};
   auto                  normal{Move(math, MOUSE_STEP, TEST_HEADING, TEST_PITCH, TEST_BANK)};
   auto shifted{Move(math, MOUSE_STEP, TEST_HEADING, TEST_PITCH, TEST_BANK, 0, true)};
   auto transition{
     Move(math, MOUSE_STEP, TEST_HEADING, TEST_PITCH, TEST_BANK, MOUSE_STEP, true, normal)
   };
   auto accelerated{
     Move(math, MOUSE_ACCELERATED, TEST_HEADING, TEST_PITCH, TEST_BANK, MOUSE_STEP, true, normal)
   };
   auto released{Move(
     math,
     MOUSE_ACCELERATED,
     TEST_HEADING,
     TEST_PITCH,
     TEST_BANK,
     MOUSE_ACCELERATED,
     false,
     accelerated
   )};
   auto resumed{Move(
     math,
     MOUSE_RELEASED,
     TEST_HEADING,
     TEST_PITCH,
     TEST_BANK,
     MOUSE_ACCELERATED,
     false,
     accelerated
   )};
   for (std::size_t c{0}; c < 3; ++c) {
      INFO("Shift local move gain must be 4x");
      REQUIRE(
        (std::abs(shifted.at(c) - initial.at(c) - SHIFT_GAIN * (normal.at(c) - initial.at(c)))
         < TINY_EPSILON)
      );
      INFO("Local move jumps on Shift transition");
      REQUIRE(
        (std::abs(transition.at(c) - normal.at(c)) < TINY_EPSILON
         && std::abs(released.at(c) - accelerated.at(c)) < TINY_EPSILON)
      );
      INFO("Local move resumed gain or anchor incorrect");
      REQUIRE(
        (std::abs(accelerated.at(c) - normal.at(c) - SHIFT_GAIN * (normal.at(c) - initial.at(c)))
           < TINY_EPSILON
         && std::abs(resumed.at(c) - accelerated.at(c) - (normal.at(c) - initial.at(c)))
              < TINY_EPSILON)
      );
   }
   for (int repeat{0}; repeat < REPEAT_COUNT; ++repeat) {
      INFO("Shift local move drifts");
      REQUIRE((
        Move(math, MOUSE_ACCELERATED, TEST_HEADING, TEST_PITCH, TEST_BANK, MOUSE_STEP, true, normal)
        == accelerated
      ));
   }
}

void
CheckMoveHandle(
  RigContext const&   ctx,
  ModelSummary const& summary,
  std::size_t         node_index,
  int                 axis,
  std::string const&  callback
) {
   CheckMoveHierarchy(ctx, summary, node_index, axis, callback);
}

void
CheckDragStatic(
  std::string const& callback,
  int                mode,
  std::string const& code,
  std::string const& expected_input
) {
   INFO("Wrong live-feedback mouse-axis mapping");
   REQUIRE((code.starts_with("(O:VFRNAV_DRAG_START) " + expected_input + " ")));
   INFO("Failed live trajectory must not remain active");
   REQUIRE(
     (callback.find("<DragMode>Default</DragMode><DragScalar>1</DragScalar>") != std::string::npos
      && callback.find("DragPercent") == std::string::npos)
   );
   INFO("Reject nonfinite or excessive drag input before pose arithmetic");
   REQUIRE(
     (callback.find(
        expected_input
        + " abs 1 &lt;= (O:VFRNAV_MOUSE_START) abs 1 &lt;= and (O:VFRNAV_DRAG_START) "
          "abs "
        + std::string(
          mode == 1   ? "20"
          : mode == 2 ? "180"
                      : "3"
        )
        + " &lt;= and if{ "
      )
      != std::string::npos)
   );
   INFO("Hidden drag must not edit pose");
   REQUIRE((callback.find("(L:VFRNAV_EFB_HIDDEN, Number) !") != std::string::npos));
   INFO("Missing grasp/release");
   REQUIRE(
     (callback.find("<Cursor>Grab</Cursor>") != std::string::npos
      && callback.find("'LeftRelease'") != std::string::npos)
   );
}

void
CheckDragShift(std::string const& code, double speed, double initial, double expected) {
   auto normal{Evaluate(code, initial, MOUSE_STEP)};
   auto fast{Evaluate(code, initial, MOUSE_STEP, 0, true)};
   INFO("Shift gain must be 4x for rotation/resize");
   REQUIRE((std::abs(fast - initial - SHIFT_GAIN * (normal - initial)) < ANGLE_EPSILON));
   INFO("Shift press must not jump");
   REQUIRE(
     (std::abs(Evaluate(code, normal, MOUSE_STEP, MOUSE_STEP, true) - normal) < ANGLE_EPSILON)
   );
   auto accelerated{Evaluate(code, normal, MOUSE_ACCELERATED, MOUSE_STEP, true)};
   INFO("Accelerated segment delta incorrect");
   REQUIRE((std::abs(accelerated - normal - MOUSE_STEP * speed * SHIFT_GAIN) < ANGLE_EPSILON));
   INFO("Shift release must not jump");
   REQUIRE(
     (std::abs(
        Evaluate(code, accelerated, MOUSE_ACCELERATED, MOUSE_ACCELERATED, false) - accelerated
      )
      < ANGLE_EPSILON)
   );
   INFO("Normal gain must resume after Shift release");
   REQUIRE(
     (std::abs(
        Evaluate(code, accelerated, MOUSE_RELEASED, MOUSE_ACCELERATED, false) - accelerated
        - MOUSE_STEP * speed
      )
      < ANGLE_EPSILON)
   );
   for (int repeat{0}; repeat < REPEAT_COUNT; ++repeat) {
      INFO("Stationary mouse drifts");
      REQUIRE((std::abs(Evaluate(code, initial, MOUSE_STEP) - expected) < ANGLE_EPSILON));
   }
   INFO("Anchor return does not restore pose");
   REQUIRE((Evaluate(code, initial, 0) == initial));
}

void
CheckDragBounds(std::string const& code, int mode, double initial, double bound) {
   auto accepts{[&](double mouse, double start) {
      return std::abs(mouse) <= 1 && std::abs(start) <= bound;
   }};
   for (double invalid :
        {std::numeric_limits<double>::quiet_NaN(),
         std::numeric_limits<double>::infinity(),
         -std::numeric_limits<double>::infinity(),
         1.01,
         -1.01}) {
      INFO("Invalid mouse input passed finite/range guard");
      REQUIRE((!accepts(invalid, initial)));
   }
   for (double invalid :
        {std::numeric_limits<double>::quiet_NaN(),
         std::numeric_limits<double>::infinity(),
         -std::numeric_limits<double>::infinity(),
         bound + 1}) {
      INFO("Invalid anchor passed finite/range guard");
      REQUIRE((!accepts(MOUSE_STEP, invalid)));
   }
   if (mode == 1) {
      INFO("Move reverse displacement must be four centimetres");
      REQUIRE(
        (std::abs(Evaluate(code, initial, -MOUSE_STEP) - (initial - ROTATE_MOVE_GAIN))
         < ANGLE_EPSILON)
      );
      INFO("Move displacement escaped public bounds");
      REQUIRE((Evaluate(code, 100, MOUSE_STEP) == 20 && Evaluate(code, -100, -MOUSE_STEP) == -20));
   }
}

void
CheckDragHandle(std::string const& callback, int mode, int axis) {
   auto        begin{callback.find(DRAG_START_PREFIX) + DRAG_START_TOKEN_LENGTH};
   auto        code{callback.substr(begin, callback.find(" s0", begin) - begin)};
   std::string expected_input{
     mode == 1   ? std::string_view{axis == 0 ? "(M:RelativeX)" : "(M:RelativeY)"}
     : mode == 2 ? std::string_view{axis == 0 ? "(M:RelativeY)" : "(M:RelativeX)"}
                 : std::string_view{"(M:RelativeX)"}
   };
   CheckDragStatic(callback, mode, code, expected_input);
   double speed{mode == 1 ? NORMAL_SPEED : mode == 2 ? ROTATE_SPEED : SCALE_SPEED};
   double initial{mode == 2 ? 0. : 1.}, expected{initial + MOUSE_STEP * speed};
   INFO("Wrong measured press-anchor delta");
   REQUIRE((std::abs(Evaluate(code, initial, MOUSE_STEP) - expected) < ANGLE_EPSILON));
   CheckDragShift(code, speed, initial, expected);
   double bound{mode == 1 ? DRAG_MOVE_LIMIT : mode == 2 ? ROTATE_SPEED : DRAG_SCALE_LIMIT};
   CheckDragBounds(code, mode, initial, bound);
}

}  // namespace transform_rig_test
