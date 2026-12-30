/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright (c) 2026 Alexandre GARCIN
 */

#include "TransformRigTestSupport.h"

namespace transform_rig_test {

namespace {
void
CheckTriggerSequence(std::string const& trigger_code, std::map<std::string, double>& trigger_vars) {
   std::regex rpn_token{R"(\([^)]*\)|\S+)"};
   bool       hidden{false};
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
      INFO("Every zero-valued trigger must capture diagnostics and enqueue exactly one request");
      REQUIRE(
        (stack.empty() && trigger_vars["VFRNAV_EFB_INPUT_CALLS, Number"] == press
         && trigger_vars["VFRNAV_EFB_INPUT_VALUE, Number"] == -1
         && trigger_vars["VFRNAV_EFB_TOGGLE_REQUEST, Number"] == 1)
      );
      hidden                                            = !hidden;
      trigger_vars["VFRNAV_EFB_TOGGLE_REQUEST, Number"] = 0;
      INFO("Zero trigger sequence failed alternating toggle contract");
      REQUIRE((hidden == (press % 2 != 0)));
   }
}

void
CheckVisibilityCallback(std::string const& xml) {
   auto begin{xml.find(
     R"(<Update Frequency="60" InteractionModel="All">)", xml.find("ID=\"VFRNAV_VISIBILITY_SYNC\"")
   )};
   INFO("Visibility synchronization must run at 60Hz");
   REQUIRE((begin != std::string::npos));
   begin = xml.find('>', begin) + 1;
   auto code{xml.substr(begin, xml.find("</Update>", begin) - begin)};
   INFO("Editing must not hide the stock bracket");
   REQUIRE((code.find("MODE, Number) 0 &gt;") == std::string::npos));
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
            vars["L:1:XMLVAR_3D_EFB_Hidden"]            = expected;
         }
         for (unsigned frame{0}; frame < VISIBILITY_FRAMES; ++frame) {
            VisibilityUpdate(code, vars);
            INFO("Stock mount and VFRNav visibility must settle without flicker");
            REQUIRE(
              (vars["L:VFRNAV_EFB_HIDDEN, Number"] == expected
               && vars["L:1:XMLVAR_3D_EFB_Hidden"] == expected)
            );
            INFO("Visibility request must be acknowledged");
            REQUIRE((vars["L:VFRNAV_EFB_TOGGLE_REQUEST, Number"] == 0));
         }
         INFO("Only hiding should leave edit mode");
         REQUIRE((vars["L:VFRNAV_EFB_MODE, Number"] == (expected ? 0 : 2)));
      }
   }
}
}  // namespace

void
CheckVisibilityBehavior(RigContext const& ctx) {
   INFO("Expected single source tree");
   REQUIRE(
     (ctx.xml_.find("<CompileBehaviors version=\"2\">") != std::string::npos
      && ctx.xml_.find("<CompileBehaviors", ctx.xml_.find("<CompileBehaviors") + 1)
           == std::string::npos)
   );
   INFO("Mixed stock/source trees");
   REQUIRE(
     (ctx.xml_.find("<Behaviors") == std::string::npos
      && ctx.xml_.find("<IncludeBase") == std::string::npos)
   );
   INFO("Rig must not override the separate stock tablet-availability control");
   REQUIRE((ctx.xml_.find("XMLVAR_3D_EFB_TABLET_Hidden") == std::string::npos));
   INFO("Stock visibility limitation undisclosed");
   REQUIRE((ctx.xml_.find("outside-click hiding") != std::string::npos));
   INFO("Global hidden must gate the ancestor of stock child and gizmos");
   REQUIRE((
     ctx.xml_.find(
       R"(ID="VFRNAV_PARENT_VISIBILITY" Node="VFRNAV_X"><Visibility><Parameter><Code>(L:VFRNAV_EFB_HIDDEN, Number) !</Code>)"
     )
     != std::string::npos
   ));
   INFO("Toggle request must atomically flip hidden and clear request");
   REQUIRE(
     (ctx.xml_.find(
        "(L:VFRNAV_EFB_TOGGLE_REQUEST, Number) 0 != if{ (L:VFRNAV_EFB_HIDDEN, Number) ! "
        "(&gt;L:VFRNAV_EFB_HIDDEN, Number) 0 (&gt;L:VFRNAV_EFB_TOGGLE_REQUEST, Number)"
      )
      != std::string::npos)
   );
   INFO("Hiding must reset mode and invalidate drag anchors");
   REQUIRE(
     (ctx.xml_.find("(L:VFRNAV_EFB_HIDDEN, Number) if{ 0 (&gt;L:VFRNAV_EFB_MODE, Number)")
      != std::string::npos)
   );
   CheckVisibilityCallback(ctx.xml_);
   INFO("Visibility input preset must be instantiated");
   REQUIRE(
     (ctx.xml_.find("<Preset ID=\"VFRNAV_EFB_VISIBILITY_TOGGLE\">") != std::string::npos
      && ctx.xml_.find("<UseInputEvent ID=\"VFRNAV_EFB_INPUTS\"/>") != std::string::npos)
   );
   INFO("Missing configurable digital input action metadata");
   REQUIRE(
     (ctx.xml_.find(
        "<Binding Alias=\"VFRNAV_EFB_VISIBILITY_TOGGLE\"><Action><Type>DIGITAL</"
        "Type><TT_Name>TT:VFRNAV.EFB.PRESET_NAME</"
        "TT_Name><TT_Description>TT:VFRNAV.EFB.ACTION_NAME</TT_Description></Action>"
      )
      != std::string::npos)
   );
   INFO("Keyboard action must enqueue only on rising edge");
   REQUIRE(
     (ctx.xml_.find(
        "p0 0 != (O:VFRNAV_TOGGLE_HELD) ! and if{ 1 (&gt;L:VFRNAV_EFB_TOGGLE_REQUEST, Number) } "
        "p0 0 != (&gt;O:VFRNAV_TOGGLE_HELD)"
      )
      != std::string::npos)
   );
   INFO("Input diagnostics must capture every Set call and payload before the latch gate");
   REQUIRE(
     (ctx.xml_.find(
        "<Set><Code>(L:VFRNAV_EFB_INPUT_CALLS, Number) 1 + "
        "(&gt;L:VFRNAV_EFB_INPUT_CALLS, Number) p0 (&gt;L:VFRNAV_EFB_INPUT_VALUE, Number) "
        "p0 -1 == if{ 1 (&gt;L:VFRNAV_EFB_TOGGLE_REQUEST, Number) } els{ "
        "p0 0 != (O:VFRNAV_TOGGLE_HELD) ! and if{ "
      )
      != std::string::npos)
   );
}

void
CheckTriggerBehavior(RigContext const& ctx) {
   auto trigger_begin{ctx.xml_.find("<Preset ID=\"VFRNAV_EFB_VISIBILITY_TOGGLE\">")};
   auto trigger{
     ctx.xml_.substr(trigger_begin, ctx.xml_.find("</Preset>", trigger_begin) - trigger_begin)
   };
   auto trigger_code_begin{trigger.find("<Set>") + SET_TAG_PREFIX_LEN + CODE_TAG.size()};
   auto set_code{trigger.substr(
     trigger_code_begin, trigger.find("</Code>", trigger_code_begin) - trigger_code_begin
   )};
   auto sentinel_branch{set_code.find("p0 -1 == if{ ")};
   auto branch_begin{sentinel_branch + SENTINEL_BRANCH_PREFIX_LEN};
   auto branch_end{set_code.find(" } els{ ", branch_begin)};
   auto trigger_code{
     set_code.substr(0, sentinel_branch) + set_code.substr(branch_begin, branch_end - branch_begin)
   };
   INFO("Stable alias must map any payload to an ungated constant sentinel");
   REQUIRE(
     (trigger.find("<Binding Alias=\"VFRNAV_EFB_VISIBILITY_TOGGLE\">") != std::string::npos
      && trigger.find("<Parameters><Param>-1</Param></Parameters>") != std::string::npos
      && trigger_code.find("TOGGLE_HELD") == std::string::npos)
   );
   std::map<std::string, double> trigger_vars{};
   CheckTriggerSequence(trigger_code, trigger_vars);
}

void
CheckCycle(std::string const& callback, std::string const& cycle_mode) {
   for (auto const& instance : {"IMDefault", "IMDrag"}) {
      std::string opening{"<" + std::string{instance} + ">"};
      auto        start{callback.find(opening)};
      INFO("Frame and handles must share hidden-guarded mode cycle and drag invalidation");
      REQUIRE(
        (start != std::string::npos
         && callback.compare(start + opening.size(), cycle_mode.size(), cycle_mode) == 0)
      );
   }
   auto first{callback.find(cycle_mode)};
   auto second{callback.find(cycle_mode, first + cycle_mode.size())};
   INFO("Each input-model callback must contain exactly one mode cycle");
   REQUIRE(
     (second != std::string::npos
      && callback.find(cycle_mode, second + cycle_mode.size()) == std::string::npos)
   );
}
void
CheckSurfaceNode(
  RigContext const&  ctx,
  std::string const& name,
  std::string const& cycle_mode,
  std::size_t        node_index
) {
   auto const& node   = ctx.model_.nodes_.at(node_index);
   auto const& access = ctx.model_.accessors_;
   auto const& translation{Required(node.translation_)};
   auto        depth{translation.at(2)};
   INFO("Input proxy must sit in front of screen and behind handles");
   REQUIRE(
     (depth < tablet::RigInfo::SCREEN_SURFACE_Z
      && depth > tablet::RigInfo::SCREEN_SURFACE_Z - tablet::RigInfo::GIZMO_SURFACE_CLEARANCE)
   );
   auto const  material{ctx.model_.meshes_.at(Required(node.mesh_)).primitives_.at(0).material_};
   auto const& body_material{ctx.model_.materials_.at(material)};
   INFO("Proxy must not substitute procedural geometry for the stock tablet");
   REQUIRE((Required(body_material.extensions_).invisible_.enabled_));
   auto const position{
     ctx.model_.meshes_.at(Required(node.mesh_)).primitives_.at(0).attributes_.position_
   };
   auto const& bounds{access.at(position)};
   INFO("Proxy must cover the screen");
   REQUIRE(
     (std::abs(Required(bounds.max_).at(0) - PROXY_BOUND_X) < ANGLE_EPSILON
      && std::abs(Required(bounds.max_).at(1) - PROXY_BOUND_Y) < ANGLE_EPSILON)
   );
   auto component{ctx.xml_.find("<Component ID=\"INTERACT_" + name + "\"")};
   auto callback{ctx.xml_.substr(component, ctx.xml_.find("</Component>", component) - component)};
   CheckCycle(callback, cycle_mode);
   INFO("Edit guard must capture screen interactions and preserve right-click mode cycling");
   REQUIRE(
     (callback.find("<PrioritizeVCockpits>False</PrioritizeVCockpits>") != std::string::npos
      && callback.find(
           "<MouseFlags>LeftSingle+LeftDrag+LeftRelease+RightSingle+RightDrag+"
           "RightRelease+WheelUp+WheelDown</MouseFlags>"
         ) != std::string::npos)
   );
}
void
CheckFrameNode(
  RigContext const&   ctx,
  ModelSummary const& summary,
  std::string const&  name,
  std::string const&  cycle_mode,
  std::size_t         node_index,
  unsigned&           proxy_count
) {
   auto const& nodes = ctx.model_.nodes_;
   auto const& node  = nodes.at(node_index);
   ++proxy_count;
   auto const& p{Required(node.translation_)};
   INFO("Proxy covers native screen");
   REQUIRE((std::abs(p.at(0)) > PROXY_BOUND_X || std::abs(p.at(1)) > PROXY_BOUND_Y));
   INFO("Proxy detached");
   REQUIRE((summary.parents_.at(node_index) == 1));
   auto const& children{Required(nodes.at(summary.mount_).children_)};
   bool        found{false};
   for (auto const& c : children) {
      found |= Number(c) == node_index;
   }
   INFO("Proxy does not follow native tablet scale");
   REQUIRE((found));
   auto const mesh{Required(nodes.at(node_index).mesh_)};
   auto const material{ctx.model_.meshes_.at(mesh).primitives_.at(0).material_};
   INFO("Frame proxy must be invisible");
   REQUIRE(Required(ctx.model_.materials_.at(material).extensions_).invisible_.enabled_);
   auto component{ctx.xml_.find("<Component ID=\"INTERACT_" + name + "\"")};
   auto callback{ctx.xml_.substr(component, ctx.xml_.find("</Component>", component) - component)};
   CheckCycle(callback, cycle_mode);
   INFO("Proxy intercepts native left input");
   REQUIRE(
     (callback.find("<MouseFlags>RightSingle</MouseFlags>") != std::string::npos
      && callback.find("Left") == std::string::npos)
   );
   INFO("Right click must only cycle mode");
   REQUIRE((
     callback.find("REVISION") == std::string::npos && callback.find("1 + 4 %") != std::string::npos
   ));
}
void
CheckHandleShift(std::string const& callback) {
   INFO("Native Shift bridge must default nonfinite/unset values to normal gain");
   REQUIRE(
     (std::string(tablet::K_SHIFT_LVAR) == "VFRNAV_EFB_SHIFT"
      && callback.find(
           "(L:VFRNAV_EFB_SHIFT, Number) abs 1.7976931348623157e308 &lt;= "
           "(L:VFRNAV_EFB_SHIFT, Number) 0 != and (&gt;O:VFRNAV_CURRENT_SHIFT)"
         ) != std::string::npos)
   );
   INFO("Gain transitions must recapture current pose, mouse and Shift before editing");
   REQUIRE((
     callback.find("(O:VFRNAV_DRAG_SHIFT) (O:VFRNAV_CURRENT_SHIFT) != or if{ ") != std::string::npos
     && callback.find(
          "(&gt;O:VFRNAV_MOUSE_START) (O:VFRNAV_CURRENT_SHIFT) (&gt;O:VFRNAV_DRAG_SHIFT)"
        ) != std::string::npos
   ));
   for (double value :
        {0.,
         1.,
         -2.,
         std::numeric_limits<double>::max(),
         std::numeric_limits<double>::quiet_NaN(),
         std::numeric_limits<double>::infinity(),
         -std::numeric_limits<double>::infinity()}) {
      INFO("Shift finite guard mismatch");
      REQUIRE(
        ((std::abs(value) <= std::numeric_limits<double>::max() && value != 0)
         == (std::isfinite(value) && value != 0))
      );
   }
}

void
CheckHandleNode(
  RigContext const&        ctx,
  ModelSummary const&      summary,
  std::string const&       name,
  std::string const&       cycle_mode,
  std::size_t              node_index,
  std::array<unsigned, 3>& handle_counts
) {
   auto const& node = ctx.model_.nodes_.at(node_index);
   auto const& translation{Required(node.translation_)};
   INFO("Gizmo is not aligned with measured screen center/surface");
   REQUIRE(
     (std::abs(translation.at(0) - tablet::RigInfo::SCREEN_CENTER_X) < POSE_EPSILON
      && std::abs(translation.at(1) - tablet::RigInfo::SCREEN_CENTER_Y) < POSE_EPSILON
      && std::abs(
           translation.at(2) - tablet::RigInfo::SCREEN_SURFACE_Z
           + tablet::RigInfo::GIZMO_SURFACE_CLEARANCE
         ) < POSE_EPSILON)
   );
   auto component{ctx.xml_.find("<Component ID=\"INTERACT_" + name + "\"")};
   auto callback{ctx.xml_.substr(component, ctx.xml_.find("</Component>", component) - component)};
   int  mode{name.at(name.size() - 3) - '0'}, axis{name.back() - '0'};
   callback = std::regex_replace(callback, std::regex(R"(\s+)"), " ");
   ++handle_counts.at(static_cast<std::size_t>(mode - 1));
   INFO("Every moving handle must retain pointer capture after leaving its projected geometry");
   REQUIRE(
     (callback.find("<Lock>True</Lock><LockFlagsTemporary>LeftSingle</LockFlagsTemporary>")
        != std::string::npos
      && callback.find("<DragFlagsLockable>LeftDrag</DragFlagsLockable>") != std::string::npos)
   );
   INFO("Handles must not yield to native tablet input");
   REQUIRE(
     (callback.find("<PrioritizeVCockpits>False</PrioritizeVCockpits>") != std::string::npos)
   );
   CheckCycle(callback, cycle_mode);
   INFO("Every pickable handle must accept right click and preserve left drag lifecycle");
   REQUIRE(
     (callback.find(
        "<MouseFlags>LeftSingle+LeftDrag+LeftRelease+Lock+Unlock+RightSingle</MouseFlags>"
      )
      != std::string::npos)
   );
   if (mode == 2) {
      TestRotation(callback, axis);
      return;
   }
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
   CheckHandleShift(callback);
   if (mode == 1) {
      CheckMoveHandle(ctx, summary, node_index, axis, callback);
      return;
   }
   CheckDragHandle(callback, mode, axis);
}

void
CheckInteractionNodes(RigContext const& ctx, ModelSummary const& summary) {
   auto const&             nodes{ctx.model_.nodes_};
   unsigned                proxy_count{0};
   std::array<unsigned, 3> handle_counts{};
   std::string             cycle_mode{
     "(L:VFRNAV_EFB_HIDDEN, Number) ! (M:Event) 'RightSingle' scmi 0 == and if{ "
     "(L:VFRNAV_EFB_MODE, Number) 1 + 4 % (&gt;L:VFRNAV_EFB_MODE, Number) "
     "(L:VFRNAV_EFB_DRAG_CANCEL, Number) 1 + (&gt;L:VFRNAV_EFB_DRAG_CANCEL, Number) "
     "0 (&gt;O:VFRNAV_DRAG_ACTIVE) }"
   };
   for (std::size_t node_index{0}; node_index < nodes.size(); ++node_index) {
      auto const& node{nodes.at(node_index)};
      auto const& name{node.name_};
      if (name == "VFRNAV_EDIT_INPUT_SURFACE") {
         CheckSurfaceNode(ctx, name, cycle_mode, node_index);
      }
      if (name.starts_with("VFRNAV_FRAME_PROXY_")) {
         CheckFrameNode(ctx, summary, name, cycle_mode, node_index, proxy_count);
      }
      if (name.starts_with("VFRNAV_HANDLE_")) {
         CheckHandleNode(ctx, summary, name, cycle_mode, node_index, handle_counts);
      }
   }
   INFO("Missing authored frame perimeter proxies");
   REQUIRE((proxy_count == 4));
   INFO("Missing right-click coverage for move, rotate or proportional resize handles");
   REQUIRE((handle_counts == std::array<unsigned, 3>{3, 3, 1}));
}

}  // namespace transform_rig_test
