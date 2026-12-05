// SPDX-License-Identifier: GPL-3.0-only
#include <catch2/catch_test_macros.hpp>

#include <chrono>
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

namespace {
namespace fs = std::filesystem;

std::string quote(const std::string& value) {
#ifdef _WIN32
  if (value.find_first_of("\"%!\r\n") != std::string::npos)
    throw std::runtime_error("Unsupported character in process argument");
  return "\"" + value + "\"";
#else
  std::string result = "'";
  for (const char c : value) result += c == '\'' ? "'\\''" : std::string(1, c);
  return result + "'";
#endif
}

struct Scratch {
  fs::path path;
  Scratch() {
    std::random_device random;
    for (int attempt = 0; attempt < 100; ++attempt) {
      path = fs::path(VFRNAV_JS_SCRATCH) /
             ("js-integration-" + std::to_string(random()) + "-" + std::to_string(random()));
      std::error_code error;
      if (fs::create_directory(path, error)) return;
      if (error) throw std::runtime_error("Cannot create isolated test directory: " + error.message());
    }
    throw std::runtime_error("Cannot allocate isolated test directory");
  }
  ~Scratch() {
    std::error_code error;
    fs::remove_all(path, error);
    if (error) std::cerr << "Cannot clean Node test directory: " << error.message() << '\n';
  }
};

std::string read(const fs::path& path) {
  std::ifstream input(path, std::ios::binary);
  if (!input) throw std::runtime_error("Cannot read Node output: " + path.string());
  return {std::istreambuf_iterator<char>(input), std::istreambuf_iterator<char>()};
}

std::string decode(const std::string& line) {
  if (line.size() % 2) throw std::runtime_error("Invalid observation encoding");
  auto nibble = [](char c) -> unsigned {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    throw std::runtime_error("Invalid observation encoding");
  };
  std::string result;
  for (std::size_t i = 0; i < line.size(); i += 2)
    result.push_back(static_cast<char>((nibble(line[i]) << 4) | nibble(line[i + 1])));
  return result;
}

std::vector<std::string> observations(const std::string& scenario, const std::string& adapter = VFRNAV_VT_ADAPTER,
                                      const std::string& input = "", bool evidenceFile = false) {
  Scratch scratch;
  const auto output = scratch.path / "stdout";
  const auto errors = scratch.path / "stderr";
  const auto command = quote(VFRNAV_NODE_EXECUTABLE) + " " + quote(adapter) + " " +
                       quote(scenario) + " " + quote(input) + " " + quote(scratch.path.string()) +
                       " > " + quote(output.string()) +
                       " 2> " + quote(errors.string());
#ifdef _WIN32
  const auto exitCode = std::system(("\"" + command + "\"").c_str());
#else
  const auto exitCode = std::system(command.c_str());
#endif
  const auto diagnostics = read(errors);
  if (exitCode != 0) throw std::runtime_error("Node failed (" + std::to_string(exitCode) + "): " +
                                              diagnostics + "\n" + read(output));
  std::istringstream lines(read(evidenceFile ? scratch.path / "evidence" : output));
  std::vector<std::string> values;
  std::string line;
  while (std::getline(lines, line)) {
    if (!line.empty() && line.back() == '\r') line.pop_back();
    values.push_back(decode(line));
  }
  return values;
}
}

TEST_CASE("VirusTotal extracts vendors and completed-engine counts", "[js][virustotal]") {
  const auto values = observations("extract");
  REQUIRE(values.size() == 3);
  CHECK(values[0] == R"("2 / 4")");
  CHECK(values[1] == R"([{"name":"Vendor 0","category":"malicious","label":"Trojan.Test"},{"name":"Vendor 1","category":"suspicious","label":null}])");
  CHECK(values[2] == R"("2026-11-13T22:46:40.000Z")");
}

TEST_CASE("VirusTotal rejects mismatches, malformed vendors and inconsistent statistics", "[js][virustotal]") {
  const auto values = observations("invalid");
  REQUIRE(values.size() == 3);
  CHECK(values[0].find("Invalid") != std::string::npos);
  CHECK(values[1].find("Inconsistent") != std::string::npos);
  CHECK(values[2].find("Invalid") != std::string::npos);
}

TEST_CASE("VirusTotal fetches unique hashes and rate-limits a snapshot", "[js][virustotal]") {
  const auto values = observations("collect");
  REQUIRE(values.size() == 6);
  CHECK(values[0] == "2");
  CHECK(values[1] == "\"https://www.virustotal.com/api/v3/files/" + std::string(64, 'a') + "\"");
  CHECK(values[2] == R"("test-key")");
  CHECK(values[3] == "[16000]");
  CHECK(values[4] == R"("2026-11-13T23:00:00.000Z")");
  CHECK(values[5] == "[\"" + std::string(64, 'a') + "\",\"" + std::string(64, 'b') + "\"]");
}

TEST_CASE("VirusTotal reports missing secrets, HTTP failures and invalid JSON", "[js][virustotal]") {
  const auto values = observations("failure");
  REQUIRE(values.size() == 4);
  CHECK(values[0].find("VIRUSTOTAL_API_KEY") != std::string::npos);
  CHECK(values[1].find("HTTP 429") != std::string::npos);
  CHECK(values[2] == "2");
  CHECK(values[3] == "true");
}

#ifdef VFRNAV_PANEL_ADAPTER
std::vector<std::string> panel(const std::string& scenario) {
  return observations(scenario, VFRNAV_PANEL_ADAPTER, VFRNAV_PANEL_JS);
}

std::vector<std::string> aircraft(const std::string& scenario) {
  return observations(scenario, VFRNAV_AIRCRAFT_ADAPTER, VFRNAV_AIRCRAFT_TS);
}

void checkEvidence(const std::string& group, const std::string& scenario) {
  const bool joystick = group == "joystick";
  const auto records = observations(scenario, joystick ? VFRNAV_JOYSTICK_ADAPTER : VFRNAV_HELP_ADAPTER,
                                    joystick ? VFRNAV_JOYSTICK_WASM : "", true);
  REQUIRE_FALSE(records.empty());
  for (std::size_t index = 0; index < records.size(); ++index) {
    std::istringstream input(records[index]);
    std::vector<std::string> fields;
    std::string field;
    while (std::getline(input, field, '\t')) fields.push_back(field);
    if (!records[index].empty() && records[index].back() == '\t') fields.emplace_back();
    REQUIRE(fields.size() == 5);
    const auto actual = decode(fields[1]);
    const auto expected = decode(fields[2]);
    const auto message = decode(fields[3]);
    const auto flags = decode(fields[4]);
    INFO("Observation " << index << ": " << message);
    if (fields[0] == "eq") {
      CHECK(actual == expected);
    } else if (fields[0] == "ne") {
      CHECK(actual != expected);
    } else if (fields[0] == "match") {
      auto options = std::regex_constants::ECMAScript;
      if (flags.find('i') != std::string::npos) options |= std::regex_constants::icase;
      const std::regex pattern(expected, options);
      CHECK(std::regex_search(actual, pattern));
    } else {
      FAIL("Unknown observation type: " << fields[0]);
    }
  }
}

#include "JsScenarios.inc"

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
  REQUIRE((values == std::vector<std::string>{R"([["L:VFRNAV_EFB_TOGGLE_REQUEST","number",1]])",
    "[false,true]", "false", "1", "2", "false", "0"}));
}

TEST_CASE("Panel reports a missing rig", "[js][panel]") {
  const auto values = panel("missing-rig");
  REQUIRE(values.size() == 3);
  CHECK(values[0].find("does not have an active cockpit tablet rig") != std::string::npos);
  CHECK(values[1] == "0");
  CHECK(values[2] == "true");
}

TEST_CASE("Panel write rejection permits another attempt", "[js][panel]") {
  const auto values = panel("rejection");
  REQUIRE(values.size() == 3);
  CHECK(values[0].find("Write failed") != std::string::npos);
  CHECK(values[1] == "true");
  CHECK(values[2] == "0");
}

TEST_CASE("Panel reports unacknowledged requests", "[js][panel]") {
  const auto values = panel("acknowledgement");
  REQUIRE(values.size() == 3);
  CHECK(values[0].find("did not acknowledge") != std::string::npos);
  CHECK(values[1] == "1");
  CHECK(values[2] == "true");
}

TEST_CASE("Panel keyboard visibility synchronizes toolbar selection", "[js][panel]") {
  const auto values = panel("keyboard");
  REQUIRE((values == std::vector<std::string>{"true", "0", "1", "false", "1"}));
}

TEST_CASE("Aircraft known to block Career mode", "[js][aircraft]") {
  const auto values = aircraft("career");
  REQUIRE((values == std::vector<std::string>{"true", "true", "true", "false", "false", R"(["c172","a320"])"}));
}

TEST_CASE("Aircraft Career warning selection", "[js][aircraft]") {
  const auto values = aircraft("selected");
  REQUIRE((values == std::vector<std::string>{"[]", R"(["c172","a320","patched"])", R"(["a320"])"}));
}

TEST_CASE("Aircraft matching searches preset names and metadata", "[js][aircraft]") {
  const auto values = aircraft("search");
  REQUIRE((values == std::vector<std::string>{"true", "true", "true", "true", "true", "true", "false", "false", "true"}));
}

TEST_CASE("Aircraft unchanged and removal changes", "[js][aircraft]") {
  const auto values = aircraft("unchanged");
  REQUIRE(values.size() == 7);
  for (std::size_t i : {0, 3}) {
    CHECK(values[i] == R"({"toPatch":[],"toRemove":[]})");
    CHECK(values[i + 1] == R"({"toPatch":[],"toRemove":[)" + values[i + 2] + "]}");
  }
  CHECK(values[6] == R"({"toPatch":[],"toRemove":[]})");
}

TEST_CASE("Aircraft changes include actionable installs, updates and removals", "[js][aircraft]") {
  const auto values = aircraft("pending");
  REQUIRE(values.size() == 12);
  for (std::size_t i : {0, 2})
    CHECK(values[i] == R"({"toPatch":[)" + values[i + 1] + R"(],"toRemove":[]})");
  for (std::size_t i = 4; i <= 9; ++i)
    CHECK(values[i] == R"({"toPatch":[],"toRemove":[]})");
  CHECK(values[10] == R"({"toPatch":[],"toRemove":[)" + values[11] + "]}");
}
#endif
