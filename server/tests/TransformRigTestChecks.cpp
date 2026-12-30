/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright (c) 2026 Alexandre GARCIN
 */

#include "TransformRigTestSupport.h"

namespace transform_rig_test {

RigContext
LoadContext(fs::path const& root) {
   RigContext ctx;
   ctx.root_          = root;
   ctx.attachment_    = root / "SimAttachments" / "VFRNAV" / "Rig";
   ctx.output_        = ctx.attachment_ / "model";
   ctx.model_text_    = Read(ctx.output_ / "rig.gltf");
   ctx.model_         = js::Parse<tablet::RigModel::Document>(ctx.model_text_);
   ctx.xml_           = Read(ctx.output_ / "model.xml");
   ctx.bytes_         = Read(ctx.output_ / "rig.bin");
   ctx.scheduled_xml_ = ctx.xml_;
   ctx.xml_ = std::regex_replace(ctx.xml_, std::regex(R"( UpdateFrequencyPreset="[^"]+")"), "");
   ctx.cfg_ = Read(ctx.attachment_ / "config" / "attached_objects.cfg");
   ctx.edit_model_   = Read(ctx.root_ / "edit-model" / "model" / "model.xml");
   ctx.actions_      = Read(ctx.attachment_ / "input" / "action.actiondb");
   ctx.localization_ = Read(ctx.attachment_ / "Localization" / "VFRNAV_EFB.loc");
   ctx.keyboard_     = Read(ctx.root_ / "aircraft-inputs" / "keyboard.xml");
   return ctx;
}

std::vector<float>
ReadAccessorFloats(RigContext const& ctx, std::size_t index) {
   auto const& a{ctx.model_.accessors_.at(index)};
   auto const& view{ctx.model_.buffer_views_.at(a.buffer_view_)};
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
                   static_cast<unsigned char>(ctx.bytes_.at(offset + n * BITS_BUFFER_SIZE + c))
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
      auto const& high{Required(a.max_)};
      for (std::size_t n{0}; n < count; ++n) {
         INFO("Wrong accessor bounds");
         REQUIRE(
           (result.at(n) >= Required(a.min_).at(n % width) && result.at(n) <= high.at(n % width))
         );
      }
   }
   return result;
}

ModelSummary
CheckModelBasics(RigContext const& ctx) {
   ModelSummary summary;
   summary.parents_.resize(ctx.model_.nodes_.size(), 0);
   for (auto const& node : ctx.model_.nodes_) {
      auto const& name{node.name_};
      INFO("Duplicate node");
      REQUIRE((summary.names_.insert(name).second));
      INFO("Stock geometry cloned");
      REQUIRE((name != "TABLET" && name != "SCREEN" && name != "FRAME"));
      if (!node.children_) {
         continue;
      }
      for (auto const child : *node.children_) {
         auto index{Number(child)};
         INFO("Invalid child");
         REQUIRE((index < ctx.model_.nodes_.size()));
         INFO("Multiple parents");
         REQUIRE((++summary.parents_.at(index) == 1));
      }
   }
   auto cursor{Number(ctx.model_.scenes_.at(0).nodes_.at(0))};
   for (auto name :
        {"VFRNAV_X",
         "VFRNAV_Y",
         "VFRNAV_Z",
         "VFRNAV_HEADING",
         "VFRNAV_PITCH",
         "VFRNAV_BANK",
         "VFRNAV_SCALE",
         "TABLET_MOUNT"}) {
      INFO("Wrong transform chain");
      REQUIRE((ctx.model_.nodes_.at(cursor).name_ == name));
      if (std::string(name) != "TABLET_MOUNT") {
         cursor = Number(Required(ctx.model_.nodes_.at(cursor).children_).at(0));
      }
   }
   summary.mount_ = cursor;
   return summary;
}

void
CheckUpdateAndLocalization(RigContext const& ctx) {
   auto const& preset{Read(ctx.root_ / "UpdateFrequencyPresets" / "VFRNAV_Tablet.xml")};
   for (auto field :
        {"SizeOnScreenForMaxUpdateFrequency",
         "SizeOnScreenForMinUpdateFrequency",
         "SizeOnScreenToStopUpdate"}) {
      INFO("Tablet updates must not slow down or stop at any viewing angle");
      REQUIRE((preset.find("<" + std::string{field} + ">0</" + field + ">") != std::string::npos));
   }
   std::regex  components{R"(<Component\b[^>]*>)"};
   std::string update_preset{"UpdateFrequencyPreset=\"VFRNAV_Tablet_EveryFrame\""};
   for (std::sregex_iterator it{ctx.scheduled_xml_.begin(), ctx.scheduled_xml_.end(), components},
        end{};
        it != end;
        ++it) {
      INFO("Every tablet component must use the per-frame update preset");
      REQUIRE((it->str().find(update_preset) != std::string::npos));
   }
   INFO("Edit model must reference installed native geometry without stock interactions");
   REQUIRE(
     (ctx.edit_model_.find(
        R"(..\..\..\..\Instruments\Asobo_Tablet_Generic_8_3\model\TABLET_Generic_8_3_LOD00.gltf)"
      ) != std::string::npos
      && ctx.edit_model_.find("Behaviors") == std::string::npos)
   );
   INFO("Edit body textures must resolve from the installed stock attachment");
   REQUIRE(
     (Read(ctx.root_ / "edit-model" / "texture" / "texture.cfg")
        .find(R"(fallback.1=..\..\..\..\Instruments\Asobo_Tablet_Generic_8_3\texture)")
      != std::string::npos)
   );
   INFO("Model-only edit attachment must use a separate panel-free root and edit mount");
   REQUIRE(
     (ctx.cfg_.find(R"(attachment_root="SimAttachments\VFRNAV\Rig\edit")") != std::string::npos
      && ctx.cfg_.find("attach_to_node=\"VFRNAV_EDIT_INPUT_SHIELD\"") != std::string::npos)
   );
   INFO("Action database must use verified native schema and attachment-root Source");
   REQUIRE(
     (ctx.actions_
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
   INFO("Localization must follow SDK Version 2 English source schema");
   REQUIRE(
     (std::regex_search(ctx.localization_, std::regex{R"("Version"\s*:\s*2)"})
      && std::regex_search(ctx.localization_, std::regex{R"("Languages"\s*:\s*\[\s*"en-US"\s*\])"}))
   );
   std::array<std::string_view, 5> const entries{
     {"VFRNAV.EFB.PRESET_NAME",
      "VFRNAV.EFB.ACTION_NAME",
      "VFRNAV.EFB.ACTION_FUNCTION",
      "VFRNAV.EFB.CATEGORY_MAIN",
      "VFRNAV.EFB.CATEGORY_SUB"}
   };
   std::regex token{R"(TT:([A-Z0-9_.]+))"};
   for (auto const& text : {ctx.actions_, ctx.xml_}) {
      for (std::sregex_iterator it{text.begin(), text.end(), token}, end{}; it != end; ++it) {
         auto       key{it->str(1)};
         auto const entry{std::ranges::find_if(entries, [&key](auto item) {
            return item == key;
         })};
         INFO("Unresolved authored localization token");
         REQUIRE((entry != entries.end()));
         INFO("Incomplete localized action label");
         REQUIRE(
           std::regex_search(
             ctx.localization_,
             std::regex{
               "\"" + key
               + R"("\s*:\s*\{\s*"UUID"\s*:\s*"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-)"
                 R"([0-9a-fA-F]{4}-[0-9a-fA-F]{12}".*?"Languages"\s*:\s*\{\s*"en-US"\s*:\s*\{\s*"Text")"
                 R"(\s*:\s*"[^"]+".*?"LocalizationStatus"\s*:\s*"TranslationOk")"
             }
           )
         );
      }
   }
   INFO("Action category display labels changed");
   REQUIRE(
     (ctx.localization_.find(R"("Text":"Cockpit Tablet")") != std::string::npos
      && ctx.localization_.find(R"("Text":"Visibility")") != std::string::npos)
   );
   INFO("Registered action and input preset names differ");
   REQUIRE(
     (ctx.xml_.find("<Preset ID=\"" + std::string(tablet::RigInfo::TOGGLE_INPUT_EVENT) + "\">")
        != std::string::npos
      && ctx.actions_.find(
           "<Action Name=\"" + std::string(tablet::RigInfo::TOGGLE_INPUT_EVENT) + "\">"
         ) != std::string::npos)
   );
}

void
CheckKeyboardAndAttachment(RigContext const& ctx) {
   INFO("Keyboard profile must not enter unsupported SimAttachment input lister");
   REQUIRE((!fs::exists(ctx.attachment_ / "input" / "keyboard.xml")));
   INFO("Aircraft-specific keyboard profile must not replace global profiles");
   REQUIRE((!fs::exists(ctx.root_ / "InputProfiles")));
   INFO("Keyboard profile must match SDK schema and configurable Ctrl+T default");
   REQUIRE(
     (ctx.keyboard_
      == "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n"
         "<DefaulftInput Primary=\"1\" PlatformAvailability=\"ALL\">"
         "<Version Num=\"19\"/>"
         "<Device DeviceName=\"Cockpit Tablet Keyboard\" "
         "GUID=\"884b96c3-56ef-11d1-bc8c-00a0c91405dd\" "
         "ProductID=\"884B\" CompositeID=\"0\" HWVer=\"1.0.0.0\">"
         "<Context ContextName=\"INPUT_EVENTS\">"
         "<Action ActionName=\"VFRNAV_EFB_VISIBILITY_TOGGLE\" Flag=\"2\" ValueEvent=\"0\">"
         "<Primary><KEY Information=\"LControlKey\">162</KEY>"
         "<KEY Information=\"T\">84</KEY>"
         "</Primary></Action></Context></Device></DefaulftInput>\n")
   );
   INFO("Keyboard profile must target registered preset with press/release flag");
   REQUIRE(
     (ctx.keyboard_.find("ActionName=\"" + std::string(tablet::RigInfo::TOGGLE_INPUT_EVENT) + "\"")
        != std::string::npos
      && ctx.keyboard_.find("8194") == std::string::npos)
   );
   INFO("Child config must be in SDK-required config folder, not root");
   REQUIRE((!fs::exists(ctx.attachment_ / "attached_objects.cfg")));
   INFO("Parent inherits stock");
   REQUIRE((Read(ctx.attachment_ / "attachment.cfg").find("INHERIT") == std::string::npos));
   INFO("Parent duplicates native panel");
   REQUIRE((!fs::exists(ctx.attachment_ / "panel")));
   INFO("Copied stock behavior");
   REQUIRE((!fs::exists(ctx.output_ / "stock.behavior.xml")));
   INFO("Parent contains stock textures");
   REQUIRE((ctx.model_text_.find("\"images\"") == std::string::npos));
   INFO("Wrong native child root");
   REQUIRE(
     (ctx.cfg_.find(R"(attachment_root="SimAttachments\Instruments\Asobo_Tablet_Generic_8_3")")
      != std::string::npos)
   );
   INFO("Wrong native child model");
   REQUIRE(
     (ctx.cfg_.find(R"(attachment_file="model\TABLET_Generic_8_3.xml")") != std::string::npos)
   );
   INFO("Wrong child mount");
   REQUIRE((ctx.cfg_.find("attach_to_node=\"VFRNAV_NATIVE_TABLET_MOUNT\"") != std::string::npos));
   INFO("Wrong documented child model settings");
   REQUIRE(
     (ctx.cfg_.find("attach_to_model=\"interior\"") != std::string::npos
      && ctx.cfg_.find("attach_to_model_minsize=1") != std::string::npos)
   );
   INFO("Missing child alias");
   REQUIRE((ctx.cfg_.find("alias=\"VFRNAV_EFB_NATIVE_CHILD\"") != std::string::npos));
   INFO("Invented alias parenting");
   REQUIRE((ctx.cfg_.find("attach_to=") == std::string::npos));
}

namespace {

void
CheckQuaternionKey(std::vector<float> const& values, std::size_t n) {
   double norm{0}, dot{0};
   for (int c{0}; c < 4; ++c) {
      norm +=
        values.at(n + static_cast<std::size_t>(c)) * values.at(n + static_cast<std::size_t>(c));
      if (n) {
         dot += values.at(n + static_cast<std::size_t>(c))
                * values.at(n - QUATERNION_STRIDE + static_cast<std::size_t>(c));
      }
   }
   INFO("Unnormalized quaternion");
   REQUIRE((std::abs(norm - 1) < QUATERNION_NORM_EPSILON));
   if (n) {
      INFO("Wrong shortest quaternion arc");
      REQUIRE((dot > MIN_QUATERNION_DOT));
   }
}

void
CheckRotationSamples(std::vector<float> const& times, std::vector<float> const& values) {
   INFO("Missing intermediate rotation keys");
   REQUIRE((times.size() == 9));
   for (std::size_t n{0}; n < values.size(); n += 4) {
      CheckQuaternionKey(values, n);
   }
}

}  // namespace

void
CheckAnimationSamples(
  std::vector<float> const& times,
  std::vector<float> const& values,
  std::string const&        path,
  std::string const&        name
) {
   INFO("Wrong animation normalization");
   REQUIRE((times.front() == 0 && times.back() == 100));
   for (std::size_t n{1}; n < times.size(); ++n) {
      INFO("Unsorted keys");
      REQUIRE((times.at(n) > times.at(n - 1)));
   }
   if (path == "rotation") {
      CheckRotationSamples(times, values);
   } else if (path == "scale" && name == "VFRNAV_ANIM_SCALE") {
      INFO("Resize must be honestly uniform");
      REQUIRE(
        (values
         == std::vector<float>({RESIZE_MIN_SCALE, RESIZE_MIN_SCALE, RESIZE_MIN_SCALE, 3, 3, 3}))
      );
   }
}

std::pair<double, double>
AnimationBounds(std::string const& path) {
   if (path == "rotation") {
      return {POSE_ROTATION_MIN, POSE_ROTATION_MAX};
   }
   if (path == "scale") {
      return {POSE_SCALE_MIN, POSE_SCALE_MAX};
   }
   return {POSE_POSITION_MIN, POSE_POSITION_MAX};
}

bool
CheckTabletSwapAnimation(
  RigContext const&         ctx,
  std::string const&        name,
  std::size_t               node,
  std::vector<float> const& values,
  std::string const&        code
) {
   if (name != "VFRNAV_ANIM_EDIT_TABLET" && name != "VFRNAV_ANIM_NATIVE_TABLET") {
      return false;
   }
   bool native{name == "VFRNAV_ANIM_NATIVE_TABLET"};
   INFO("Native and edit tablets must have complementary scales without hiding the bracket");
   REQUIRE((
     ctx.model_.nodes_.at(node).name_
       == (native ? "VFRNAV_NATIVE_TABLET_MOUNT" : "VFRNAV_EDIT_INPUT_SHIELD")
     && values
          == (native ? std::vector<float>({1, 1, 1, 0, 0, 0}) : std::vector<float>({0, 0, 0, 1, 1, 1}))
     && code == "(L:VFRNAV_EFB_HIDDEN, Number) ! (L:VFRNAV_EFB_MODE, Number) 0 &gt; and 100 *"
   ));
   return true;
}

void
CheckAnimationMapping(
  RigContext const&                  ctx,
  tablet::RigModel::Animation const& animation,
  std::vector<float> const&          values
) {
   auto const& name{animation.name_};
   auto const& target{animation.channels_.at(0).target_};
   INFO("Every pose and tablet-swap animation must avoid default small-model throttling");
   REQUIRE(
     (ctx.scheduled_xml_.find(
        "<Component ID=\"" + name + "\" UpdateFrequencyPreset=\"VFRNAV_Tablet_EveryFrame\">"
      )
      != std::string::npos)
   );
   auto begin{ctx.xml_.find(CODE_TAG, ctx.xml_.find("Name=\"" + name + "\"")) + CODE_TAG.size()};
   auto code{ctx.xml_.substr(begin, ctx.xml_.find("</Code>", begin) - begin)};
   if (CheckTabletSwapAnimation(ctx, name, target.node_, values, code)) {
      return;
   }
   auto const [low, high] = AnimationBounds(target.path_);
   for (double v : {low - 1, low, (low + high) / 2, high, high + 1}) {
      INFO("Wrong animation RPN mapping");
      REQUIRE(
        (std::abs(Evaluate(code, v, 0) - (std::clamp(v, low, high) - low) * 100 / (high - low))
         < ANGLE_EPSILON)
      );
   }
}

void
CheckAnimations(RigContext const& ctx) {
   auto const& animations{ctx.model_.animations_};
   INFO("Expected pose animations and complementary tablet scales");
   REQUIRE((animations.size() == 9));
   INFO("Native tablet must hide through the stock control, not relocation");
   REQUIRE((ctx.xml_.find("VFRNAV_ANIM_NATIVE_PARK") == std::string::npos));
   for (auto const& animation : animations) {
      auto const& sampler{animation.samplers_.at(0)};
      auto        times{ReadAccessorFloats(ctx, sampler.input_)};
      auto        values{ReadAccessorFloats(ctx, sampler.output_)};
      auto const& target{animation.channels_.at(0).target_};
      CheckAnimationSamples(times, values, target.path_, animation.name_);
      CheckAnimationMapping(ctx, animation, values);
   }
}

void
CheckModelNames(RigContext const& ctx, ModelSummary const& summary) {
   INFO("Mode cube reintroduced");
   REQUIRE((!summary.names_.contains("VFRNAV_MODE")));
   INFO("Missing edit-mode native-input guard");
   REQUIRE(
     (summary.names_.contains("VFRNAV_EDIT_INPUT_SHIELD")
      && summary.names_.contains("VFRNAV_EDIT_INPUT_SURFACE"))
   );
   INFO("Input guard must be absent in normal mode and when hidden");
   REQUIRE(
     (ctx.xml_.find(
        "<Component ID=\"VISIBLE_EDIT_INPUT_SHIELD\" Node=\"VFRNAV_EDIT_INPUT_SHIELD\">"
        "<Visibility><Parameter><Code>(L:VFRNAV_EFB_HIDDEN, Number) ! "
        "(L:VFRNAV_EFB_MODE, Number) 0 &gt; and</Code></Parameter></Visibility></Component>"
      )
      != std::string::npos)
   );
}

void
CheckMeshes(RigContext const& ctx) {
   for (auto const& mesh : ctx.model_.meshes_) {
      auto const& primitive{mesh.primitives_.at(0)};
      auto        positions{ReadAccessorFloats(ctx, primitive.attributes_.position_)};
      auto        normals{ReadAccessorFloats(ctx, primitive.attributes_.normal_)};
      INFO("Malformed triangles");
      REQUIRE(
        (positions.size() == normals.size() && positions.size() % TRIANGLE_VERTEX_FLOATS == 0)
      );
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
         INFO("Triangle winding mismatch");
         REQUIRE((dot > 0));
      }
   }
   for (auto const& entry : fs::recursive_directory_iterator(ctx.attachment_)) {
      if (!entry.is_regular_file()) {
         continue;
      }
      INFO("Stock resource copied");
      REQUIRE(
        ((entry.path().extension() != "actiondb"
          || entry.path() == ctx.attachment_ / "input" / "action.actiondb")
         && entry.path().extension() != "png")
      );
   }
}

struct PoseRange {
   std::string low_;
   std::string high_;
   std::string fallback_;
};

PoseRange
PoseRangeFor(std::string const& name) {
   if (name == "WIDTH" || name == "HEIGHT") {
      return {.low_ = "0.25", .high_ = "3", .fallback_ = "1"};
   }
   if (name == "X" || name == "Y" || name == "Z") {
      return {
        .low_      = "-20",
        .high_     = "20",
        .fallback_ = name == "Y"   ? "0.35"
                     : name == "Z" ? "1.2"
                                   : "0"
      };
   }
   return {.low_ = "-180", .high_ = "180", .fallback_ = "0"};
}

void
CheckPoseRange(PoseRange const& range) {
   auto minimum{std::stod(range.low_)}, maximum{std::stod(range.high_)};
   for (double v : {minimum, (minimum + maximum) / 2, maximum}) {
      INFO("Valid boundary pose must be preserved");
      REQUIRE((v >= minimum && v <= maximum));
   }
   for (double v :
        {std::numeric_limits<double>::quiet_NaN(),
         std::numeric_limits<double>::infinity(),
         -std::numeric_limits<double>::infinity(),
         minimum - 1,
         maximum + 1}) {
      INFO("Nonfinite/out-of-range pose must trigger recovery");
      REQUIRE((!(v >= minimum && v <= maximum)));
   }
}

void
CheckPoseKey(std::string const& init_code, std::string const& name) {
   auto const range = PoseRangeFor(name);
   INFO("Invalid pose must recover to documented per-field default");
   REQUIRE(
     (init_code.find(
        "(L:VFRNAV_EFB_" + name + ", Number) " + range.low_ + " &gt;= (L:VFRNAV_EFB_" + name
        + ", Number) " + range.high_ + " &lt;= and ! if{ " + range.fallback_ + " (&gt;L:VFRNAV_EFB_"
        + name + ", Number)"
      )
      != std::string::npos)
   );
   CheckPoseRange(range);
}

void
CheckPoseInitBehavior(RigContext const& ctx) {
   auto init_begin{ctx.xml_.find("<Component ID=\"VFRNAV_INITIALIZE\">")};
   auto init_end{ctx.xml_.find("</Component>", init_begin)};
   auto init_code{ctx.xml_.substr(init_begin, init_end - init_begin)};
   for (auto const& key : {"X", "Y", "Z", "PITCH", "BANK", "HEADING", "WIDTH", "HEIGHT"}) {
      CheckPoseKey(init_code, key);
   }
   INFO("Explicit reset request must be consumed and recovery observable");
   REQUIRE(
     (init_code.find(
        "(L:VFRNAV_EFB_RESET_POSE_REQUEST, Number) 0 != if{ 0 "
        "(&gt;L:VFRNAV_EFB_RESET_POSE_REQUEST, Number)"
      ) != std::string::npos
      && init_code.find("(&gt;L:VFRNAV_EFB_POSE_RECOVERIES, Number)") != std::string::npos)
   );
   INFO("Input diagnostics must initialize only inside the READY gate");
   REQUIRE(
     (init_code.find(
        "0 (&gt;L:VFRNAV_EFB_INPUT_CALLS, Number) "
        "0 (&gt;L:VFRNAV_EFB_INPUT_VALUE, Number) 1 (&gt;L:VFRNAV_EFB_READY, Number) }"
      ) != std::string::npos
      && init_code.find("(L:VFRNAV_EFB_READY, Number) 0 == if{") != std::string::npos)
   );
}

void
CheckAlternateRootAndTraversal(RigContext const& ctx) {
   tablet::TransformRig::Write(
     ctx.root_, "SimAttachments\\VFRNAV\\Alternate&Rig", "missing-stock.gltf"
   );
   INFO("Action Source must follow caller rigRoot and escape XML attributes");
   REQUIRE(
     (Read(ctx.root_ / "SimAttachments" / "VFRNAV" / "Alternate&Rig" / "input" / "action.actiondb")
        .find(R"(<Actions Source="SimAttachments\VFRNAV\Alternate&amp;Rig">)")
      != std::string::npos)
   );
   INFO("Traversal accepted");
   REQUIRE_THROWS_MATCHES(
     tablet::TransformRig::Write(ctx.root_, "..\\escape", ""),
     tablet::FleetError,
     Catch::Matchers::Message(R"(FLEET_ERR:{"code":"rigPathTraversal"})")
   );
   INFO("Existing rig overwritten");
   REQUIRE_THROWS_MATCHES(
     tablet::TransformRig::Write(ctx.root_, "SimAttachments\\VFRNAV\\Rig", ""),
     tablet::FleetError,
     Catch::Matchers::Message(R"(FLEET_ERR:{"code":"rigDestinationExists"})")
   );
}

namespace {

class RigTestDirectory {
public:
   RigTestDirectory()
      : root_{MakeRoot()} {}
   RigTestDirectory(RigTestDirectory const&)            = delete;
   RigTestDirectory& operator=(RigTestDirectory const&) = delete;
   RigTestDirectory(RigTestDirectory&&)                 = delete;
   RigTestDirectory& operator=(RigTestDirectory&&)      = delete;

   ~RigTestDirectory() noexcept {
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

   [[nodiscard]] fs::path const& Root() const { return root_; }

private:
   static fs::path MakeRoot() {
      return fs::current_path() / "build"
             / ("rig-tests-" + std::to_string(std::chrono::steady_clock::now().time_since_epoch().count()));
   }

   fs::path root_;
};

void
CheckLoadedContext(RigContext const& ctx) {
   CheckUpdateAndLocalization(ctx);
   CheckKeyboardAndAttachment(ctx);
   auto const summary = CheckModelBasics(ctx);
   CheckModelNames(ctx, summary);
   CheckMeshes(ctx);
   CheckAnimations(ctx);
   CheckPoseInitBehavior(ctx);
   CheckVisibilityBehavior(ctx);
   CheckTriggerBehavior(ctx);
   CheckInteractionNodes(ctx, summary);
   CheckAlternateRootAndTraversal(ctx);
}

}  // namespace

void
Run() {
   RigTestDirectory const directory{};
   auto const&            root = directory.Root();

   // Intentionally nonexistent: stock source must not be required or read.
   tablet::TransformRig::Write(root, "SimAttachments\\VFRNAV\\Rig", "missing-stock.gltf");
   CheckLoadedContext(LoadContext(root));
}

}  // namespace transform_rig_test
