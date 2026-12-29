/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright © 2024 Alexandre GARCIN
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

#include <catch2/catch_test_macros.hpp>

#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <random>
#include <regex>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>

#ifdef _WIN32
#   include <windows.h>
#else
#   include <cerrno>
#   include <fcntl.h>
#   include <sys/wait.h>
#   include <unistd.h>
#endif

namespace {
namespace fs = std::filesystem;

constexpr int         MAX_SCRATCH_ATTEMPTS{100};
constexpr unsigned    HEX_LETTER_OFFSET{10};
constexpr std::size_t PENDING_CHANGE_START{4};
constexpr std::size_t PENDING_CHANGE_END{9};

#ifdef _WIN32
std::string
Quote(const std::string& value) {
   if (value.find_first_of("\"%!\r\n") != std::string::npos) {
      throw std::runtime_error("Unsupported character in process argument");
   }
   return "\"" + value + "\"";
}
#endif

struct Scratch {
   fs::path path_;
   Scratch() {
      std::random_device random;
      for (int attempt = 0; attempt < MAX_SCRATCH_ATTEMPTS; ++attempt) {
         path_ = fs::path(VFRNAV_JS_SCRATCH)
                 / ("js-integration-" + std::to_string(random()) + "-" + std::to_string(random()));
         std::error_code error;
         if (fs::create_directory(path_, error)) {
            return;
         }
         if (error) {
            throw std::runtime_error("Cannot create isolated test directory: " + error.message());
         }
      }
      throw std::runtime_error("Cannot allocate isolated test directory");
   }
   ~Scratch() {
      try {
         std::error_code error;
         fs::remove_all(path_, error);
         if (error) {
            static_cast<void>(std::fputs("Cannot clean Node test directory: ", stderr));
            static_cast<void>(std::fputs(error.message().c_str(), stderr));
            static_cast<void>(std::fputc('\n', stderr));
         }
      } catch (std::exception const& error) {
         static_cast<void>(std::fputs("Cannot clean Node test directory: ", stderr));
         static_cast<void>(std::fputs(error.what(), stderr));
         static_cast<void>(std::fputc('\n', stderr));
      } catch (...) {
         static_cast<void>(std::fputs("Cannot clean Node test directory\n", stderr));
      }
   }
   Scratch(Scratch const&)            = delete;
   Scratch& operator=(Scratch const&) = delete;
   Scratch(Scratch&&)                 = delete;
   Scratch& operator=(Scratch&&)      = delete;
};

std::string
Read(const fs::path& path) {
   std::ifstream input(path, std::ios::binary);
   if (!input) {
      throw std::runtime_error("Cannot read Node output: " + path.string());
   }
   return {std::istreambuf_iterator<char>(input), std::istreambuf_iterator<char>()};
}

std::string
Decode(const std::string& line) {
   if (line.size() % 2) {
      throw std::runtime_error("Invalid observation encoding");
   }
   auto nibble = [](char c) -> unsigned {
      if (c >= '0' && c <= '9') {
         return c - '0';
      }
      if (c >= 'a' && c <= 'f') {
         return c - 'a' + HEX_LETTER_OFFSET;
      }
      throw std::runtime_error("Invalid observation encoding");
   };
   std::string result;
   for (std::size_t i = 0; i < line.size(); i += 2) {
      result.push_back(static_cast<char>((nibble(line.at(i)) << 4) | nibble(line.at(i + 1))));
   }
   return result;
}

#ifdef _WIN32
int
RunNode(
  const fs::path&    output,
  const fs::path&    errors,
  const std::string& adapter,
  const std::string& scenario,
  const std::string& input,
  const fs::path&    scratch
) {
   const auto command = Quote(VFRNAV_NODE_EXECUTABLE) + " " + Quote(adapter) + " " + Quote(scenario)
                        + " " + Quote(input) + " " + Quote(scratch.string());
   std::vector<char> command_line(command.begin(), command.end());
   command_line.push_back('\0');

   SECURITY_ATTRIBUTES attributes{};
   attributes.nLength        = sizeof(attributes);
   attributes.bInheritHandle = TRUE;

   auto open_output = [&attributes](const fs::path& path) -> HANDLE {
      auto const name = path.string();
      return CreateFileA(
        name.c_str(),
        GENERIC_WRITE,
        FILE_SHARE_READ | FILE_SHARE_WRITE,
        &attributes,
        CREATE_ALWAYS,
        FILE_ATTRIBUTE_NORMAL,
        nullptr
      );
   };
   auto const output_file = open_output(output);
   if (output_file == INVALID_HANDLE_VALUE) {
      throw std::runtime_error("Cannot create Node stdout file");
   }

   auto const error_file = open_output(errors);
   if (error_file == INVALID_HANDLE_VALUE) {
      CloseHandle(output_file);
      throw std::runtime_error("Cannot create Node stderr file");
   }

   auto const input_file = CreateFileA(
     "NUL",
     GENERIC_READ,
     FILE_SHARE_READ | FILE_SHARE_WRITE,
     &attributes,
     OPEN_EXISTING,
     FILE_ATTRIBUTE_NORMAL,
     nullptr
   );
   if (input_file == INVALID_HANDLE_VALUE) {
      CloseHandle(output_file);
      CloseHandle(error_file);
      throw std::runtime_error("Cannot open Node stdin");
   }

   STARTUPINFOA startup{};
   startup.cb         = sizeof(startup);
   startup.dwFlags    = STARTF_USESTDHANDLES;
   startup.hStdInput  = input_file;
   startup.hStdOutput = output_file;
   startup.hStdError  = error_file;

   PROCESS_INFORMATION process{};
   auto const          created = CreateProcessA(
     nullptr, command_line.data(), nullptr, nullptr, TRUE, 0, nullptr, nullptr, &startup, &process
   );

   CloseHandle(input_file);
   if (created == 0) {
      const auto error = GetLastError();
      CloseHandle(output_file);
      CloseHandle(error_file);
      throw std::runtime_error("Cannot start Node: " + std::to_string(error));
   }

   WaitForSingleObject(process.hProcess, INFINITE);
   DWORD exit_code = 0;
   GetExitCodeProcess(process.hProcess, &exit_code);
   CloseHandle(process.hThread);
   CloseHandle(process.hProcess);
   CloseHandle(output_file);
   CloseHandle(error_file);

   return static_cast<int>(exit_code);
}
#else
int
RunNode(
  const fs::path&    output,
  const fs::path&    errors,
  const std::string& adapter,
  const std::string& scenario,
  const std::string& input,
  const fs::path&    scratch
) {
   auto const pid = fork();
   if (pid < 0) {
      throw std::runtime_error("Cannot start Node");
   }
   if (pid == 0) {
      auto const out_fd = open(output.c_str(), O_WRONLY | O_CREAT | O_TRUNC, 0666);
      auto const err_fd = open(errors.c_str(), O_WRONLY | O_CREAT | O_TRUNC, 0666);
      if (
        out_fd < 0 || err_fd < 0 || dup2(out_fd, STDOUT_FILENO) < 0
        || dup2(err_fd, STDERR_FILENO) < 0
      ) {
         _exit(127);
      }
      close(out_fd);
      close(err_fd);
      std::vector<std::string> arguments{
        VFRNAV_NODE_EXECUTABLE, adapter, scenario, input, scratch.string()
      };
      std::vector<char*> argv;
      argv.reserve(arguments.size() + 1);
      for (auto& value : arguments) {
         argv.push_back(value.data());
      }
      argv.push_back(nullptr);
      execv(arguments.at(0).c_str(), argv.data());
      _exit(127);
   }
   int status = 0;
   while (waitpid(pid, &status, 0) < 0) {
      if (errno != EINTR) {
         return 1;
      }
   }
   return WIFEXITED(status) ? WEXITSTATUS(status) : 1;
}
#endif

std::vector<std::string>
Observations(
  const std::string& scenario,
  const std::string& adapter      = VFRNAV_VT_ADAPTER,
  const std::string& input        = "",
  bool               evidenceFile = false
) {
   Scratch    scratch;
   const auto output      = scratch.path_ / "stdout";
   const auto errors      = scratch.path_ / "stderr";
   const auto exitCode    = RunNode(output, errors, adapter, scenario, input, scratch.path_);
   const auto diagnostics = Read(errors);
   if (exitCode != 0) {
      throw std::runtime_error(
        "Node failed (" + std::to_string(exitCode) + "): " + diagnostics + "\n" + Read(output)
      );
   }
   std::istringstream       lines(Read(evidenceFile ? scratch.path_ / "evidence" : output));
   std::vector<std::string> values;
   std::string              line;
   while (std::getline(lines, line)) {
      if (!line.empty() && line.back() == '\r') {
         line.pop_back();
      }
      values.push_back(Decode(line));
   }
   return values;
}
}  // namespace

TEST_CASE("VirusTotal extracts vendors and completed-engine counts", "[js][virustotal]") {
   const auto values = Observations("extract");
   REQUIRE(values.size() == 3);
   CHECK(values.at(0) == R"("2 / 4")");
   CHECK(
     values.at(1)
     == R"([{"name":"Vendor 0","category":"malicious","label":"Trojan.Test"},{"name":"Vendor 1","category":"suspicious","label":null}])"
   );
   CHECK(values.at(2) == R"("2026-11-13T22:46:40.000Z")");
}

TEST_CASE(
  "VirusTotal rejects mismatches, malformed vendors and inconsistent statistics",
  "[js][virustotal]"
) {
   const auto values = Observations("invalid");
   REQUIRE(values.size() == 3);
   CHECK(values.at(0).find("Invalid") != std::string::npos);
   CHECK(values.at(1).find("Inconsistent") != std::string::npos);
   CHECK(values.at(2).find("Invalid") != std::string::npos);
}

TEST_CASE("VirusTotal fetches unique hashes and rate-limits a snapshot", "[js][virustotal]") {
   const auto values = Observations("collect");
   REQUIRE(values.size() == 6);
   CHECK(values.at(0) == "2");
   CHECK(
     values.at(1) == "\"https://www.virustotal.com/api/v3/files/" + std::string(64, 'a') + "\""
   );
   CHECK(values.at(2) == R"("test-key")");
   CHECK(values.at(3) == "[16000]");
   CHECK(values.at(4) == R"("2026-11-13T23:00:00.000Z")");
   CHECK(values.at(5) == "[\"" + std::string(64, 'a') + "\",\"" + std::string(64, 'b') + "\"]");
}

TEST_CASE(
  "VirusTotal reports missing secrets, HTTP failures and invalid JSON",
  "[js][virustotal]"
) {
   const auto values = Observations("failure");
   REQUIRE(values.size() == 4);
   CHECK(values.at(0).find("VIRUSTOTAL_API_KEY") != std::string::npos);
   CHECK(values.at(1).find("HTTP 429") != std::string::npos);
   CHECK(values.at(2) == "2");
   CHECK(values.at(3) == "true");
}

#ifdef VFRNAV_PANEL_ADAPTER
std::vector<std::string>
panel(const std::string& scenario) {
   return Observations(scenario, VFRNAV_PANEL_ADAPTER, VFRNAV_PANEL_JS);
}

std::vector<std::string>
aircraft(const std::string& scenario) {
   return Observations(scenario, VFRNAV_AIRCRAFT_ADAPTER, VFRNAV_AIRCRAFT_TS);
}

void
checkEvidence(const std::string& group, const std::string& scenario) {
   const bool joystick = group == "joystick";
   const auto records  = Observations(
     scenario,
     joystick ? VFRNAV_JOYSTICK_ADAPTER : VFRNAV_HELP_ADAPTER,
     joystick ? VFRNAV_JOYSTICK_WASM : "",
     true
   );
   REQUIRE_FALSE(records.empty());
   for (std::size_t index = 0; index < records.size(); ++index) {
      std::istringstream       input(records.at(index));
      std::vector<std::string> fields;
      std::string              field;
      while (std::getline(input, field, '\t')) {
         fields.push_back(field);
      }
      if (!records.at(index).empty() && records.at(index).back() == '\t') {
         fields.emplace_back();
      }
      REQUIRE(fields.size() == 5);
      const auto actual   = Decode(fields.at(1));
      const auto expected = Decode(fields.at(2));
      const auto message  = Decode(fields.at(3));
      const auto flags    = Decode(fields.at(4));
      INFO("Observation " << index << ": " << message);
      if (fields.at(0) == "eq") {
         CHECK(actual == expected);
      } else if (fields.at(0) == "ne") {
         CHECK(actual != expected);
      } else if (fields.at(0) == "match") {
         auto options = std::regex_constants::ECMAScript;
         if (flags.find('i') != std::string::npos) {
            options |= std::regex_constants::icase;
         }
         const std::regex pattern(expected, options);
         CHECK(std::regex_search(actual, pattern));
      } else {
         FAIL("Unknown observation type: " << fields.at(0));
      }
   }
}

#   include "JsScenarios.inc"

TEST_CASE("Touch PDF pans and stops tracking a released pointer", "[js][touch]") {
   const auto values = Observations("pan", VFRNAV_TOUCH_ADAPTER, VFRNAV_TOUCH_TS);
   REQUIRE(
     (values == std::vector<std::string>{R"({"zoom":1.5,"left":160,"top":100})", "undefined"})
   );
}

TEST_CASE("Touch gesture listeners stop observing events after cleanup", "[js][touch]") {
   const auto values = Observations("listeners", VFRNAV_TOUCH_ADAPTER, VFRNAV_POINTER_TS);
   REQUIRE(values.size() == 2);
   CHECK(values.at(0) == R"(["pointermove","pointerup","pointercancel"])");
   CHECK(values.at(1) == values.at(0));
}

TEST_CASE("Touch PDF pinch preserves its focal point and minimum zoom", "[js][touch]") {
   const auto values = Observations("pinch", VFRNAV_TOUCH_ADAPTER, VFRNAV_TOUCH_TS);
   REQUIRE(
     (values
      == std::vector<std::string>{
        R"({"zoom":4,"left":200,"top":100})",
        R"({"zoom":1,"left":-25,"top":-50})",
        R"({"zoom":1,"left":-10,"top":-50})"
      })
   );
}

TEST_CASE("Touch PDF transitions from pan to pinch and back without jumps", "[js][touch]") {
   const auto values = Observations("transition", VFRNAV_TOUCH_ADAPTER, VFRNAV_TOUCH_TS);
   REQUIRE(
     (values
      == std::vector<std::string>{
        "undefined", R"({"zoom":4,"left":460,"top":300})", R"({"zoom":4,"left":450,"top":290})"
      })
   );
}

TEST_CASE(
  "Touch PDF cancellation ignores unrelated pointers and resets the gesture",
  "[js][touch]"
) {
   const auto values = Observations("cancel", VFRNAV_TOUCH_ADAPTER, VFRNAV_TOUCH_TS);
   REQUIRE(
     (values
      == std::vector<std::string>{
        R"({"zoom":2,"left":160,"top":100})",
        "undefined",
        "undefined",
        R"({"zoom":1,"left":-10,"top":0})"
      })
   );
}

TEST_CASE("Touch PDF handles coincident fingers without invalid zoom", "[js][touch]") {
   const auto values = Observations("coincident", VFRNAV_TOUCH_ADAPTER, VFRNAV_TOUCH_TS);
   REQUIRE(
     (values
      == std::vector<std::string>{
        R"({"zoom":2,"left":40,"top":60})", R"({"zoom":4,"left":80,"top":120})"
      })
   );
}

TEST_CASE("Nav legs match map pixels and retain CSS sizes at high DPI", "[js][touch]") {
   const auto values = Observations("dpi", VFRNAV_UI_ADAPTER, VFRNAV_MAP_TS);
   REQUIRE(values.size() == 12);
   const std::vector<std::string> expected{
     "[[300,220],[520,360]]", "[[600,440],[1040,720]]", "[[900,660],[1560,1080]]"
   };
   for (std::size_t i = 0; i < expected.size(); ++i) {
      CHECK(values.at(i * 4) == expected.at(i));
      CHECK(values.at(i * 4) == values.at(i * 4 + 1));
      CHECK(values.at(i * 4 + 2) == R"({"markerSize":24,"lineWidth":5})");
      CHECK(values.at(i * 4 + 3) == R"({"transform":[1,0,0,1,0,0],"saved":0})");
   }
}

TEST_CASE("Nav legs follow map pan rotation and zoom on high DPI displays", "[js][touch]") {
   const auto values = Observations("motion", VFRNAV_UI_ADAPTER, VFRNAV_MAP_TS);
   REQUIRE(values.size() == 12);
   const std::vector<std::string> expected{
     "[[500,480],[940,760]]", "[[400,640],[840,920]]", "[[600,420],[1920,1260]]"
   };
   for (std::size_t i = 0; i < expected.size(); ++i) {
      CHECK(values.at(i * 4) == expected.at(i));
      CHECK(values.at(i * 4) == values.at(i * 4 + 1));
      CHECK(values.at(i * 4 + 2) == R"({"markerSize":24,"lineWidth":5})");
      CHECK(values.at(i * 4 + 3) == R"({"transform":[1,0,0,1,0,0],"saved":0})");
   }
}

TEST_CASE(
  "Touch button activation clears pointer focus but preserves keyboard and input focus",
  "[js][touch]"
) {
   const auto app = Observations("button-focus", VFRNAV_UI_ADAPTER, VFRNAV_APP_TS);
   CHECK((app == std::vector<std::string>{"true", "true", "true"}));
   const auto button = Observations("shared-button-focus", VFRNAV_UI_ADAPTER, VFRNAV_BUTTON_TS);
   CHECK((button == std::vector<std::string>{"true", "true", "2"}));
}

TEST_CASE(
  "Desktop donation links reach the approved destinations and report errors",
  "[js][donation]"
) {
   const auto values = Observations("donation", VFRNAV_UI_ADAPTER, VFRNAV_DONATION_TS);
   REQUIRE((
     values
     == std::vector<std::string>{
       R"({"url":"https://liberapay.com/alex-home/donate","prevented":true,"error":""})",
       R"({"url":"https://www.paypal.com/donate/?hosted_button_id=UFLZE3KQB78Z4","prevented":true,"error":""})",
       R"({"url":"https://buymeacoffee.com/alex.home","prevented":true,"error":""})",
       R"({"error":"Browser unavailable","alert":"Browser unavailable"})",
       R"({"error":"","alert":false})"
     }
   ));
}

TEST_CASE(
  "Touch reduced navigation menu retains navigation actions as compact icons",
  "[js][touch]"
) {
   const auto values = Observations("menu", VFRNAV_UI_ADAPTER, VFRNAV_NAV_MENU_TS);
   REQUIRE(
     (values
      == std::vector<std::string>{
        R"({"create":true,"icon":true,"import":true,"export":true,"compact":true})",
        R"({"create":true,"icon":true,"import":true,"export":true,"compact":false})"
      })
   );
}

TEST_CASE(
  "Touch map menu resize starts immediately and cleans up release cancellation and unmount",
  "[js][touch][resize]"
) {
   const auto values = Observations("menu-resize", VFRNAV_UI_ADAPTER, VFRNAV_MAP_MENU_TS);
   REQUIRE(
     (values
      == std::vector<std::string>{
        "1",
        R"({"width":35,"defaultWidth":35,"open":true,"active":0,"cursor":""})",
        R"({"width":155,"defaultWidth":155,"open":true,"active":0,"cursor":""})",
        R"({"width":235,"defaultWidth":235,"open":true,"active":0,"cursor":""})",
        R"({"width":35,"defaultWidth":35,"open":true,"active":0,"cursor":""})"
      })
   );
}

TEST_CASE(
  "Touch curve double taps delete but drags cancellation and other fingers do not",
  "[js][touch]"
) {
   const auto values = Observations("graph-taps", VFRNAV_UI_ADAPTER, VFRNAV_GRAPH_POINT_TS);
   REQUIRE(
     (values
      == std::vector<std::string>{
        R"(["edit","remove"])",
        "true",
        "0",
        R"(["edit","edit"])",
        "true",
        "0",
        R"(["remove"])",
        "true",
        "0",
        R"(["edit"])",
        "true",
        "0"
      })
   );
}

TEST_CASE(
  "Touch curve deletion cancels pending edits and preserves endpoint rules",
  "[js][touch]"
) {
   const auto values = Observations("graph-delete", VFRNAV_UI_ADAPTER, VFRNAV_GRAPH_CONTENT_TS);
   REQUIRE(
     (values
      == std::vector<std::string>{
        "[[[0,0,false],[100,100,false]]]",
        "true",
        "false",
        "[[[0,0,false],[50,50,false],[100,100,false]]]",
        "true",
        "false",
        "[[[50,50,false],[100,100,false]]]",
        "true",
        "false"
      })
   );
}

TEST_CASE("Panel toolbar activation keeps the floating window hidden", "[js][panel]") {
   const auto values = panel("hidden");
   REQUIRE((values == std::vector<std::string>{"false", "false", "false"}));
}

TEST_CASE("Panel error deactivation hides without writing", "[js][panel]") {
   const auto values = panel("deactivate-error");
   REQUIRE((values == std::vector<std::string>{"true", "true", "false", "false", "0"}));
}

TEST_CASE("Panel suppresses toolbar synchronization feedback", "[js][panel]") {
   const auto values = panel("feedback");
   REQUIRE(
     (values
      == std::vector<std::string>{
        R"([["L:VFRNAV_EFB_TOGGLE_REQUEST","number",1]])",
        "[false,true]",
        "false",
        "1",
        "2",
        "false",
        "0"
      })
   );
}

TEST_CASE("Panel reports a missing rig", "[js][panel]") {
   const auto values = panel("missing-rig");
   REQUIRE(values.size() == 3);
   CHECK(values.at(0).find("does not have an active cockpit tablet rig") != std::string::npos);
   CHECK(values.at(1) == "0");
   CHECK(values.at(2) == "true");
}

TEST_CASE("Panel write rejection permits another attempt", "[js][panel]") {
   const auto values = panel("rejection");
   REQUIRE(values.size() == 3);
   CHECK(values.at(0).find("Write failed") != std::string::npos);
   CHECK(values.at(1) == "true");
   CHECK(values.at(2) == "0");
}

TEST_CASE("Panel reports unacknowledged requests", "[js][panel]") {
   const auto values = panel("acknowledgement");
   REQUIRE(values.size() == 3);
   CHECK(values.at(0).find("did not acknowledge") != std::string::npos);
   CHECK(values.at(1) == "1");
   CHECK(values.at(2) == "true");
}

TEST_CASE("Panel keyboard visibility synchronizes toolbar selection", "[js][panel]") {
   const auto values = panel("keyboard");
   REQUIRE((values == std::vector<std::string>{"true", "0", "1", "false", "1"}));
}

TEST_CASE("Aircraft known to block Career mode", "[js][aircraft]") {
   const auto values = aircraft("career");
   REQUIRE(
     (values
      == std::vector<std::string>{"true", "true", "true", "false", "false", R"(["c172","a320"])"})
   );
}

TEST_CASE("Aircraft Career warning selection", "[js][aircraft]") {
   const auto values = aircraft("selected");
   REQUIRE(
     (values == std::vector<std::string>{"[]", R"(["c172","a320","patched"])", R"(["a320"])"})
   );
}

TEST_CASE("Aircraft matching searches preset names and metadata", "[js][aircraft]") {
   const auto values = aircraft("search");
   REQUIRE(
     (values
      == std::vector<std::string>{
        "true", "true", "true", "true", "true", "true", "false", "false", "true"
      })
   );
}

TEST_CASE("Aircraft unchanged and removal changes", "[js][aircraft]") {
   const auto values = aircraft("unchanged");
   REQUIRE(values.size() == 7);
   for (std::size_t i : {0, 3}) {
      CHECK(values.at(i) == R"({"toPatch":[],"toRemove":[]})");
      CHECK(values.at(i + 1) == R"({"toPatch":[],"toRemove":[)" + values.at(i + 2) + "]}");
   }
   CHECK(values.at(6) == R"({"toPatch":[],"toRemove":[]})");
}

TEST_CASE("Aircraft changes include actionable installs, updates and removals", "[js][aircraft]") {
   const auto values = aircraft("pending");
   REQUIRE(values.size() == 12);
   for (std::size_t i : {0, 2}) {
      CHECK(values.at(i) == R"({"toPatch":[)" + values.at(i + 1) + R"(],"toRemove":[]})");
   }
   for (std::size_t i = PENDING_CHANGE_START; i <= PENDING_CHANGE_END; ++i) {
      CHECK(values.at(i) == R"({"toPatch":[],"toRemove":[]})");
   }
   CHECK(values.at(10) == R"({"toPatch":[],"toRemove":[)" + values.at(11) + "]}");
}
#endif
