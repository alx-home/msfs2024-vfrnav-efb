/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright (c) 2026 Alexandre GARCIN
 */

#include "TransformRigTestSupport.h"

namespace transform_rig_test {

constexpr double FAST_ROTATE_GAIN{4.};

std::string
Read(fs::path const& path) {
   std::ifstream in{path, std::ios::binary};
   if (!in) {
      throw std::runtime_error("Missing test output: " + path.string());
   }
   return {std::istreambuf_iterator<char>{in}, std::istreambuf_iterator<char>{}};
}

Matrix
RigOrientation(std::array<double, 3> angles) {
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

namespace {
bool
ApplyUnary(std::string const& token, std::vector<double>& stack) {
   static std::map<std::string, double (*)(double)> const OPERATORS{
     {"dgrd",
      [](double value) {
         return value * std::acos(-1.) / DEGREES_PER_RADIAN;
      }},
     {"sin", static_cast<double (*)(double)>(std::sin)},
     {"cos", static_cast<double (*)(double)>(std::cos)},
     {"asin", static_cast<double (*)(double)>(std::asin)},
     {"sqrt", static_cast<double (*)(double)>(std::sqrt)},
     {"abs", static_cast<double (*)(double)>(std::abs)},
     {"rddg", [](double value) {
         return value * DEGREES_PER_RADIAN / std::acos(-1.);
      }}
   };
   auto const found = OPERATORS.find(token);
   if (found == OPERATORS.end()) {
      return false;
   }
   stack.back() = found->second(stack.back());
   return true;
}

bool
ApplyBinary(std::string const& token, std::vector<double>& stack) {
   static std::map<std::string, double (*)(double, double)> const OPERATORS{
     {"+",
      [](double a, double b) {
         return a + b;
      }},
     {"-",
      [](double a, double b) {
         return a - b;
      }},
     {"*",
      [](double a, double b) {
         return a * b;
      }},
     {"min",
      [](double a, double b) {
         return std::min(a, b);
      }},
     {"max",
      [](double a, double b) {
         return std::max(a, b);
      }},
     {"atg2",
      [](double a, double b) {
         return std::atan2(a, b);
      }},
     {"==",
      [](double a, double b) {
         return a == b ? 1. : 0.;
      }},
     {"&gt;",
      [](double a, double b) {
         return a > b ? 1. : 0.;
      }},
     {"&lt;", [](double a, double b) {
         return a < b ? 1. : 0.;
      }}
   };
   auto const found = OPERATORS.find(token);
   if (found == OPERATORS.end()) {
      return false;
   }
   {
      INFO("Local move RPN stack underflow");
      REQUIRE((stack.size() >= 2));
   }
   auto const b = stack.back();
   stack.pop_back();
   auto const a = stack.back();
   stack.pop_back();
   stack.push_back(found->second(a, b));
   return true;
}

double
ExpectedProduct(Matrix const& start, Matrix const& local, std::size_t row, std::size_t col) {
   double expected = 0;
   for (std::size_t k = 0; k < 3; ++k) {
      expected += start.at(row).at(k) * local.at(k).at(col);
   }
   return expected;
}

void
ApplyVisibilityStack(std::vector<double>& stack, std::string const& operation) {
   {
      INFO("Visibility RPN stack underflow");
      REQUIRE((stack.size() >= 2));
   }
   auto const right = stack.back();
   stack.pop_back();
   auto const left = stack.back();
   stack.pop_back();
   stack.push_back(
     operation == "=="    ? left == right
     : operation == "!="  ? left != right
     : operation == "and" ? left != 0 && right != 0
                          : left + right
   );
}

bool
ApplyVisibilityValue(
  std::string const&             token,
  std::map<std::string, double>& vars,
  std::vector<double>&           stack
) {
   if (token.starts_with(COMPARISON_GT_PREFIX)) {
      auto const key =
        token.substr(COMPARISON_GT_PREFIX.size(), token.size() - COMPARISON_GT_PREFIX.size() - 1);
      auto const value = stack.back();
      stack.pop_back();
      vars[key] = value;
      return true;
   }
   if (token.starts_with("(")) {
      stack.push_back(vars[token.substr(1, token.size() - 2)]);
      return true;
   }
   if (token == "!") {
      auto const value = stack.back();
      stack.pop_back();
      stack.push_back(value == 0 ? 1 : 0);
      return true;
   }
   if (token == "==" || token == "!=" || token == "and" || token == "+") {
      ApplyVisibilityStack(stack, token);
      return true;
   }
   return false;
}

void
ApplyVisibilityToken(
  std::string const&             token,
  std::map<std::string, double>& vars,
  std::vector<double>&           stack,
  std::vector<bool>&             branches,
  bool                           active
) {
   if (token == "if{") {
      bool condition{false};
      if (active) {
         {
            INFO("Visibility RPN stack underflow");
            REQUIRE((!stack.empty()));
         }
         condition = stack.back() != 0;
         stack.pop_back();
      }
      branches.push_back(condition);
      return;
   }
   if (token == "}") {
      {
         INFO("Unmatched visibility branch");
         REQUIRE((!branches.empty()));
      }
      branches.pop_back();
      return;
   }
   if (!active) {
      return;
   }
   if (!ApplyVisibilityValue(token, vars, stack)) {
      stack.push_back(std::stod(token));
   }
}
}  // namespace

void
CheckRotationBounds(double pitch, double heading, double bank) {
   INFO("Rotation escaped animation bounds");
   REQUIRE(
     (pitch >= -DEGREES_PER_RADIAN && pitch <= DEGREES_PER_RADIAN && heading >= -DEGREES_PER_RADIAN
      && heading <= DEGREES_PER_RADIAN && bank >= -DEGREES_PER_RADIAN && bank <= DEGREES_PER_RADIAN)
   );
}

void
CheckRotationResult(
  Matrix const&                start,
  std::array<double, 3> const& result,
  int                          axis,
  double                       delta,
  bool                         fast
) {
   auto const            heading = result.at(0);
   auto const            pitch   = result.at(1);
   auto const            bank    = result.at(2);
   auto const            actual  = RigOrientation({heading, pitch, bank});
   std::array<double, 3> increment{};
   increment.at(
     axis == 0   ? 1
     : axis == 1 ? 2
                 : 0
   )                = delta * (fast ? FAST_ROTATE_GAIN : 1.) * (axis == 1 ? -1. : 1.);
   auto const local = RigOrientation(increment);
   for (std::size_t row{0}; row < 3; ++row) {
      for (std::size_t col{0}; col < 3; ++col) {
         INFO("Rotation must compose around the current tablet-local axis");
         REQUIRE(
           (std::abs(ExpectedProduct(start, local, row, col) - actual.at(row).at(col))
            < ANGLE_EPSILON)
         );
      }
   }
   CheckRotationBounds(pitch, heading, bank);
}

void
TestRotation(std::string const& callback, int axis) {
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
            auto result{Transform(math, vars)};
            CheckRotationResult(
              RigOrientation(angles),
              {result.at(HEADING_REGISTER), result.at(PITCH_REGISTER), result.at(BANK_REGISTER)},
              axis,
              delta,
              fast
            );
            {
               INFO("Stationary rotation drifts");
               REQUIRE((Transform(math, vars) == result));
            }
         }
      }
   }
}

void
VisibilityUpdate(std::string const& code, std::map<std::string, double>& vars) {
   std::vector<double> stack{};
   std::vector<bool>   branches{};
   std::regex          tokens{R"(\([^)]*\)|\S+)"};
   for (std::sregex_iterator it{code.begin(), code.end(), tokens}, end{}; it != end; ++it) {
      auto token{it->str()};
      bool active{std::ranges::all_of(branches, [](bool b) {
         return b;
      })};
      ApplyVisibilityToken(token, vars, stack, branches, active);
   }
   {
      INFO("Visibility RPN stack imbalance");
      REQUIRE((stack.empty() && branches.empty()));
   }
}

double
Evaluate(std::string code, double start, double mouse, double mouseAnchor, bool fast) {
   code = std::regex_replace(
     code, std::regex(R"(\(O:VFRNAV_MOUSE_START\))"), std::to_string(mouseAnchor)
   );
   code = std::regex_replace(code, std::regex(R"(\(O:VFRNAV_DRAG_SHIFT\))"), fast ? "1" : "0");
   code = std::regex_replace(code, std::regex(R"(\(O:VFRNAV_DRAG_START\))"), std::to_string(start));
   code = std::regex_replace(code, std::regex(R"(\(M:Relative[XY]\))"), std::to_string(mouse));
   code = std::regex_replace(
     code, std::regex(R"(\(L:VFRNAV_EFB_[A-Z]+, Number\))"), std::to_string(start)
   );
   std::istringstream  input{code};
   std::vector<double> stack{};
   for (std::string token{}; input >> token;) {
      if (ApplyBinary(token, stack)) {
         continue;
      }
      if (token == "/") {
         {
            INFO("RPN stack underflow");
            REQUIRE((stack.size() >= 2));
         }
         auto const right = stack.back();
         stack.pop_back();
         auto const left = stack.back();
         stack.pop_back();
         stack.push_back(left / right);
         continue;
      }
      stack.push_back(std::stod(token));
   }
   {
      INFO("RPN stack imbalance");
      REQUIRE((stack.size() == 1));
   }
   return stack.back();
}

std::array<double, 3>
Move(
  std::string const&    code,
  double                mouse,
  double                heading,
  double                pitch,
  double                bank,
  double                mouseAnchor,
  bool                  fast,
  std::array<double, 3> anchor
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

void
ApplyTransformValue(
  std::string const&                   t,
  std::map<std::string, double> const& vars,
  TransformRegisters&                  regs,
  std::vector<double>&                 stack
) {
   INFO("Transform token: " << t);
   if (vars.contains(t)) {
      stack.push_back(vars.at(t));
      return;
   }
   if (t.starts_with("sp")) {
      regs.at(static_cast<std::size_t>(std::stoi(t.substr(2)))) = stack.back();
      stack.pop_back();
      return;
   }
   if (t.starts_with("l")) {
      stack.push_back(regs.at(static_cast<std::size_t>(std::stoi(t.substr(1)))));
      return;
   }
   if (ApplyUnary(t, stack) || ApplyBinary(t, stack)) {
      return;
   }
   stack.push_back(std::stod(t));
}

void
ApplyTransformToken(
  std::string const&                   t,
  std::map<std::string, double> const& vars,
  TransformRegisters&                  regs,
  std::vector<double>&                 stack,
  std::vector<bool>&                   branches,
  bool                                 active,
  bool&                                closed_branch
) {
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
      return;
   }
   if (t == "}") {
      {
         INFO("Unmatched transform branch");
         REQUIRE((!branches.empty()));
      }
      closed_branch = branches.back();
      branches.pop_back();
      return;
   }
   if (t == "els{") {
      branches.push_back(!closed_branch);
      return;
   }
   if (!active) {
      return;
   }
   ApplyTransformValue(t, vars, regs, stack);
}

TransformRegisters
Transform(std::string const& code, std::map<std::string, double> const& vars) {
   TransformRegisters  regs{};
   std::vector<double> stack{};
   std::vector<bool>   branches{};
   bool                closed_branch{false};
   std::regex          tokens{R"(\([^)]*\)|\S+)"};
   for (std::sregex_iterator it{code.begin(), code.end(), tokens}, end{}; it != end; ++it) {
      auto t{it->str()};
      bool active{std::ranges::all_of(branches, [](bool b) {
         return b;
      })};
      ApplyTransformToken(t, vars, regs, stack, branches, active, closed_branch);
   }
   INFO("Transform math leaks stack");
   REQUIRE((stack.empty() && branches.empty()));
   return regs;
}

}  // namespace transform_rig_test
