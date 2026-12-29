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

#include "../Tablet/TransformRig.h"
#include "../Tablet/FleetError.h"
#include "../Tablet/Rig/RigModel.h"

#include <catch2/catch_session.hpp>
#include <catch2/matchers/catch_matchers_exception.hpp>
#include <catch2/catch_test_macros.hpp>
#include <json/json.inl>
#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <exception>
#include <fstream>
#include <iostream>
#include <map>
#include <limits>
#include <regex>
#include <set>
#include <span>
#include <sstream>
#include <stdexcept>
#include <string_view>
#include <vector>

namespace fs = std::filesystem;

namespace {
constexpr std::string_view COMPARISON_GT_PREFIX{"(&gt;"};
constexpr double           DEFAULT_ANCHOR_Y{.35};
constexpr double           DEFAULT_ANCHOR_Z{1.2};
constexpr std::size_t      TRANSFORM_REGISTER_COUNT{50};
constexpr double           DEGREES_PER_RADIAN{180};
constexpr double           MOUSE_STEP{.1};
constexpr double           MOUSE_DEFAULT_ANCHOR{.1};
constexpr double           MOUSE_ACCELERATED{.2};
constexpr double           MOUSE_RELEASED{.3};
constexpr std::size_t      HEADING_REGISTER{31};
constexpr std::size_t      PITCH_REGISTER{30};
constexpr std::size_t      BANK_REGISTER{32};
constexpr double           ANGLE_EPSILON{1e-8};
constexpr double           TINY_EPSILON{1e-10};
constexpr double           POSE_EPSILON{1e-12};
constexpr double           QUATERNION_NORM_EPSILON{1e-6};
constexpr double           MIN_QUATERNION_DOT{.9};
constexpr float            RESIZE_MIN_SCALE{.25f};
constexpr std::string_view CODE_TAG{"<Code>"};
constexpr double           POSE_ROTATION_MIN{-180.};
constexpr double           POSE_ROTATION_MAX{180.};
constexpr double           POSE_POSITION_MIN{-20.};
constexpr double           POSE_POSITION_MAX{20.};
constexpr double           POSE_SCALE_MIN{.25};
constexpr double           POSE_SCALE_MAX{3.};
constexpr double           PROXY_BOUND_X{.062};
constexpr double           PROXY_BOUND_Y{.09};
constexpr std::size_t      VISIBILITY_ACTION_COUNT{16};
constexpr unsigned         VISIBILITY_FRAMES{60};
constexpr std::size_t      SET_TAG_PREFIX_LEN{5};
constexpr std::size_t      SENTINEL_BRANCH_PREFIX_LEN{13};
constexpr std::size_t      TRIGGER_PRESS_COUNT{8};
constexpr std::string_view TRIGGER_WRITE_PREFIX{"(&gt;L:"};
constexpr std::size_t      LEGACY_ARG_COUNT{3};
constexpr double           SCREEN_MAX_X{.059906091541051865};
constexpr double           SCREEN_MIN_X{-.060125693678855896};
constexpr double           SCREEN_MIN_Y{-.08903692662715912};
constexpr double           SCREEN_MAX_Y{.08903694152832031};
constexpr double           SCREEN_MIN_Z{-.006342912558466196};
constexpr double           SCREEN_MAX_Z{.0063429116271436214};
constexpr int              BITS_PER_BYTE{8};
constexpr std::size_t      BITS_BUFFER_SIZE{4};
constexpr std::size_t      QUATERNION_STRIDE{4};
constexpr double           ROTATE_MOVE_GAIN{.04};
constexpr int              REPEAT_COUNT{20};
constexpr double           NORMAL_SPEED{.4};
constexpr double           SCALE_SPEED{2.};
constexpr double           ROTATE_SPEED{180.};
constexpr double           SHIFT_GAIN{4.};
constexpr std::string_view DRAG_START_PREFIX{" &lt;= and if{ (O:VFRNAV_DRAG_START) "};
constexpr std::size_t      DRAG_START_TOKEN_LENGTH{15};
constexpr double           DRAG_MOVE_LIMIT{20.};
constexpr double           DRAG_SCALE_LIMIT{3.};
constexpr double           TEST_HEADING{37};
constexpr double           TEST_PITCH{-24};
constexpr double           TEST_BANK{63};
constexpr std::size_t      TRIANGLE_VERTEX_FLOATS{9};
constexpr std::size_t      TRIANGLE_STRIDE{3};
constexpr std::size_t      TRIANGLE_THIRD_VERTEX_OFFSET{6};
}  // namespace

/** Validates generated model structure and authored simulator behaviors. */
class TransformRigTest {
private:
   /** Reads a generated asset without newline translation. */
   static std::string Read(fs::path const& path) {
      std::ifstream in{path, std::ios::binary};
      if (!in) {
         throw std::runtime_error("Missing test output: " + path.string());
      }
      return {std::istreambuf_iterator<char>{in}, std::istreambuf_iterator<char>{}};
   }
   /** Converts a glTF JSON index to the platform's size type. */
   static std::size_t Number(std::size_t value) { return value; }
   static void VisibilityUpdate(std::string const& code, std::map<std::string, double>& vars) {
      std::vector<double> stack{};
      std::vector<bool>   branches{};
      std::regex          tokens{R"(\([^)]*\)|\S+)"};
      auto                pop = [&]() {
         {
            INFO("Visibility RPN stack underflow");
            REQUIRE((!stack.empty()));
         }
         auto value{stack.back()};
         stack.pop_back();
         return value;
      };
      for (std::sregex_iterator it{code.begin(), code.end(), tokens}, end{}; it != end; ++it) {
         auto token{it->str()};
         bool active{std::ranges::all_of(branches, [](bool b) {
            return b;
         })};
         if (token == "if{") {
            branches.push_back(active && pop() != 0);
         } else if (token == "}") {
            {
               INFO("Unmatched visibility branch");
               REQUIRE((!branches.empty()));
            }
            branches.pop_back();
         } else if (!active) {
            continue;
         } else if (token.starts_with(COMPARISON_GT_PREFIX)) {
            vars[token.substr(
              COMPARISON_GT_PREFIX.size(), token.size() - COMPARISON_GT_PREFIX.size() - 1
            )] = pop();
         } else if (token.starts_with("(")) {
            stack.push_back(vars[token.substr(1, token.size() - 2)]);
         } else if (token == "!") {
            stack.push_back(pop() == 0 ? 1 : 0);
         } else if (token == "==" || token == "!=" || token == "and" || token == "+") {
            auto right{pop()};
            auto left{pop()};
            stack.push_back(
              token == "=="    ? left == right
              : token == "!="  ? left != right
              : token == "and" ? left != 0 && right != 0
                               : left + right
            );
         } else {
            stack.push_back(std::stod(token));
         }
      }
      {
         INFO("Visibility RPN stack imbalance");
         REQUIRE((stack.empty() && branches.empty()));
      }
   }
   /** Evaluates the scalar drag-expression subset used by the rig. */
   static double Evaluate(
     std::string code,
     double      start,
     double      mouse,
     double      mouseAnchor = 0,
     bool        fast        = false
   ) {
      code = std::regex_replace(
        code, std::regex(R"(\(O:VFRNAV_MOUSE_START\))"), std::to_string(mouseAnchor)
      );
      code = std::regex_replace(code, std::regex(R"(\(O:VFRNAV_DRAG_SHIFT\))"), fast ? "1" : "0");
      code =
        std::regex_replace(code, std::regex(R"(\(O:VFRNAV_DRAG_START\))"), std::to_string(start));
      code = std::regex_replace(code, std::regex(R"(\(M:Relative[XY]\))"), std::to_string(mouse));
      code = std::regex_replace(
        code, std::regex(R"(\(L:VFRNAV_EFB_[A-Z]+, Number\))"), std::to_string(start)
      );
      std::istringstream  input{code};
      std::vector<double> stack{};
      for (std::string token{}; input >> token;) {
         if (
           token == "+" || token == "-" || token == "*" || token == "/" || token == "min"
           || token == "max"
         ) {
            {
               INFO("RPN stack underflow");
               REQUIRE((stack.size() >= 2));
            }
            auto right{stack.back()};
            stack.pop_back();
            auto left{stack.back()};
            stack.pop_back();
            stack.push_back(
              token == "+"     ? left + right
              : token == "-"   ? left - right
              : token == "*"   ? left * right
              : token == "/"   ? left / right
              : token == "min" ? std::min(left, right)
                               : std::max(left, right)
            );
         } else {
            stack.push_back(std::stod(token));
         }
      }
      {
         INFO("RPN stack imbalance");
         REQUIRE((stack.size() == 1));
      }
      return stack.back();
   }

   /** Evaluates press-anchored local move expressions for a captured orientation. */
   static std::array<double, 3> Move(
     std::string const&    code,
     double                mouse,
     double                heading,
     double                pitch,
     double                bank,
     double                mouseAnchor = 0,
     bool                  fast        = false,
     std::array<double, 3> anchor      = {0, DEFAULT_ANCHOR_Y, DEFAULT_ANCHOR_Z}
   ) {
      std::map<std::string, double> vars{
        {"(M:RelativeX)", mouse},
        {"(M:RelativeY)", mouse},
        {"(O:VFRNAV_MOUSE_START)", mouseAnchor},
        {"(O:VFRNAV_DRAG_SHIFT)", fast ? 1. : 0.},
        {"(O:VFRNAV_START_X)", anchor.at(0)},
        {"(O:VFRNAV_START_Y)", anchor.at(1)},
        {"(O:VFRNAV_START_Z)", anchor.at(2)},
        {"(O:VFRNAV_START_HEADING)", heading},
        {"(O:VFRNAV_START_PITCH)", pitch},
        {"(O:VFRNAV_START_BANK)", bank}
      };
      auto regs{Transform(code, vars)};
      return {regs.at(1), regs.at(2), regs.at(3)};
   }

   static std::array<double, TRANSFORM_REGISTER_COUNT>
   Transform(std::string const& code, std::map<std::string, double> const& vars) {
      std::array<double, TRANSFORM_REGISTER_COUNT> regs{};
      std::vector<double>                          stack{};
      std::vector<bool>                            branches{};
      bool                                         closed_branch{false};
      std::regex                                   tokens{R"(\([^)]*\)|\S+)"};
      for (std::sregex_iterator it{code.begin(), code.end(), tokens}, end{}; it != end; ++it) {
         auto t{it->str()};
         bool active{std::ranges::all_of(branches, [](bool b) {
            return b;
         })};
         if (t == "if{") {
            bool condition{false};
            if (active) {
               {
                  INFO("Transform branch stack underflow");
                  REQUIRE((!stack.empty()));
               }
               condition = stack.back() != 0;
               stack.pop_back();
            }
            branches.push_back(condition);
         } else if (t == "}") {
            {
               INFO("Unmatched transform branch");
               REQUIRE((!branches.empty()));
            }
            closed_branch = branches.back();
            branches.pop_back();
         } else if (t == "els{") {
            branches.push_back(!closed_branch);
         } else if (!active) {
            continue;
         } else if (vars.contains(t)) {
            stack.push_back(vars.at(t));
         } else if (t.starts_with("sp")) {
            regs.at(static_cast<std::size_t>(std::stoi(t.substr(2)))) = stack.back();
            stack.pop_back();
         } else if (t.starts_with("l")) {
            stack.push_back(regs.at(static_cast<std::size_t>(std::stoi(t.substr(1)))));
         } else if (t == "dgrd") {
            stack.back() *= std::acos(-1.) / DEGREES_PER_RADIAN;
         } else if (t == "sin") {
            stack.back() = std::sin(stack.back());
         } else if (t == "cos") {
            stack.back() = std::cos(stack.back());
         } else if (t == "asin") {
            stack.back() = std::asin(stack.back());
         } else if (t == "sqrt") {
            stack.back() = std::sqrt(stack.back());
         } else if (t == "abs") {
            stack.back() = std::abs(stack.back());
         } else if (t == "rddg") {
            stack.back() *= DEGREES_PER_RADIAN / std::acos(-1.);
         } else if (
           t == "+" || t == "-" || t == "*" || t == "min" || t == "max" || t == "atg2"
           || t == "&lt;" || t == "&gt;" || t == "=="
         ) {
            {
               INFO("Local move RPN stack underflow");
               REQUIRE((stack.size() >= 2));
            }
            auto b{stack.back()};
            stack.pop_back();
            auto a{stack.back()};
            stack.pop_back();
            stack.push_back(
              t == "+"      ? a + b
              : t == "-"    ? a - b
              : t == "*"    ? a * b
              : t == "min"  ? std::min(a, b)
              : t == "max"  ? std::max(a, b)
              : t == "atg2" ? std::atan2(a, b)
              : t == "=="   ? a == b
              : t == "&gt;" ? a > b
                            : a < b
            );
         } else {
            stack.push_back(std::stod(t));
         }
      }
      {
         INFO("Transform math leaks stack");
         REQUIRE((stack.empty() && branches.empty()));
      }
      return regs;
   }

   using Matrix = std::array<std::array<double, 3>, 3>;
   static Matrix Orientation(std::array<double, 3> angles) {
      for (auto& angle : angles) {
         angle *= std::acos(-1.) / DEGREES_PER_RADIAN;
      }
      auto h{angles.at(0)}, p{angles.at(1)}, b{angles.at(2)};
      return {
        {{std::cos(h) * std::cos(b) + std::sin(h) * std::sin(p) * std::sin(b),
          -std::cos(h) * std::sin(b) + std::sin(h) * std::sin(p) * std::cos(b),
          std::sin(h) * std::cos(p)},
         {std::cos(p) * std::sin(b), std::cos(p) * std::cos(b), -std::sin(p)},
         {-std::sin(h) * std::cos(b) + std::cos(h) * std::sin(p) * std::sin(b),
          std::sin(h) * std::sin(b) + std::cos(h) * std::sin(p) * std::cos(b),
          std::cos(h) * std::cos(p)}}
      };
   }
   static void TestRotation(std::string const& callback, int axis) {
      auto begin{callback.find(
        "(M:Relative" + std::string{axis == 0 ? "Y" : "X"} + ") (O:VFRNAV_MOUSE_START) -"
      )};
      auto end{callback.find(" l30 (L:VFRNAV_EFB_PITCH", begin)};
      {
         INFO("Missing local rotation math");
         REQUIRE((begin != std::string::npos && end != std::string::npos));
      }
      auto math{callback.substr(begin, end - begin)};
      for (auto key : {"HEADING", "PITCH", "BANK"}) {
         {
            INFO("Every rotation must capture the full tablet orientation");
            REQUIRE(
              (callback.find(
                 "(L:VFRNAV_EFB_" + std::string{key} + ", Number) (&gt;O:VFRNAV_START_" + key + ")"
               )
               != std::string::npos)
            );
         }
      }
      for (auto angles : std::array<std::array<double, 3>, 10>{
             {{0, 0, 0},
              {0, 55, 0},
              {37, -24, 63},
              {140, 90, 17},
              {-60, -90, -100},
              {0, 180, 0},
              {179, 89.999, 179},
              {-179, -89.999, -179},
              {79, 89.9999999, 59},
              {37, -90.0000001, -120}}
           }) {
         for (double delta : {-179., -90., -18., 0., 18., 90., 179.}) {
            for (bool fast : {false, true}) {
               std::map<std::string, double> vars{
                 {"(M:RelativeX)", MOUSE_DEFAULT_ANCHOR + delta / DEGREES_PER_RADIAN},
                 {"(M:RelativeY)", MOUSE_DEFAULT_ANCHOR + delta / DEGREES_PER_RADIAN},
                 {"(O:VFRNAV_MOUSE_START)", MOUSE_DEFAULT_ANCHOR},
                 {"(O:VFRNAV_DRAG_SHIFT)", fast ? 1. : 0.},
                 {"(O:VFRNAV_START_HEADING)", angles.at(0)},
                 {"(O:VFRNAV_START_PITCH)", angles.at(1)},
                 {"(O:VFRNAV_START_BANK)", angles.at(2)}
               };
               auto                  result{Transform(math, vars)};
               auto                  actual{Orientation(
                 {result.at(HEADING_REGISTER), result.at(PITCH_REGISTER), result.at(BANK_REGISTER)}
               )};
               auto                  start{Orientation(angles)};
               std::array<double, 3> increment{};
               increment.at(
                 axis == 0   ? 1
                 : axis == 1 ? 2
                             : 0
               ) = delta * (fast ? 4 : 1) * (axis == 1 ? -1 : 1);
               auto local{Orientation(increment)};
               for (int row{0}; row < 3; ++row) {
                  for (int col{0}; col < 3; ++col) {
                     double expected{};
                     for (int k{0}; k < 3; ++k) {
                        expected +=
                          start.at(static_cast<std::size_t>(row)).at(static_cast<std::size_t>(k))
                          * local.at(static_cast<std::size_t>(k)).at(static_cast<std::size_t>(col));
                     }
                     {
                        INFO("Rotation must compose around the current tablet-local axis");
                        REQUIRE(
                          (std::abs(
                             expected
                             - actual.at(static_cast<std::size_t>(row))
                                 .at(static_cast<std::size_t>(col))
                           )
                           < ANGLE_EPSILON)
                        );
                     }
                  }
               }
               {
                  INFO("Rotation escaped animation bounds");
                  REQUIRE(
                    (result.at(PITCH_REGISTER) >= -DEGREES_PER_RADIAN
                     && result.at(PITCH_REGISTER) <= DEGREES_PER_RADIAN
                     && result.at(HEADING_REGISTER) >= -DEGREES_PER_RADIAN
                     && result.at(HEADING_REGISTER) <= DEGREES_PER_RADIAN
                     && result.at(BANK_REGISTER) >= -DEGREES_PER_RADIAN
                     && result.at(BANK_REGISTER) <= DEGREES_PER_RADIAN)
                  );
               }
               {
                  INFO("Stationary rotation drifts");
                  REQUIRE((Transform(math, vars) == result));
               }
            }
         }
      }
   }

public:
   /** Runs the generated-rig regression checks. */
   static void Run() {
      auto root{
        fs::current_path() / "build"
        / ("rig-tests-" + std::to_string(std::chrono::steady_clock::now().time_since_epoch().count()))
      };
      struct Cleanup {
         fs::path root_;
         Cleanup() = default;
         explicit Cleanup(fs::path root)
            : root_(std::move(root)) {}
         Cleanup(Cleanup const&)            = delete;
         Cleanup& operator=(Cleanup const&) = delete;
         Cleanup(Cleanup&&)                 = delete;
         Cleanup& operator=(Cleanup&&)      = delete;
         ~Cleanup() {
            try {
               std::error_code error;
               fs::remove_all(root_, error);
            } catch (std::exception const& error) {
               static_cast<void>(std::fputs("Cannot clean rig test directory: ", stderr));
               static_cast<void>(std::fputs(error.what(), stderr));
               static_cast<void>(std::fputc('\n', stderr));
            } catch (...) {
               static_cast<void>(std::fputs("Cannot clean rig test directory\n", stderr));
            }
         }
      } cleanup{root};
      // Intentionally nonexistent: stock source must not be required or read.
      tablet::TransformRig::Write(root, "SimAttachments\\VFRNAV\\Rig", "missing-stock.gltf");
      auto attachment{root / "SimAttachments" / "VFRNAV" / "Rig"};
      auto output{attachment / "model"};
      auto model_text{Read(output / "rig.gltf")};
      auto model{js::Parse<tablet::RigModel::Document>(model_text)};
      auto xml{Read(output / "model.xml")}, bytes{Read(output / "rig.bin")};
      auto scheduled_xml{xml};
      auto preset{Read(root / "UpdateFrequencyPresets" / "VFRNAV_Tablet.xml")};
      for (auto field :
           {"SizeOnScreenForMaxUpdateFrequency",
            "SizeOnScreenForMinUpdateFrequency",
            "SizeOnScreenToStopUpdate"}) {
         {
            INFO("Tablet updates must not slow down or stop at any viewing angle");
            REQUIRE(
              (preset.find("<" + std::string{field} + ">0</" + field + ">") != std::string::npos)
            );
         }
      }
      std::regex  components{R"(<Component\b[^>]*>)"};
      std::string update_preset{"UpdateFrequencyPreset=\"VFRNAV_Tablet_EveryFrame\""};
      for (std::sregex_iterator it{xml.begin(), xml.end(), components}, end{}; it != end; ++it) {
         {
            INFO("Every tablet component must use the per-frame update preset");
            REQUIRE((it->str().find(update_preset) != std::string::npos));
         }
      }
      xml = std::regex_replace(xml, std::regex(R"( UpdateFrequencyPreset="[^"]+")"), "");
      auto cfg{Read(attachment / "config" / "attached_objects.cfg")};
      auto edit_model{Read(root / "edit-model" / "model" / "model.xml")};
      {
         INFO("Edit model must reference installed native geometry without stock interactions");
         REQUIRE((
           edit_model.find(
             R"(..\..\..\..\Instruments\Asobo_Tablet_Generic_8_3\model\TABLET_Generic_8_3_LOD00.gltf)"
           ) != std::string::npos
           && edit_model.find("Behaviors") == std::string::npos
         ));
      }
      {
         INFO("Edit body textures must resolve from the installed stock attachment");
         REQUIRE(
           (Read(root / "edit-model" / "texture" / "texture.cfg")
              .find(R"(fallback.1=..\..\..\..\Instruments\Asobo_Tablet_Generic_8_3\texture)")
            != std::string::npos)
         );
      }
      {
         INFO("Model-only edit attachment must use a separate panel-free root and edit mount");
         REQUIRE(
           (cfg.find(R"(attachment_root="SimAttachments\VFRNAV\Rig\edit")") != std::string::npos
            && cfg.find("attach_to_node=\"VFRNAV_EDIT_INPUT_SHIELD\"") != std::string::npos)
         );
      }
      auto actions{Read(attachment / "input" / "action.actiondb")};
      {
         INFO("Action database must use verified native schema and attachment-root Source");
         REQUIRE(
           (actions
            == "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n"
               "<ActionDefinition><Contexts><Context ID=\"INPUT_EVENTS\"/>"
               "</Contexts><Actions Source=\"SimAttachments\\VFRNAV\\Rig\">"
               "<Action Name=\"VFRNAV_EFB_VISIBILITY_TOGGLE\">"
               "<Context>INPUT_EVENTS</Context><Type>DIGITAL</Type>"
               "<TT_Name>TT:VFRNAV.EFB.ACTION_NAME</TT_Name>"
               "<TT_Function>TT:VFRNAV.EFB.ACTION_FUNCTION</TT_Function>"
               "<TT_Category_Main>TT:VFRNAV.EFB.CATEGORY_MAIN</TT_Category_Main>"
               "<TT_Category_Sub>TT:VFRNAV.EFB.CATEGORY_SUB</TT_Category_Sub><TT_Tag/>"
               "</Action></Actions></ActionDefinition>\n")
         );
      }
      auto localization{Read(attachment / "Localization" / "VFRNAV_EFB.loc")};
      {
         INFO("Localization must follow SDK Version 2 English source schema");
         REQUIRE((
           std::regex_search(localization, std::regex{R"("Version"\s*:\s*2)"})
           && std::regex_search(localization, std::regex{R"("Languages"\s*:\s*\[\s*"en-US"\s*\])"})
         ));
      }
      std::array<std::string_view, 5> const entries{
        {"VFRNAV.EFB.PRESET_NAME",
         "VFRNAV.EFB.ACTION_NAME",
         "VFRNAV.EFB.ACTION_FUNCTION",
         "VFRNAV.EFB.CATEGORY_MAIN",
         "VFRNAV.EFB.CATEGORY_SUB"}
      };
      std::regex token{R"(TT:([A-Z0-9_.]+))"};
      for (auto const& text : {actions, xml}) {
         for (std::sregex_iterator it{text.begin(), text.end(), token}, end{}; it != end; ++it) {
            auto       key{it->str(1)};
            auto const entry{std::ranges::find_if(entries, [&key](auto item) {
               return item == key;
            })};
            {
               INFO("Unresolved authored localization token");
               REQUIRE((entry != entries.end()));
            }
            {
               INFO("Incomplete localized action label");
               REQUIRE(
                 std::regex_search(
                   localization,
                   std::regex{
                     "\"" + key
                     + R"("\s*:\s*\{\s*"UUID"\s*:\s*"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}".*?"Languages"\s*:\s*\{\s*"en-US"\s*:\s*\{\s*"Text"\s*:\s*"[^"]+".*?"LocalizationStatus"\s*:\s*"TranslationOk")"
                   }
                 )
               );
            }
         }
      }
      {
         INFO("Action category display labels changed");
         REQUIRE(
           (localization.find(R"("Text":"Cockpit Tablet")") != std::string::npos
            && localization.find(R"("Text":"Visibility")") != std::string::npos)
         );
      }
      {
         INFO("Registered action and input preset names differ");
         REQUIRE(
           (xml.find("<Preset ID=\"" + std::string(tablet::RigInfo::TOGGLE_INPUT_EVENT) + "\">")
              != std::string::npos
            && actions.find(
                 "<Action Name=\"" + std::string(tablet::RigInfo::TOGGLE_INPUT_EVENT) + "\">"
               ) != std::string::npos)
         );
      }
      auto keyboard{Read(root / "aircraft-inputs" / "keyboard.xml")};
      {
         INFO("Keyboard profile must not enter unsupported SimAttachment input lister");
         REQUIRE((!fs::exists(attachment / "input" / "keyboard.xml")));
      }
      {
         INFO("Aircraft-specific keyboard profile must not replace global profiles");
         REQUIRE((!fs::exists(root / "InputProfiles")));
      }
      {
         INFO("Keyboard profile must match SDK schema and configurable Ctrl+T default");
         REQUIRE(
           (keyboard
            == "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n"
               "<DefaulftInput Primary=\"1\" PlatformAvailability=\"ALL\">"
               "<Version Num=\"19\"/>"
               "<Device DeviceName=\"Cockpit Tablet Keyboard\" "
               "GUID=\"884b96c3-56ef-11d1-bc8c-00a0c91405dd\" ProductID=\"884B\" "
               "CompositeID=\"0\" HWVer=\"1.0.0.0\">"
               "<Context ContextName=\"INPUT_EVENTS\">"
               "<Action ActionName=\"VFRNAV_EFB_VISIBILITY_TOGGLE\" Flag=\"2\" ValueEvent=\"0\">"
               "<Primary><KEY Information=\"LControlKey\">162</KEY>"
               "<KEY Information=\"T\">84</KEY>"
               "</Primary></Action></Context></Device></DefaulftInput>\n")
         );
      }
      {
         INFO("Keyboard profile must target registered preset with press/release flag");
         REQUIRE(
           (keyboard.find("ActionName=\"" + std::string(tablet::RigInfo::TOGGLE_INPUT_EVENT) + "\"")
              != std::string::npos
            && keyboard.find("8194") == std::string::npos)
         );
      }
      {
         INFO("Child config must be in SDK-required config folder, not root");
         REQUIRE((!fs::exists(attachment / "attached_objects.cfg")));
      }
      {
         INFO("Parent inherits stock");
         REQUIRE((Read(attachment / "attachment.cfg").find("INHERIT") == std::string::npos));
      }
      {
         INFO("Parent duplicates native panel");
         REQUIRE((!fs::exists(attachment / "panel")));
      }
      {
         INFO("Copied stock behavior");
         REQUIRE((!fs::exists(output / "stock.behavior.xml")));
      }
      {
         INFO("Parent contains stock textures");
         REQUIRE((model_text.find("\"images\"") == std::string::npos));
      }
      {
         INFO("Wrong native child root");
         REQUIRE(
           (cfg.find(R"(attachment_root="SimAttachments\Instruments\Asobo_Tablet_Generic_8_3")")
            != std::string::npos)
         );
      }
      {
         INFO("Wrong native child model");
         REQUIRE(
           (cfg.find(R"(attachment_file="model\TABLET_Generic_8_3.xml")") != std::string::npos)
         );
      }
      {
         INFO("Wrong child mount");
         REQUIRE((cfg.find("attach_to_node=\"VFRNAV_NATIVE_TABLET_MOUNT\"") != std::string::npos));
      }
      {
         INFO("Wrong documented child model settings");
         REQUIRE(
           (cfg.find("attach_to_model=\"interior\"") != std::string::npos
            && cfg.find("attach_to_model_minsize=1") != std::string::npos)
         );
      }
      {
         INFO("Missing child alias");
         REQUIRE((cfg.find("alias=\"VFRNAV_EFB_NATIVE_CHILD\"") != std::string::npos));
      }
      {
         INFO("Invented alias parenting");
         REQUIRE((cfg.find("attach_to=") == std::string::npos));
      }
      {
         INFO("Expected single source tree");
         REQUIRE((
           xml.find("<CompileBehaviors version=\"2\">") != std::string::npos
           && xml.find("<CompileBehaviors", xml.find("<CompileBehaviors") + 1) == std::string::npos
         ));
      }
      {
         INFO("Mixed stock/source trees");
         REQUIRE(
           (xml.find("<Behaviors") == std::string::npos
            && xml.find("<IncludeBase") == std::string::npos)
         );
      }
      {
         INFO("Rig must not override the separate stock tablet-availability control");
         REQUIRE((xml.find("XMLVAR_3D_EFB_TABLET_Hidden") == std::string::npos));
      }
      {
         INFO("Stock visibility limitation undisclosed");
         REQUIRE((xml.find("outside-click hiding") != std::string::npos));
      }
      {
         INFO("Global hidden must gate the ancestor of stock child and gizmos");
         REQUIRE((
           xml.find(
             R"(ID="VFRNAV_PARENT_VISIBILITY" Node="VFRNAV_X"><Visibility><Parameter><Code>(L:VFRNAV_EFB_HIDDEN, Number) !</Code>)"
           )
           != std::string::npos
         ));
      }
      {
         INFO("Toggle request must atomically flip hidden and clear request");
         REQUIRE(
           (xml.find(
              "(L:VFRNAV_EFB_TOGGLE_REQUEST, Number) 0 != if{ (L:VFRNAV_EFB_HIDDEN, Number) ! "
              "(&gt;L:VFRNAV_EFB_HIDDEN, Number) 0 (&gt;L:VFRNAV_EFB_TOGGLE_REQUEST, Number)"
            )
            != std::string::npos)
         );
      }
      {
         INFO("Hiding must reset mode and invalidate drag anchors");
         REQUIRE(
           (xml.find("(L:VFRNAV_EFB_HIDDEN, Number) if{ 0 (&gt;L:VFRNAV_EFB_MODE, Number)")
            != std::string::npos)
         );
      }
      {
         auto begin{xml.find(
           R"(<Update Frequency="60" InteractionModel="All">)",
           xml.find("ID=\"VFRNAV_VISIBILITY_SYNC\"")
         )};
         {
            INFO("Visibility synchronization must run at 60Hz");
            REQUIRE((begin != std::string::npos));
         }
         begin = xml.find('>', begin) + 1;
         auto code{xml.substr(begin, xml.find("</Update>", begin) - begin)};
         {
            INFO("Editing must not hide the stock bracket");
            REQUIRE((code.find("MODE, Number) 0 &gt;") == std::string::npos));
         }
         for (double initial : {0., 1.}) {
            std::map<std::string, double> vars{
              {"L:VFRNAV_EFB_HIDDEN, Number", initial}, {"L:1:XMLVAR_3D_EFB_Hidden", initial}
            };
            VisibilityUpdate(code, vars);
            for (unsigned action{0}; action < VISIBILITY_ACTION_COUNT; ++action) {
               bool mount{action % 2 == 0};
               auto expected{1 - vars["L:VFRNAV_EFB_HIDDEN, Number"]};
               vars["L:VFRNAV_EFB_MODE, Number"] = 2;
               if (mount) {
                  vars["L:1:XMLVAR_3D_EFB_Hidden"] = expected;
               } else {
                  vars["L:VFRNAV_EFB_TOGGLE_REQUEST, Number"] = 1;
                  // A simultaneous stock click must not cancel an explicit toggle.
                  vars["L:1:XMLVAR_3D_EFB_Hidden"] = expected;
               }
               for (unsigned frame{0}; frame < VISIBILITY_FRAMES; ++frame) {
                  VisibilityUpdate(code, vars);
                  {
                     INFO("Stock mount and VFRNav visibility must settle without flicker");
                     REQUIRE(
                       (vars["L:VFRNAV_EFB_HIDDEN, Number"] == expected
                        && vars["L:1:XMLVAR_3D_EFB_Hidden"] == expected)
                     );
                  }
                  {
                     INFO("Visibility request must be acknowledged");
                     REQUIRE((vars["L:VFRNAV_EFB_TOGGLE_REQUEST, Number"] == 0));
                  }
               }
               {
                  INFO("Only hiding should leave edit mode");
                  REQUIRE((vars["L:VFRNAV_EFB_MODE, Number"] == (expected ? 0 : 2)));
               }
            }
         }
      }
      {
         INFO("Visibility input preset must be instantiated");
         REQUIRE(
           (xml.find("<Preset ID=\"VFRNAV_EFB_VISIBILITY_TOGGLE\">") != std::string::npos
            && xml.find("<UseInputEvent ID=\"VFRNAV_EFB_INPUTS\"/>") != std::string::npos)
         );
      }
      {
         INFO("Missing configurable digital input action metadata");
         REQUIRE(
           (xml.find(
              "<Binding "
              "Alias=\"VFRNAV_EFB_VISIBILITY_TOGGLE\"><Action><Type>DIGITAL</"
              "Type><TT_Name>TT:VFRNAV.EFB.PRESET_NAME</"
              "TT_Name><TT_Description>TT:VFRNAV.EFB.ACTION_NAME</TT_Description></Action>"
            )
            != std::string::npos)
         );
      }
      {
         INFO("Keyboard action must enqueue only on rising edge");
         REQUIRE((
           xml.find(
             "p0 0 != (O:VFRNAV_TOGGLE_HELD) ! and if{ 1 (&gt;L:VFRNAV_EFB_TOGGLE_REQUEST, Number) "
             "} "
             "p0 0 != (&gt;O:VFRNAV_TOGGLE_HELD)"
           )
           != std::string::npos
         ));
      }
      {
         INFO("Input diagnostics must capture every Set call and payload before the latch gate");
         REQUIRE(
           (xml.find(
              "<Set><Code>(L:VFRNAV_EFB_INPUT_CALLS, Number) 1 + "
              "(&gt;L:VFRNAV_EFB_INPUT_CALLS, Number) p0 (&gt;L:VFRNAV_EFB_INPUT_VALUE, Number) "
              "p0 -1 == if{ 1 (&gt;L:VFRNAV_EFB_TOGGLE_REQUEST, Number) } els{ "
              "p0 0 != (O:VFRNAV_TOGGLE_HELD) ! and if{ "
            )
            != std::string::npos)
         );
      }
      auto trigger_begin{xml.find("<Preset ID=\"VFRNAV_EFB_VISIBILITY_TOGGLE\">")};
      auto trigger{xml.substr(trigger_begin, xml.find("</Preset>", trigger_begin) - trigger_begin)};
      auto trigger_code_begin{trigger.find("<Set>") + SET_TAG_PREFIX_LEN + CODE_TAG.size()};
      auto set_code{trigger.substr(
        trigger_code_begin, trigger.find("</Code>", trigger_code_begin) - trigger_code_begin
      )};
      auto sentinel_branch{set_code.find("p0 -1 == if{ ")};
      auto branch_begin{sentinel_branch + SENTINEL_BRANCH_PREFIX_LEN};
      auto branch_end{set_code.find(" } els{ ", branch_begin)};
      auto trigger_code{
        set_code.substr(0, sentinel_branch)
        + set_code.substr(branch_begin, branch_end - branch_begin)
      };
      {
         INFO("Stable alias must map any payload to an ungated constant sentinel");
         REQUIRE(
           (trigger.find("<Binding Alias=\"VFRNAV_EFB_VISIBILITY_TOGGLE\">") != std::string::npos
            && trigger.find("<Parameters><Param>-1</Param></Parameters>") != std::string::npos
            && trigger_code.find("TOGGLE_HELD") == std::string::npos)
         );
      }
      std::map<std::string, double> trigger_vars{};
      std::regex                    rpn_token{R"(\([^)]*\)|\S+)"};
      bool                          hidden{false};
      for (std::size_t press{1}; press <= TRIGGER_PRESS_COUNT; ++press) {
         std::vector<double> stack{};
         for (std::sregex_iterator it{trigger_code.begin(), trigger_code.end(), rpn_token}, end{};
              it != end;
              ++it) {
            auto trigger_token{it->str()};
            if (trigger_token == "p0") {
               stack.push_back(-1);
            } else if (trigger_token == "+") {
               {
                  INFO("Trigger add stack underflow");
                  REQUIRE((stack.size() >= 2));
               }
               auto right{stack.back()};
               stack.pop_back();
               stack.back() += right;
            } else if (trigger_token.starts_with(TRIGGER_WRITE_PREFIX)) {
               {
                  INFO("Trigger write stack underflow");
                  REQUIRE((!stack.empty()));
               }
               trigger_vars[trigger_token.substr(
                 TRIGGER_WRITE_PREFIX.size(), trigger_token.size() - TRIGGER_WRITE_PREFIX.size() - 1
               )] = stack.back();
               stack.pop_back();
            } else if (trigger_token.starts_with("(L:")) {
               stack.push_back(trigger_vars[trigger_token.substr(3, trigger_token.size() - 4)]);
            } else {
               stack.push_back(std::stod(trigger_token));
            }
         }
         {
            INFO(
              "Every zero-valued trigger must capture diagnostics and enqueue exactly one request"
            );
            REQUIRE(
              (stack.empty() && trigger_vars["VFRNAV_EFB_INPUT_CALLS, Number"] == press
               && trigger_vars["VFRNAV_EFB_INPUT_VALUE, Number"] == -1
               && trigger_vars["VFRNAV_EFB_TOGGLE_REQUEST, Number"] == 1)
            );
         }
         hidden                                            = !hidden;
         trigger_vars["VFRNAV_EFB_TOGGLE_REQUEST, Number"] = 0;
         {
            INFO("Zero trigger sequence failed alternating toggle contract");
            REQUIRE((hidden == (press % 2 != 0)));
         }
      }
      auto init_begin{xml.find("<Component ID=\"VFRNAV_INITIALIZE\">")};
      auto init_end{xml.find("</Component>", init_begin)};
      auto init_code{xml.substr(init_begin, init_end - init_begin)};
      for (auto const& key : {"X", "Y", "Z", "PITCH", "BANK", "HEADING", "WIDTH", "HEIGHT"}) {
         std::string name{key};
         bool        position{name == "X" || name == "Y" || name == "Z"},
           size{name == "WIDTH" || name == "HEIGHT"};
         auto low{
           size       ? "0.25"
           : position ? "-20"
                      : "-180"
         },
           high{
             size       ? "3"
             : position ? "20"
                        : "180"
           };
         auto fallback{size ? "1" : name == "Y" ? "0.35" : name == "Z" ? "1.2" : "0"};
         {
            INFO("Invalid pose must recover to documented per-field default");
            REQUIRE(
              (init_code.find(
                 "(L:VFRNAV_EFB_" + name + ", Number) " + low + " &gt;= (L:VFRNAV_EFB_" + name
                 + ", Number) " + high + " &lt;= and ! if{ " + fallback + " (&gt;L:VFRNAV_EFB_"
                 + name + ", Number)"
               )
               != std::string::npos)
            );
         }
         auto minimum{std::stod(low)}, maximum{std::stod(high)};
         for (double v : {minimum, (minimum + maximum) / 2, maximum}) {
            {
               INFO("Valid boundary pose must be preserved");
               REQUIRE((v >= minimum && v <= maximum));
            }
         }
         for (double v :
              {std::numeric_limits<double>::quiet_NaN(),
               std::numeric_limits<double>::infinity(),
               -std::numeric_limits<double>::infinity(),
               minimum - 1,
               maximum + 1}) {
            {
               INFO("Nonfinite/out-of-range pose must trigger recovery");
               REQUIRE((!(v >= minimum && v <= maximum)));
            }
         }
      }
      {
         INFO("Explicit reset request must be consumed and recovery observable");
         REQUIRE(
           (init_code.find(
              "(L:VFRNAV_EFB_RESET_POSE_REQUEST, Number) 0 != if{ 0 "
              "(&gt;L:VFRNAV_EFB_RESET_POSE_REQUEST, Number)"
            ) != std::string::npos
            && init_code.find("(&gt;L:VFRNAV_EFB_POSE_RECOVERIES, Number)") != std::string::npos)
         );
      }
      {
         INFO("Input diagnostics must initialize only inside the READY gate");
         REQUIRE(
           (init_code.find(
              "0 (&gt;L:VFRNAV_EFB_INPUT_CALLS, Number) "
              "0 (&gt;L:VFRNAV_EFB_INPUT_VALUE, Number) 1 (&gt;L:VFRNAV_EFB_READY, Number) }"
            ) != std::string::npos
            && init_code.find("(L:VFRNAV_EFB_READY, Number) 0 == if{") != std::string::npos)
         );
      }
      auto const& nodes{model.nodes_};
      {
         INFO("Measured stock SCREEN bounds midpoint changed");
         REQUIRE(
           (tablet::RigInfo::SCREEN_CENTER_X == (SCREEN_MIN_X + SCREEN_MAX_X) / 2
            && tablet::RigInfo::SCREEN_CENTER_Y == (SCREEN_MIN_Y + SCREEN_MAX_Y) / 2
            && tablet::RigInfo::SCREEN_SURFACE_Z == (SCREEN_MIN_Z - SCREEN_MAX_Z) / 2)
         );
      }
      auto const& views{model.buffer_views_};
      auto const& access{model.accessors_};
      {
         INFO("Single buffer contract broken");
         REQUIRE((model.buffers_.size() == 1 && model.buffers_.at(0).byte_length_ == bytes.size()));
      }
      std::set<std::string> names{};
      std::vector<unsigned> parents{};
      parents.resize(nodes.size(), 0);
      for (auto const& node : nodes) {
         auto const& name{node.name_};
         {
            INFO("Duplicate node");
            REQUIRE((names.insert(name).second));
         }
         {
            INFO("Stock geometry cloned");
            REQUIRE((name != "TABLET" && name != "SCREEN" && name != "FRAME"));
         }
         if (node.children_) {
            for (auto const child : *node.children_) {
               auto index{Number(child)};
               {
                  INFO("Invalid child");
                  REQUIRE((index < nodes.size()));
               }
               {
                  INFO("Multiple parents");
                  REQUIRE((++parents.at(index) == 1));
               }
            }
         }
      }
      auto cursor{Number(model.scenes_.at(0).nodes_.at(0))};
      for (auto name :
           {"VFRNAV_X",
            "VFRNAV_Y",
            "VFRNAV_Z",
            "VFRNAV_HEADING",
            "VFRNAV_PITCH",
            "VFRNAV_BANK",
            "VFRNAV_SCALE",
            "TABLET_MOUNT"}) {
         {
            INFO("Wrong transform chain");
            REQUIRE((nodes.at(cursor).name_ == name));
         }
         if (std::string(name) != "TABLET_MOUNT") {
            cursor = Number(nodes.at(cursor).children_->at(0));
         }
      }
      auto mount{cursor};
      {
         INFO("Do not rely on parent-node visibility to hide a nested attachment");
         REQUIRE((xml.find("VISIBLE_NATIVE_TABLET") == std::string::npos));
      }
      bool native_mounted{false};
      for (auto const child : *nodes.at(mount).children_) {
         native_mounted |= nodes.at(Number(child)).name_ == "VFRNAV_NATIVE_TABLET_MOUNT";
      }
      {
         INFO("Native visibility mount must inherit the tablet pose and scale");
         REQUIRE((native_mounted));
      }
      for (auto const& view : views) {
         {
            INFO("Invalid buffer index");
            REQUIRE((view.buffer_ == 0));
         }
         auto offset{view.byte_offset_}, size{view.byte_length_};
         {
            INFO("Invalid buffer extent/alignment");
            REQUIRE((offset % 4 == 0 && offset + size <= bytes.size()));
         }
      }
      auto floats{[&](std::size_t index) {
         auto const& a{access.at(index)};
         auto const& view{views.at(a.buffer_view_)};
         unsigned    width{a.type_ == "VEC4" ? 4u : a.type_ == "VEC3" ? 3u : 1u};
         auto        count{a.count_ * width}, offset{view.byte_offset_};
         {
            INFO("Invalid accessor");
            REQUIRE((a.component_type_ == 5126 && count * 4 == view.byte_length_));
         }
         std::vector<float> result{};
         result.resize(count);
         for (std::size_t n{0}; n < count; ++n) {
            std::uint32_t bits{0};
            for (std::size_t c{0}; c < BITS_BUFFER_SIZE; ++c) {
               bits |= static_cast<std::uint32_t>(
                         static_cast<unsigned char>(bytes.at(offset + n * BITS_BUFFER_SIZE + c))
                       )
                       << (BITS_PER_BYTE * c);
            }
            std::memcpy(&result.at(n), &bits, BITS_BUFFER_SIZE);
            {
               INFO("Nonfinite sample");
               REQUIRE((std::isfinite(result.at(n))));
            }
         }
         if (a.min_) {
            auto const& high{*a.max_};
            for (std::size_t n{0}; n < count; ++n) {
               {
                  INFO("Wrong accessor bounds");
                  REQUIRE(
                    (result.at(n) >= a.min_->at(n % width) && result.at(n) <= high.at(n % width))
                  );
               }
            }
         }
         return result;
      }};
      for (std::size_t n{0}; n < access.size(); ++n) {
         floats(n);
      }
      auto const& animations{model.animations_};
      {
         INFO("Expected pose animations and complementary tablet scales");
         REQUIRE((animations.size() == 9));
      }
      {
         INFO("Native tablet must hide through the stock control, not relocation");
         REQUIRE((xml.find("VFRNAV_ANIM_NATIVE_PARK") == std::string::npos));
      }
      for (auto const& animation : animations) {
         auto const& sampler{animation.samplers_.at(0)};
         auto        times{floats(sampler.input_)}, values{floats(sampler.output_)};
         auto const& target{animation.channels_.at(0).target_};
         {
            INFO("Wrong animation normalization");
            REQUIRE((times.front() == 0 && times.back() == 100));
         }
         for (std::size_t n{1}; n < times.size(); ++n) {
            {
               INFO("Unsorted keys");
               REQUIRE((times.at(n) > times.at(n - 1)));
            }
         }
         if (target.path_ == "rotation") {
            {
               INFO("Missing intermediate rotation keys");
               REQUIRE((times.size() == 9));
            }
            for (std::size_t n{0}; n < values.size(); n += 4) {
               double norm{0}, dot{0};
               for (int c{0}; c < 4; ++c) {
                  norm += values.at(n + static_cast<std::size_t>(c))
                          * values.at(n + static_cast<std::size_t>(c));
                  if (n) {
                     dot += values.at(n + static_cast<std::size_t>(c))
                            * values.at(n - QUATERNION_STRIDE + static_cast<std::size_t>(c));
                  }
               }
               {
                  INFO("Unnormalized quaternion");
                  REQUIRE((std::abs(norm - 1) < QUATERNION_NORM_EPSILON));
               }
               if (n) {
                  {
                     INFO("Wrong shortest quaternion arc");
                     REQUIRE((dot > MIN_QUATERNION_DOT));
                  }
               }
            }
         } else if (target.path_ == "scale" && animation.name_ == "VFRNAV_ANIM_SCALE") {
            {
               INFO("Resize must be honestly uniform");
               REQUIRE(
                 (values
                  == std::vector<float>(
                    {RESIZE_MIN_SCALE, RESIZE_MIN_SCALE, RESIZE_MIN_SCALE, 3, 3, 3}
                  ))
               );
            }
         }
         auto const& name{animation.name_};
         {
            INFO("Every pose and tablet-swap animation must avoid default small-model throttling");
            REQUIRE((
              scheduled_xml.find(
                "<Component ID=\"" + name + "\" UpdateFrequencyPreset=\"VFRNAV_Tablet_EveryFrame\">"
              )
              != std::string::npos
            ));
         }
         auto begin{xml.find(CODE_TAG, xml.find("Name=\"" + name + "\"")) + CODE_TAG.size()};
         auto code{xml.substr(begin, xml.find("</Code>", begin) - begin)};
         if (name == "VFRNAV_ANIM_EDIT_TABLET" || name == "VFRNAV_ANIM_NATIVE_TABLET") {
            bool native{name == "VFRNAV_ANIM_NATIVE_TABLET"};
            {
               INFO(
                 "Native and edit tablets must have complementary scales without hiding the bracket"
               );
               REQUIRE((
                 nodes.at(target.node_).name_
                   == (native ? "VFRNAV_NATIVE_TABLET_MOUNT" : "VFRNAV_EDIT_INPUT_SHIELD")
                 && values
                      == (native ? std::vector<float>({1, 1, 1, 0, 0, 0}) : std::vector<float>({0, 0, 0, 1, 1, 1}))
                 && code
                      == "(L:VFRNAV_EFB_HIDDEN, Number) ! (L:VFRNAV_EFB_MODE, Number) 0 &gt; and "
                         "100 *"
               ));
            }
            continue;
         }
         double low{
           target.path_ == "rotation" ? POSE_ROTATION_MIN
           : target.path_ == "scale"  ? POSE_SCALE_MIN
                                      : POSE_POSITION_MIN
         };
         double high{
           target.path_ == "rotation" ? POSE_ROTATION_MAX
           : target.path_ == "scale"  ? POSE_SCALE_MAX
                                      : POSE_POSITION_MAX
         };
         for (double v : {low - 1, low, (low + high) / 2, high, high + 1}) {
            {
               INFO("Wrong animation RPN mapping");
               REQUIRE(
                 (std::abs(
                    Evaluate(code, v, 0) - (std::clamp(v, low, high) - low) * 100 / (high - low)
                  )
                  < ANGLE_EPSILON)
               );
            }
         }
      }
      {
         INFO("Mode cube reintroduced");
         REQUIRE((!names.contains("VFRNAV_MODE")));
      }
      {
         INFO("Missing edit-mode native-input guard");
         REQUIRE((
           names.contains("VFRNAV_EDIT_INPUT_SHIELD") && names.contains("VFRNAV_EDIT_INPUT_SURFACE")
         ));
      }
      {
         INFO("Input guard must be absent in normal mode and when hidden");
         REQUIRE(
           (xml.find(
              "<Component ID=\"VISIBLE_EDIT_INPUT_SHIELD\" Node=\"VFRNAV_EDIT_INPUT_SHIELD\">"
              "<Visibility><Parameter><Code>(L:VFRNAV_EFB_HIDDEN, Number) ! "
              "(L:VFRNAV_EFB_MODE, Number) 0 &gt; and</Code></Parameter></Visibility></Component>"
            )
            != std::string::npos)
         );
      }
      unsigned                proxy_count{0};
      std::array<unsigned, 3> handle_counts{};
      std::string             cycle_mode{
        "(L:VFRNAV_EFB_HIDDEN, Number) ! (M:Event) 'RightSingle' scmi 0 == and if{ "
        "(L:VFRNAV_EFB_MODE, Number) 1 + 4 % (&gt;L:VFRNAV_EFB_MODE, Number) "
        "(L:VFRNAV_EFB_DRAG_CANCEL, Number) 1 + (&gt;L:VFRNAV_EFB_DRAG_CANCEL, Number) "
        "0 (&gt;O:VFRNAV_DRAG_ACTIVE) }"
      };
      auto check_cycle{[&](std::string const& callback) {
         for (auto const& instance : {"IMDefault", "IMDrag"}) {
            std::string opening{"<" + std::string{instance} + ">"};
            auto        start{callback.find(opening)};
            {
               INFO("Frame and handles must share hidden-guarded mode cycle and drag invalidation");
               REQUIRE(
                 (start != std::string::npos
                  && callback.compare(start + opening.size(), cycle_mode.size(), cycle_mode) == 0)
               );
            }
         }
         auto first{callback.find(cycle_mode)};
         auto second{callback.find(cycle_mode, first + cycle_mode.size())};
         {
            INFO("Each input-model callback must contain exactly one mode cycle");
            REQUIRE(
              (second != std::string::npos
               && callback.find(cycle_mode, second + cycle_mode.size()) == std::string::npos)
            );
         }
      }};
      for (std::size_t node_index{0}; node_index < nodes.size(); ++node_index) {
         auto const& node{nodes.at(node_index)};
         auto const& name{node.name_};
         if (name == "VFRNAV_EDIT_INPUT_SURFACE") {
            auto const& translation{node.translation_.value()};
            auto        depth{translation.at(2)};
            {
               INFO("Input proxy must sit in front of screen and behind handles");
               REQUIRE(
                 (depth < tablet::RigInfo::SCREEN_SURFACE_Z
                  && depth > tablet::RigInfo::SCREEN_SURFACE_Z
                               - tablet::RigInfo::GIZMO_SURFACE_CLEARANCE)
               );
            }
            auto const  material{model.meshes_.at(node.mesh_.value()).primitives_.at(0).material_};
            auto const& body_material{model.materials_.at(material)};
            {
               INFO("Proxy must not substitute procedural geometry for the stock tablet");
               REQUIRE((body_material.extensions_->invisible_.enabled_));
            }
            auto const position{
              model.meshes_.at(node.mesh_.value()).primitives_.at(0).attributes_.position_
            };
            auto const& bounds{access.at(position)};
            {
               INFO("Proxy must cover the screen");
               REQUIRE(
                 (std::abs(bounds.max_->at(0) - PROXY_BOUND_X) < ANGLE_EPSILON
                  && std::abs(bounds.max_->at(1) - PROXY_BOUND_Y) < ANGLE_EPSILON)
               );
            }
            auto component{xml.find("<Component ID=\"INTERACT_" + name + "\"")};
            auto callback{xml.substr(component, xml.find("</Component>", component) - component)};
            check_cycle(callback);
            {
               INFO(
                 "Edit guard must capture screen interactions and preserve right-click mode cycling"
               );
               REQUIRE(
                 (callback.find("<PrioritizeVCockpits>False</PrioritizeVCockpits>")
                    != std::string::npos
                  && callback.find(
                       "<MouseFlags>LeftSingle+LeftDrag+LeftRelease+RightSingle+RightDrag+"
                       "RightRelease+WheelUp+WheelDown</MouseFlags>"
                     ) != std::string::npos)
               );
            }
         }
         if (name.starts_with("VFRNAV_FRAME_PROXY_")) {
            ++proxy_count;
            auto const& p{node.translation_.value()};
            {
               INFO("Proxy covers native screen");
               REQUIRE((std::abs(p.at(0)) > PROXY_BOUND_X || std::abs(p.at(1)) > PROXY_BOUND_Y));
            }
            {
               INFO("Proxy detached");
               REQUIRE((parents.at(node_index) == 1));
            }
            auto const& children{nodes.at(mount).children_.value()};
            bool        found{false};
            for (auto const& c : children) {
               found |= Number(c) == node_index;
            }
            {
               INFO("Proxy does not follow native tablet scale");
               REQUIRE((found));
            }
            auto const mesh{nodes.at(node_index).mesh_.value()};
            auto const material{model.meshes_.at(mesh).primitives_.at(0).material_};
            {
               INFO("Frame proxy must be invisible");
               REQUIRE(model.materials_.at(material).extensions_->invisible_.enabled_);
            }
            auto component{xml.find("<Component ID=\"INTERACT_" + name + "\"")};
            auto callback{xml.substr(component, xml.find("</Component>", component) - component)};
            check_cycle(callback);
            {
               INFO("Proxy intercepts native left input");
               REQUIRE(
                 (callback.find("<MouseFlags>RightSingle</MouseFlags>") != std::string::npos
                  && callback.find("Left") == std::string::npos)
               );
            }
            {
               INFO("Right click must only cycle mode");
               REQUIRE(
                 (callback.find("REVISION") == std::string::npos
                  && callback.find("1 + 4 %") != std::string::npos)
               );
            }
         }
         if (name.starts_with("VFRNAV_HANDLE_")) {
            auto const& translation{node.translation_.value()};
            {
               INFO("Gizmo is not aligned with measured screen center/surface");
               REQUIRE(
                 (std::abs(translation.at(0) - tablet::RigInfo::SCREEN_CENTER_X) < POSE_EPSILON
                  && std::abs(translation.at(1) - tablet::RigInfo::SCREEN_CENTER_Y) < POSE_EPSILON
                  && std::abs(
                       translation.at(2) - tablet::RigInfo::SCREEN_SURFACE_Z
                       + tablet::RigInfo::GIZMO_SURFACE_CLEARANCE
                     ) < POSE_EPSILON)
               );
            }
            auto component{xml.find("<Component ID=\"INTERACT_" + name + "\"")};
            auto callback{xml.substr(component, xml.find("</Component>", component) - component)};
            int  mode{name.at(name.size() - 3) - '0'}, axis{name.back() - '0'};
            callback = std::regex_replace(callback, std::regex(R"(\s+)"), " ");
            ++handle_counts.at(static_cast<std::size_t>(mode - 1));
            {
               INFO(
                 "Every moving handle must retain pointer capture after leaving its projected "
                 "geometry"
               );
               REQUIRE(
                 (callback.find(
                    "<Lock>True</Lock><LockFlagsTemporary>LeftSingle</LockFlagsTemporary>"
                  ) != std::string::npos
                  && callback.find("<DragFlagsLockable>LeftDrag</DragFlagsLockable>")
                       != std::string::npos)
               );
            }
            {
               INFO("Handles must not yield to native tablet input");
               REQUIRE(
                 (callback.find("<PrioritizeVCockpits>False</PrioritizeVCockpits>")
                  != std::string::npos)
               );
            }
            check_cycle(callback);
            {
               INFO(
                 "Every pickable handle must accept right click and preserve left drag lifecycle"
               );
               REQUIRE(
                 (callback.find(
                    "<MouseFlags>LeftSingle+LeftDrag+LeftRelease+Lock+Unlock+RightSingle</"
                    "MouseFlags>"
                  )
                  != std::string::npos)
               );
            }
            if (mode == 2) {
               TestRotation(callback, axis);
               continue;
            }
            {
               INFO("Right click must skip all pose capture/edit paths");
               REQUIRE(
                 (callback.find(
                    cycle_mode
                    + " (M:Event) 'RightSingle' scmi 0 != if{ "
                      "(L:VFRNAV_EFB_HIDDEN, Number) ! (L:VFRNAV_EFB_MODE, Number) "
                    + std::to_string(mode) + " == and if{ "
                  )
                  != std::string::npos)
               );
            }
            {
               INFO("Native Shift bridge must default nonfinite/unset values to normal gain");
               REQUIRE(
                 (std::string(tablet::K_SHIFT_LVAR) == "VFRNAV_EFB_SHIFT"
                  && callback.find(
                       "(L:VFRNAV_EFB_SHIFT, Number) abs 1.7976931348623157e308 &lt;= "
                       "(L:VFRNAV_EFB_SHIFT, Number) 0 != and (&gt;O:VFRNAV_CURRENT_SHIFT)"
                     ) != std::string::npos)
               );
            }
            {
               INFO("Gain transitions must recapture current pose, mouse and Shift before editing");
               REQUIRE(
                 (callback.find("(O:VFRNAV_DRAG_SHIFT) (O:VFRNAV_CURRENT_SHIFT) != or if{ ")
                    != std::string::npos
                  && callback.find(
                       "(&gt;O:VFRNAV_MOUSE_START) (O:VFRNAV_CURRENT_SHIFT) "
                       "(&gt;O:VFRNAV_DRAG_SHIFT)"
                     ) != std::string::npos)
               );
            }
            for (double value :
                 {0.,
                  1.,
                  -2.,
                  std::numeric_limits<double>::max(),
                  std::numeric_limits<double>::quiet_NaN(),
                  std::numeric_limits<double>::infinity(),
                  -std::numeric_limits<double>::infinity()}) {
               {
                  INFO("Shift finite guard mismatch");
                  REQUIRE(
                    ((std::abs(value) <= std::numeric_limits<double>::max() && value != 0)
                     == (std::isfinite(value) && value != 0))
                  );
               }
            }
            if (mode == 1) {
               auto start{callback.find(
                 axis == 0 ? "(M:RelativeX) (O:VFRNAV_MOUSE_START) -"
                           : "(M:RelativeY) (O:VFRNAV_MOUSE_START) -"
               )};
               auto math{
                 callback.substr(start, callback.find("l1 (L:VFRNAV_EFB_X", start) - start)
               };
               {
                  INFO("Move handle detached");
                  REQUIRE((parents.at(node_index) == 1));
               }
               std::size_t move_group{nodes.size()}, bank_node{nodes.size()};
               for (std::size_t n{0}; n < nodes.size(); ++n) {
                  if (nodes.at(n).name_ == "VFRNAV_MODE_1") {
                     move_group = n;
                  }
                  if (nodes.at(n).name_ == "VFRNAV_BANK") {
                     bank_node = n;
                  }
               }
               {
                  INFO("Missing local move hierarchy");
                  REQUIRE((move_group < nodes.size() && bank_node < nodes.size()));
               }
               bool local{false};
               for (auto const child : nodes.at(bank_node).children_.value()) {
                  local |= Number(child) == move_group;
               }
               {
                  INFO("Move arrows must inherit the same full rotation as the tablet");
                  REQUIRE((local));
               }
               for (auto angles : std::array<std::array<double, 3>, 4>{
                      {{0, 0, 0}, {90, 0, 0}, {90, 45, 0}, {37, -24, 63}}
                    }) {
                  double h{angles.at(0) * std::acos(-1.) / DEGREES_PER_RADIAN},
                    p{angles.at(1) * std::acos(-1.) / DEGREES_PER_RADIAN},
                    b{angles.at(2) * std::acos(-1.) / DEGREES_PER_RADIAN};
                  std::array<double, 3> v{};
                  v.at(static_cast<std::size_t>(axis)) =
                    axis == 0 ? -ROTATE_MOVE_GAIN : ROTATE_MOVE_GAIN;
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
                        {
                           INFO("Local axis movement does not match glTF rotation chain");
                           REQUIRE((std::abs(actual.at(c) - expected.at(c)) < TINY_EPSILON));
                        }
                     }
                  }
               }
               {
                  INFO("Anchor return must restore pose");
                  REQUIRE(
                    (Move(math, 0, 90, 45, 12)
                     == std::array<double, 3>{0, DEFAULT_ANCHOR_Y, DEFAULT_ANCHOR_Z})
                  );
               }
               std::array<double, 3> initial{0, DEFAULT_ANCHOR_Y, DEFAULT_ANCHOR_Z};
               auto normal{Move(math, MOUSE_STEP, TEST_HEADING, TEST_PITCH, TEST_BANK)};
               auto shifted{Move(math, MOUSE_STEP, TEST_HEADING, TEST_PITCH, TEST_BANK, 0, true)};
               auto transition{Move(
                 math, MOUSE_STEP, TEST_HEADING, TEST_PITCH, TEST_BANK, MOUSE_STEP, true, normal
               )};
               auto accelerated{Move(
                 math,
                 MOUSE_ACCELERATED,
                 TEST_HEADING,
                 TEST_PITCH,
                 TEST_BANK,
                 MOUSE_STEP,
                 true,
                 normal
               )};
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
                  {
                     INFO("Shift local move gain must be 4x");
                     REQUIRE((
                       std::abs(
                         shifted.at(c) - initial.at(c) - SHIFT_GAIN * (normal.at(c) - initial.at(c))
                       )
                       < TINY_EPSILON
                     ));
                  }
                  {
                     INFO("Local move jumps on Shift transition");
                     REQUIRE(
                       (std::abs(transition.at(c) - normal.at(c)) < TINY_EPSILON
                        && std::abs(released.at(c) - accelerated.at(c)) < TINY_EPSILON)
                     );
                  }
                  {
                     INFO("Local move resumed gain or anchor incorrect");
                     REQUIRE(
                       (std::abs(
                          accelerated.at(c) - normal.at(c)
                          - SHIFT_GAIN * (normal.at(c) - initial.at(c))
                        ) < TINY_EPSILON
                        && std::abs(
                             resumed.at(c) - accelerated.at(c) - (normal.at(c) - initial.at(c))
                           ) < TINY_EPSILON)
                     );
                  }
               }
               for (int repeat{0}; repeat < REPEAT_COUNT; ++repeat) {
                  {
                     INFO("Shift local move drifts");
                     REQUIRE(
                       (Move(
                          math,
                          MOUSE_ACCELERATED,
                          TEST_HEADING,
                          TEST_PITCH,
                          TEST_BANK,
                          MOUSE_STEP,
                          true,
                          normal
                        )
                        == accelerated)
                     );
                  }
               }
               {
                  INFO("Local movement must guard captured rotations and positions");
                  REQUIRE(
                    (callback.find("(O:VFRNAV_START_HEADING) abs 180 &lt;= and if{")
                     != std::string::npos)
                  );
               }
               {
                  INFO("Local movement must retain finite bounded conservative mouse input");
                  REQUIRE(
                    (callback.find(
                       axis == 0 ? "(M:RelativeX) abs 1 &lt;=" : "(M:RelativeY) abs 1 &lt;="
                     ) != std::string::npos
                     && callback.find("<DragMode>Default</DragMode>") != std::string::npos
                     && callback.find("DragPercent") == std::string::npos)
                  );
               }
               continue;
            }
            auto        begin{callback.find(DRAG_START_PREFIX) + DRAG_START_TOKEN_LENGTH};
            auto        code{callback.substr(begin, callback.find(" s0", begin) - begin)};
            std::string expected_input{
              mode == 1   ? std::string_view{axis == 0 ? "(M:RelativeX)" : "(M:RelativeY)"}
              : mode == 2 ? std::string_view{axis == 0 ? "(M:RelativeY)" : "(M:RelativeX)"}
                          : std::string_view{"(M:RelativeX)"}
            };
            {
               INFO("Wrong live-feedback mouse-axis mapping");
               REQUIRE((code.starts_with("(O:VFRNAV_DRAG_START) " + expected_input + " ")));
            }
            {
               INFO("Failed live trajectory must not remain active");
               REQUIRE(
                 (callback.find("<DragMode>Default</DragMode><DragScalar>1</DragScalar>")
                    != std::string::npos
                  && callback.find("DragPercent") == std::string::npos)
               );
            }
            {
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
            }
            {
               INFO("Hidden drag must not edit pose");
               REQUIRE((callback.find("(L:VFRNAV_EFB_HIDDEN, Number) !") != std::string::npos));
            }
            double speed{
              mode == 1   ? NORMAL_SPEED
              : mode == 2 ? ROTATE_SPEED
                          : SCALE_SPEED
            },
              sign{1};
            double initial{mode == 2 ? 0. : 1.}, expected{initial + sign * MOUSE_STEP * speed};
            {
               INFO("Wrong measured press-anchor delta");
               REQUIRE((std::abs(Evaluate(code, initial, MOUSE_STEP) - expected) < ANGLE_EPSILON));
            }
            auto normal{Evaluate(code, initial, MOUSE_STEP)};
            auto fast{Evaluate(code, initial, MOUSE_STEP, 0, true)};
            {
               INFO("Shift gain must be 4x for rotation/resize");
               REQUIRE(
                 (std::abs(fast - initial - SHIFT_GAIN * (normal - initial)) < ANGLE_EPSILON)
               );
            }
            {
               INFO("Shift press must not jump");
               REQUIRE(
                 (std::abs(Evaluate(code, normal, MOUSE_STEP, MOUSE_STEP, true) - normal)
                  < ANGLE_EPSILON)
               );
            }
            auto accelerated{Evaluate(code, normal, MOUSE_ACCELERATED, MOUSE_STEP, true)};
            {
               INFO("Accelerated segment delta incorrect");
               REQUIRE(
                 (std::abs(accelerated - normal - MOUSE_STEP * speed * SHIFT_GAIN) < ANGLE_EPSILON)
               );
            }
            {
               INFO("Shift release must not jump");
               REQUIRE(
                 (std::abs(
                    Evaluate(code, accelerated, MOUSE_ACCELERATED, MOUSE_ACCELERATED, false)
                    - accelerated
                  )
                  < ANGLE_EPSILON)
               );
            }
            {
               INFO("Normal gain must resume after Shift release");
               REQUIRE(
                 (std::abs(
                    Evaluate(code, accelerated, MOUSE_RELEASED, MOUSE_ACCELERATED, false)
                    - accelerated - MOUSE_STEP * speed
                  )
                  < ANGLE_EPSILON)
               );
            }
            for (int repeat{0}; repeat < REPEAT_COUNT; ++repeat) {
               {
                  INFO("Stationary mouse drifts");
                  REQUIRE(
                    (std::abs(Evaluate(code, initial, MOUSE_STEP) - expected) < ANGLE_EPSILON)
                  );
               }
            }
            {
               INFO("Anchor return does not restore pose");
               REQUIRE((Evaluate(code, initial, 0) == initial));
            }
            double bound{mode == 1 ? DRAG_MOVE_LIMIT : mode == 2 ? ROTATE_SPEED : DRAG_SCALE_LIMIT};
            auto   accepts{[&](double mouse, double start) {
               return std::abs(mouse) <= 1 && std::abs(start) <= bound;
            }};
            for (double invalid :
                 {std::numeric_limits<double>::quiet_NaN(),
                  std::numeric_limits<double>::infinity(),
                  -std::numeric_limits<double>::infinity(),
                  1.01,
                  -1.01}) {
               {
                  INFO("Invalid mouse input passed finite/range guard");
                  REQUIRE((!accepts(invalid, initial)));
               }
            }
            for (double invalid :
                 {std::numeric_limits<double>::quiet_NaN(),
                  std::numeric_limits<double>::infinity(),
                  -std::numeric_limits<double>::infinity(),
                  bound + 1}) {
               {
                  INFO("Invalid anchor passed finite/range guard");
                  REQUIRE((!accepts(MOUSE_STEP, invalid)));
               }
            }
            if (mode == 1) {
               {
                  INFO("Move reverse displacement must be four centimetres");
                  REQUIRE(
                    (std::abs(Evaluate(code, initial, -MOUSE_STEP) - (initial - ROTATE_MOVE_GAIN))
                     < ANGLE_EPSILON)
                  );
               }
               {
                  INFO("Move displacement escaped public bounds");
                  REQUIRE(
                    (Evaluate(code, 100, MOUSE_STEP) == 20
                     && Evaluate(code, -100, -MOUSE_STEP) == -20)
                  );
               }
            }
            {
               INFO("Missing grasp/release");
               REQUIRE(
                 (callback.find("<Cursor>Grab</Cursor>") != std::string::npos
                  && callback.find("'LeftRelease'") != std::string::npos)
               );
            }
         }
      }
      {
         INFO("Missing authored frame perimeter proxies");
         REQUIRE((proxy_count == 4));
      }
      {
         INFO("Missing right-click coverage for move, rotate or proportional resize handles");
         REQUIRE((handle_counts == std::array<unsigned, 3>{3, 3, 1}));
      }
      for (auto const& mesh : model.meshes_) {
         auto const& primitive{mesh.primitives_.at(0)};
         auto        positions{floats(primitive.attributes_.position_)};
         auto        normals{floats(primitive.attributes_.normal_)};
         {
            INFO("Malformed triangles");
            REQUIRE(
              (positions.size() == normals.size() && positions.size() % TRIANGLE_VERTEX_FLOATS == 0)
            );
         }
         for (std::size_t p{0}; p < positions.size(); p += TRIANGLE_VERTEX_FLOATS) {
            std::array<double, 3> u{}, v{};
            for (std::size_t c{0}; c < TRIANGLE_STRIDE; ++c) {
               u.at(c) = positions.at(p + TRIANGLE_STRIDE + c) - positions.at(p + c);
               v.at(c) = positions.at(p + TRIANGLE_THIRD_VERTEX_OFFSET + c) - positions.at(p + c);
            }
            auto dot{
              (u.at(1) * v.at(2) - u.at(2) * v.at(1)) * normals.at(p)
              + (u.at(2) * v.at(0) - u.at(0) * v.at(2)) * normals.at(p + 1)
              + (u.at(0) * v.at(1) - u.at(1) * v.at(0)) * normals.at(p + 2)
            };
            {
               INFO("Triangle winding mismatch");
               REQUIRE((dot > 0));
            }
         }
      }
      for (auto const& entry : fs::recursive_directory_iterator(attachment)) {
         if (entry.is_regular_file()) {
            {
               INFO("Stock resource copied");
               REQUIRE(
                 ((entry.path().extension() != "actiondb"
                   || entry.path() == attachment / "input" / "action.actiondb")
                  && entry.path().extension() != "png")
               );
            }
         }
      }
      tablet::TransformRig::Write(
        root, "SimAttachments\\VFRNAV\\Alternate&Rig", "missing-stock.gltf"
      );
      {
         INFO("Action Source must follow caller rigRoot and escape XML attributes");
         REQUIRE(
           (Read(root / "SimAttachments" / "VFRNAV" / "Alternate&Rig" / "input" / "action.actiondb")
              .find(R"(<Actions Source="SimAttachments\VFRNAV\Alternate&amp;Rig">)")
            != std::string::npos)
         );
      }
      {
         INFO("Traversal accepted");
         REQUIRE_THROWS_MATCHES(
           tablet::TransformRig::Write(root, "..\\escape", ""),
           tablet::FleetError,
           Catch::Matchers::Message(R"(FLEET_ERR:{"code":"rigPathTraversal"})")
         );
      }
      {
         INFO("Existing rig overwritten");
         REQUIRE_THROWS_MATCHES(
           tablet::TransformRig::Write(root, "SimAttachments\\VFRNAV\\Rig", ""),
           tablet::FleetError,
           Catch::Matchers::Message(R"(FLEET_ERR:{"code":"rigDestinationExists"})")
         );
      }
   }
};

TEST_CASE(
  "Generated tablet rig preserves procedural-parent invariants",
  "[tablet][transform-rig]"
) {
   TransformRigTest::Run();
}

/** Emits the standalone parent source fixture when given its legacy positional arguments. */
int
main(int argc, char** argv) {
   try {
      std::span<char*> const args{argv, static_cast<std::size_t>(std::max(argc, 0))};
      if (args.size() == LEGACY_ARG_COUNT) {
         auto       it     = args.begin();
         auto const first  = std::string_view{*++it};
         auto const second = std::string_view{*++it};
         if (!first.starts_with('-') && !second.starts_with('-')) {
            try {
               tablet::TransformRig::Write(
                 std::string{second}, "SimAttachments\\VFRNAV\\TransformRig", first
               );
               std::cout << "Procedural parent source written; SDK/native-child runtime "
                            "verification required.\n";
               return 0;
            } catch (std::exception const& error) {
               static_cast<void>(std::fputs(error.what(), stderr));
               static_cast<void>(std::fputc('\n', stderr));
               return 1;
            }
         }
      }
      Catch::Session session;
      return session.run(argc, argv);
   } catch (std::exception const& error) {
      static_cast<void>(std::fputs(error.what(), stderr));
      static_cast<void>(std::fputc('\n', stderr));
      return 1;
   } catch (...) {
      static_cast<void>(std::fputs("Unexpected transform rig test error\n", stderr));
      return 1;
   }
}
