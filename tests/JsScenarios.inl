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

TEST_CASE("identifies news by content rather than site releases or the selected language",
   "[js][help]") {
   checkEvidence("help", "0");
}
TEST_CASE("persists read news IDs in a site-scoped cookie while leaving future announcements unread",
   "[js][help]") {
   checkEvidence("help", "1");
}
TEST_CASE("localizes report version statuses without changing version identifiers or unknown notes",
   "[js][help]") {
   checkEvidence("help", "2");
}
TEST_CASE("searches localized headings and bodies in every language", "[js][help]") { checkEvidence("help", "3"); }
TEST_CASE("shows both 3D aircraft warnings before instructions and includes them in localized search",
   "[js][help]") {
   checkEvidence("help", "4");
}
TEST_CASE("lists the Career aircraft limitation in all locales and makes it searchable",
   "[js][help]") {
   checkEvidence("help", "5");
}
TEST_CASE("ignores case and accents and requires every search word", "[js][help]") { checkEvidence("help", "6"); }
TEST_CASE("ranks matching headings before body-only matches and shows nearby text",
   "[js][help]") {
   checkEvidence("help", "7");
}
TEST_CASE("finds screenshot instructions under their actual charts and navlog topics",
   "[js][help]") {
   checkEvidence("help", "8");
}
TEST_CASE("indexes installer details, 3D controls, and donation notes", "[js][help]") { checkEvidence("help", "9"); }
TEST_CASE("keeps illustrated panel instructions and shortcuts searchable in every language",
   "[js][help]") {
   checkEvidence("help", "10");
}
TEST_CASE("returns no results for blank, unmatched, or literal special-character queries",
   "[js][help]") {
   checkEvidence("help", "11");
}
TEST_CASE("renders inline localized shortcuts as keycaps while keeping mouse gestures as text",
   "[js][help]") {
   checkEvidence("help", "12");
}
TEST_CASE("recognizes shortcuts beside CJK text without matching ordinary words",
   "[js][help]") {
   checkEvidence("help", "13");
}
TEST_CASE("formats PDF zoom controls without turning ordinary operators into keys",
   "[js][help]") {
   checkEvidence("help", "14");
}
TEST_CASE("renders visible destination-specific section controls without waiting for scrolling",
   "[js][help]") {
   checkEvidence("help", "15");
}
TEST_CASE("keeps the survey and links to release details instead of duplicating them in notifications",
   "[js][help]") {
   checkEvidence("help", "16");
}
TEST_CASE("keeps all historical versions and dates in the independently authored site manifest",
   "[js][help]") {
   checkEvidence("help", "17");
}
TEST_CASE("provides every rewritten change in all languages without English fallbacks or lost issue references",
   "[js][help]") {
   checkEvidence("help", "18");
}
TEST_CASE("renders localized release text and links change references to the correct issues",
   "[js][help]") {
   checkEvidence("help", "19");
}
TEST_CASE("renders decorative icons alongside every tab label, reusing the donation image for Support",
   "[js][help]") {
   checkEvidence("help", "20");
}
TEST_CASE("finds every release using its rewritten notes in the selected language",
   "[js][help]") {
   checkEvidence("help", "21");
}
TEST_CASE("preserves report metadata without hardcoded scores and keeps detection-score thresholds",
   "[js][help]") {
   checkEvidence("help", "22");
}
TEST_CASE("combines release selection with case-insensitive version, component and filename filters",
   "[js][help]") {
   checkEvidence("help", "23");
}
TEST_CASE("matches version-specific antivirus reports without mixing stable, alpha or partial versions",
   "[js][help]") {
   checkEvidence("help", "24");
}
TEST_CASE("rejects malformed or inconsistent reports instead of presenting them as valid",
   "[js][help]") {
   checkEvidence("help", "25");
}
TEST_CASE("validates refreshed VirusTotal snapshots and rejects invalid or misleading results",
   "[js][help]") {
   checkEvidence("help", "26");
}
TEST_CASE("renders vendor labels safely and distinguishes pending from zero detections in every language",
   "[js][help]") {
   checkEvidence("help", "27");
}
TEST_CASE("Settings messages reach WASM through the real Manager and RecordManager APIs",
   "[js][joystick]") {
   checkEvidence("joystick", "0");
}
TEST_CASE("captures a full press/release, preserves keyboard, and persists the controller identity",
   "[js][joystick]") {
   checkEvidence("joystick", "1");
}
TEST_CASE("cancel and timeout remove temporary groups without saving a binding",
   "[js][joystick]") {
   checkEvidence("joystick", "2");
}
TEST_CASE("startup resolves a changed device ID and mapping exceptions preserve the saved binding",
   "[js][joystick]") {
   checkEvidence("joystick", "3");
}
TEST_CASE("enumeration errors, no devices, and ambiguous controllers fail explicitly",
   "[js][joystick]") {
   checkEvidence("joystick", "4");
}
TEST_CASE("cancelling during mapping acknowledgement restores the previous binding",
   "[js][joystick]") {
   checkEvidence("joystick", "5");
}
TEST_CASE("a save failure restores the old mapping and preserves the previous settings file",
   "[js][joystick]") {
   checkEvidence("joystick", "6");
}
TEST_CASE("enumerates all controller pages and cleans every temporary input group",
   "[js][joystick]") {
   checkEvidence("joystick", "7");
}
TEST_CASE("a missing saved device is never remapped onto controller zero after a failure",
   "[js][joystick]") {
   checkEvidence("joystick", "8");
}
TEST_CASE("scan skips keyboard, mouse and nonexistent buttons rejected by the real simulator",
   "[js][joystick]") {
   checkEvidence("joystick", "9");
}
TEST_CASE("all rejected candidates report no usable buttons without enabling nonexistent groups",
   "[js][joystick]") {
   checkEvidence("joystick", "10");
}
TEST_CASE("scan setup exceptions remain fatal rather than being mistaken for unavailable buttons",
   "[js][joystick]") {
   checkEvidence("joystick", "11");
}
TEST_CASE("the permanent group is reused safely across replacement, clear and recapture",
   "[js][joystick]") {
   checkEvidence("joystick", "12");
}
TEST_CASE("repeated cancellation after removal never clears the already deleted group",
   "[js][joystick]") {
   checkEvidence("joystick", "13");
}
TEST_CASE("a failed file promotion restores the previous file and binding",
   "[js][joystick]") {
   checkEvidence("joystick", "14");
}
TEST_CASE("a write failure never moves or truncates the previous committed settings",
   "[js][joystick]") {
   checkEvidence("joystick", "15");
}
TEST_CASE("startup recovers the backup if a save was interrupted before file promotion",
   "[js][joystick]") {
   checkEvidence("joystick", "16");
}
TEST_CASE("a failed rollback retains a recoverable backup and reports both filesystem errors",
   "[js][joystick]") {
   checkEvidence("joystick", "17");
}
TEST_CASE("tablet pose waits for rig initialization, debounces writes, and survives a new WASM session",
   "[js][joystick]") {
   checkEvidence("joystick", "18");
}
TEST_CASE("MSFS missing-file EIO permits the first pose save and subsequent restart",
   "[js][joystick]") {
   checkEvidence("joystick", "19");
}
TEST_CASE("MSFS EIO on an existing pose file still protects unreadable settings",
   "[js][joystick]") {
   checkEvidence("joystick", "20");
}
TEST_CASE("tablet poses are isolated by aircraft preset, flush on switch, and restore on flight reload",
   "[js][joystick]") {
   checkEvidence("joystick", "21");
}
TEST_CASE("stale aircraft responses cannot restore a previous aircraft pose; identity timeout retries",
   "[js][joystick]") {
   checkEvidence("joystick", "22");
}
TEST_CASE("pose backup recovery and invalid saved data never overwrite a corrupt primary silently",
   "[js][joystick]") {
   checkEvidence("joystick", "23");
}
TEST_CASE("failed pose save retains committed data and retries; shutdown flushes pending movement",
   "[js][joystick]") {
   checkEvidence("joystick", "24");
}
TEST_CASE("EFB port requests send a named SimConnect event and report failures",
   "[js][joystick]") {
   checkEvidence("joystick", "25");
}
TEST_CASE("in-sim EFB retries WASM initialization lost while the module loads", "[js][joystick]") {
   checkEvidence("joystick", "26");
}
