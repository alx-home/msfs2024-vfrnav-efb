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

import { evidence, writeEvidence } from "../../../tests/adapters/evidence.mjs";
const scenario = process.argv[2];
let matched = false;
const cleanup = [];
const after = callback => cleanup.push(callback);
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import { createServer } from "vite";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const RESOURCE_LABELS = resourceUrls;
const LIMITATION_BODY_INDEX = 3;
const SPAN_PREFIX_LENGTH = 6;
const SPAN_OFFSET_FROM_END = -7;
const CHARTS_GUIDE_INDEX = 11;
const NAVLOG_GUIDE_INDEX = 8;
const LONG_INTRO_REPEAT = 50;
const RENDERED_RESOURCE_INDEX = 5;
const EXPECTED_LABEL_COUNT = 3;
const NEWS_TITLE = "News";
const NEW_FEATURE_TEXT = "New feature";
const RELEASE_1_5_0_HASH = "#release-1.5.0";
const ALPHA_REPORT_VERSION = "alpha-1.5.0";
const CAREER_AIRCRAFT_NAMES = new Set(["Asobo C172sp G1000", "Microsoft A320neo"]);
const CAREER_AIRCRAFT_LIST = [...CAREER_AIRCRAFT_NAMES];

const server = await createServer({
  configFile: false,
  esbuild: { jsx: "automatic" },
  root: fileURLToPath(new URL("..", import.meta.url)),
  server: { middlewareMode: true, watch: null, hmr: false },
  appType: "custom"
});
after(() => server.close());

const { createSearchDocuments, searchHelp } = await server.ssrLoadModule("/src/search.ts");
const { languages } = await server.ssrLoadModule("/src/content/types.ts");
const { screenshotWalkthrough } = await server.ssrLoadModule("/src/content/screenshots.ts");
const { efbModes } = await server.ssrLoadModule("/src/content/efbModes.ts");
const { translations } = await server.ssrLoadModule("/src/content/translations.ts");
const { default: EfbModesGuide } = await server.ssrLoadModule("/src/components/EfbModesGuide.tsx");
const { KeyboardText } = await server.ssrLoadModule("/src/components/KeyboardShortcut.tsx");
const { default: NextSectionButton } = await server.ssrLoadModule("/src/components/NextSectionButton.tsx");
const { default: Notifications } = await server.ssrLoadModule("/src/components/Notifications.tsx");
const { resourceUrls } = await server.ssrLoadModule("/src/content/support.ts");
const { getReleaseNotes, releaseTopics, publishedReleases } = await server.ssrLoadModule("/src/releaseNotes.ts");
const { releaseManifest } = await server.ssrLoadModule("/src/content/releases/manifest.ts");
const { releaseChanges } = await server.ssrLoadModule("/src/content/releases/index.ts");
const { default: ReleasesPage } = await server.ssrLoadModule("/src/pages/ReleasesPage.tsx");
const { getTabFromHash, tabIds, tabLabels } = await server.ssrLoadModule("/src/navigation.ts");
const { default: TabNavigation } = await server.ssrLoadModule("/src/components/TabNavigation.tsx");
const { default: donationIcon } = await server.ssrLoadModule("/src/assets/donation.svg");
const { parseReleases, parseVirusTotalSnapshot, filterReleases, findVersionReport, scoreTone } = await server.ssrLoadModule("/src/reports.ts");
const { default: VirusTotalAnalysis } = await server.ssrLoadModule("/src/components/VirusTotalAnalysis.tsx");
const { antivirusUpdates } = await server.ssrLoadModule("/src/content/antivirusUpdates.ts");
const { readNotificationIds, notificationCookie, notificationIds, notificationHash } = await server.ssrLoadModule("/src/notificationRead.ts");

if (scenario === "0") {
  matched = true;
  (() => {
    const content = JSON.stringify({ title: NEWS_TITLE, body: NEW_FEATURE_TEXT, link: RELEASE_1_5_0_HASH });
    const saved = readNotificationIds(notificationCookie([notificationHash(content)], "/", true).split(";")[0]);
    evidence.ok(saved.includes(notificationHash(content)));
    for (const change of [
      { title: "Updated news", body: NEW_FEATURE_TEXT, link: RELEASE_1_5_0_HASH },
      { title: NEWS_TITLE, body: "Updated feature", link: RELEASE_1_5_0_HASH },
      { title: NEWS_TITLE, body: NEW_FEATURE_TEXT, link: "#release-1.6.0" }
    ]) {
      evidence.ok(!saved.includes(notificationHash(JSON.stringify(change))));
    }
    evidence.notEqual(notificationIds.survey, notificationIds.version);
  })();
}

if (scenario === "1") {
  matched = true;
  (() => {
    const ids = Object.values(notificationIds);
    evidence.deepEqual(readNotificationIds("other=value"), []);
    const cookie = notificationCookie(ids, "/msfs2024-vfrnav-efb/index.html", true);
    evidence.match(cookie, /Path=\/msfs2024-vfrnav-efb\/; Max-Age=31536000; SameSite=Lax; Secure$/);
    const saved = readNotificationIds(`other=value; ${cookie.split(";")[0]}`);
    evidence.deepEqual(saved, ids);
    evidence.equal([...ids, "release-1.6.0"].filter(id => !saved.includes(id)).length, 1);
    evidence.equal(ids.filter(id => !readNotificationIds(`vfrnav-read-news=${ids[0]}`).includes(id)).length, 1);
    evidence.deepEqual(readNotificationIds("vfrnav-read-news=%broken,<invalid>"), []);
    evidence.match(notificationCookie(ids, "/", false), /Path=\/;/);
    evidence.ok(!notificationCookie(ids, "/", false).includes("; Secure"));
  })();
}
const { formatReportVersion } = await server.ssrLoadModule("/src/content/antivirus.ts");

if (scenario === "2") {
  matched = true;
  (() => {
    evidence.equal(formatReportVersion("v1.4.0 (latest)", "fr"), "v1.4.0 (dernière version)");
    evidence.equal(formatReportVersion("v1.5.0 (under testing)", "fr"), "v1.5.0 (en cours de test)");
    for (const language of languages) {
      for (const status of ["latest", "under testing"]) {
        const version = `v1.5.0 (${status})`;
        const label = formatReportVersion(version, language);
        evidence.ok(label.startsWith("v1.5.0 ("), language);
        evidence.equal(language === "en", label === version, language);
      }
      evidence.equal(formatReportVersion(ALPHA_REPORT_VERSION, language), ALPHA_REPORT_VERSION);
      evidence.equal(formatReportVersion("v1.5.0 (preview)", language), "v1.5.0 (preview)");
    }
  })();
}

if (scenario === "3") {
  matched = true;
  (() => {
    for (const language of languages) {
      const documents = createSearchDocuments(language);
      for (const document of documents) {
        evidence.ok(searchHelp(documents, document.title).some(result =>
          result.id === document.id && result.title === document.title), `${language}: ${document.title}`);
      }
    }
  })();
}

if (scenario === "4") {
  matched = true;
  (() => {
    for (const language of languages) {
      const html = renderToStaticMarkup(createElement(EfbModesGuide, { language }));
      const documents = createSearchDocuments(language);
      for (const warning of [efbModes[language].careerWarning, efbModes[language].compatibilityWarning]) {
        const escaped = renderToStaticMarkup(createElement("span", null, warning)).slice(SPAN_PREFIX_LENGTH, SPAN_OFFSET_FROM_END);
        evidence.ok(html.includes(escaped), language);
        evidence.ok(html.indexOf(escaped) < html.indexOf('<h5 class="mb-6'), language);
        evidence.ok(searchHelp(documents, warning).some(result => result.id === "efb-modes"), language);
      }
      for (const aircraft of CAREER_AIRCRAFT_LIST) {
        evidence.ok(html.includes(aircraft), language);
        evidence.ok(searchHelp(documents, aircraft).some(result => result.id === "efb-modes"), language);
      }
    }
  })();
}

if (scenario === "5") {
  matched = true;
  (() => {
    for (const language of languages) {
      const limitations = translations[language].notes[2];
      const [careerTitle, careerBody] = limitations[LIMITATION_BODY_INDEX];
      const [patchTitle, patchBody] = limitations[4];
      evidence.ok(careerBody.includes(CAREER_AIRCRAFT_NAMES[0]) && careerBody.includes(CAREER_AIRCRAFT_NAMES[1]), language);
      evidence.ok(patchBody.includes("3D"), language);
      evidence.ok(!patchBody.includes(CAREER_AIRCRAFT_NAMES[0]) && !patchBody.includes(CAREER_AIRCRAFT_NAMES[1]), language);
      const documents = createSearchDocuments(language);
      evidence.ok(searchHelp(documents, careerTitle).some(result => result.id === "notes"), language);
      evidence.ok(searchHelp(documents, patchTitle).some(result => result.id === "notes"), language);
    }
  })();
}

if (scenario === "6") {
  matched = true;
  (() => {
    const documents = createSearchDocuments("fr");
    evidence.ok(searchHelp(documents, "  DEVIATION   compas ").some(result => result.id === "install"));
    evidence.deepEqual(searchHelp(documents, "DEVIATION compas nonexistent-word-xyz"), []);
  })();
}

if (scenario === "7") {
  matched = true;
  (() => {
    const results = searchHelp([
      { id: "body", title: "Other", section: "Usage", body: `${"Intro ".repeat(LONG_INTRO_REPEAT)}map instructions` },
      { id: "title", title: "Map", section: "Usage", body: "Navigation" }
    ], "map");
    evidence.equal(results[0].id, "title");
    evidence.ok(results[1].snippet.includes("map instructions"));
    evidence.ok(results[1].snippet.startsWith("..."));
  })();
}

if (scenario === "8") {
  matched = true;
  (() => {
    const documents = createSearchDocuments("en");
    for (const [index, id] of [[CHARTS_GUIDE_INDEX, "charts-guide"], [NAVLOG_GUIDE_INDEX, "navlog-guide"]]) {
      evidence.ok(searchHelp(documents, screenshotWalkthrough.en.items[index]).some(result => result.id === id));
    }
  })();
}

if (scenario === "9") {
  matched = true;
  (() => {
    const documents = createSearchDocuments("en");
    for (const [query, id] of [
      ["Windows login", "install"],
      ["Ctrl+T", "efb-modes"],
      ["rotation rings", "efb-modes"],
      ["width and height change together", "efb-modes"],
      ["SHA-256", "antivirus"],
      ["UPX self-extracting", "antivirus"],
      ["platform fees", "support"]
    ]) {
      evidence.ok(searchHelp(documents, query).some(result => result.id === id), query);
    }
  })();
}

if (scenario === "10") {
  matched = true;
  for (const language of languages) {
    const documents = createSearchDocuments(language);
    const queries = efbModes[language].panelSteps.flatMap(([title, body, shortcut]) => [title, body, ...[shortcut].filter(Boolean)]);
    for (const query of queries) {
      evidence.ok(searchHelp(documents, query).some(result => result.id === "efb-modes"), `${language}: ${query}`);
    }
  }
}

if (scenario === "11") {
  matched = true;
  (() => {
    const documents = createSearchDocuments("en");
    for (const query of ["", " \t ", "nonexistent-word-xyz", "[.*]"]) {
      evidence.deepEqual(searchHelp(documents, query), []);
    }
  })();
}

if (scenario === "12") {
  matched = true;
  (() => {
    const text = "Ctrl+Maj+clic droit ; Ctrl + T ; Alt/Maj+molette ; Alt + Maj + glisser.";
    const html = renderToStaticMarkup(createElement(KeyboardText, null, text));
    evidence.deepEqual([...html.matchAll(/<kbd[^>]*>([^<]*)<\/kbd>/g)].map(match => match[1]),
      ["Ctrl", "Maj", "Ctrl", "T", "Alt", "Maj", "Alt", "Maj"]);
    evidence.equal(html.replace(/<[^<>]*>/g, "").replace(/\s/g, ""), text.replace(/\s/g, ""));
  })();
}

if (scenario === "13") {
  matched = true;
  (() => {
    const text = "按Ctrl+T显示。Altitude Controls Shifted Major PreCtrl.";
    const html = renderToStaticMarkup(createElement(KeyboardText, null, text));
    evidence.deepEqual([...html.matchAll(/<kbd[^>]*>([^<]*)<\/kbd>/g)].map(match => match[1]), ["Ctrl", "T"]);
    evidence.equal(html.replace(/<[^<>]*>/g, "").replace(/\s/g, ""), text.replace(/\s/g, ""));
  })();
}

if (scenario === "14") {
  matched = true;
  (() => {
    const text = "PDF: +/- or + / - to zoom; 95 + 5 = 100.";
    const html = renderToStaticMarkup(createElement(KeyboardText, null, text));
    evidence.deepEqual([...html.matchAll(/<kbd[^>]*>([^<]*)<\/kbd>/g)].map(match => match[1]), ["+", "-", "+", "-"]);
    evidence.equal(html.replace(/<[^<>]*>/g, "").replace(/\s/g, ""), text.replace(/\s/g, ""));
  })();
}

if (scenario === "15") {
  matched = true;
  (() => {
    for (const language of languages) {
      const labels = ["gallery", "workflow", "features"].map(targetId => {
        const html = renderToStaticMarkup(createElement(NextSectionButton, { language, targetId }));
        evidence.ok(html.includes(`aria-controls="${targetId}"`));
        evidence.match(html, /<svg/);
        return html.replace(/<[^<>]*>/g, "");
      });
      evidence.equal(new Set(labels).size, EXPECTED_LABEL_COUNT, language);
      evidence.ok(labels.every(label => label.trim().length > 0), language);
    }
  })();
}

if (scenario === "16") {
  matched = true;
  (() => {
    for (const language of languages) {
      const html = renderToStaticMarkup(createElement(Notifications, { language, onSelectTopic: () => { } }));
      evidence.equal([...html.matchAll(/<article\b/g)].length, 2, language);
      evidence.match(html, /popovertarget="important-messages"/i);
      evidence.match(html, /popover="auto"/);
      evidence.ok(html.includes(RESOURCE_LABELS[RENDERED_RESOURCE_INDEX]), language);
      evidence.match(html, /href="#release-1\.5\.0"/);
      evidence.match(html, /<h3[^>]*id="notification-version"[^>]*>[^<]*1\.5\.0/);
      evidence.ok(!html.includes("<details"), language);
      evidence.ok(!html.includes("<li"), language);
      evidence.ok(!html.includes("/releases/"), language);
    }
  })();
}

if (scenario === "17") {
  matched = true;
  await (async () => {
    const source = JSON.parse(await readFile(new URL("../../../vfrnav_efb/EFB/release_notes.json", import.meta.url), "utf8"));
    // The app changelog is the source of truth, oldest release first in the file.
    const changelog = [...source.release_notes].reverse().map(({ version, date }) => ({
      version, date: new Date(`${date} UTC`).toISOString().slice(0, 10)
    }));
    // Every release the app ships has its notes on the site, whether they are published yet or
    // still being prepared: the manifest is the only place the site takes them from.
    evidence.deepEqual(releaseManifest.map(({ version, date }) => ({ version, date })), changelog);
    // The site itself shows the manifest minus the releases still flagged as a draft, in the
    // same order.
    const notes = getReleaseNotes("en");
    const published = new Set(publishedReleases.map(release => release.version));
    evidence.deepEqual(
      notes.map(({ version, date }) => ({ version, date })),
      changelog.filter(({ version }) => published.has(version))
    );
    evidence.equal(new Set(notes.map(release => release.version)).size, notes.length);
    for (const release of notes) {
      evidence.ok(releaseTopics.some(topic => topic.id === `release-${release.version}`));
      evidence.equal(getTabFromHash(`#release-${release.version}`), "releases");
    }
  })();
}

function checkReleaseReferences(language, changes, id) {
  for (const match of releaseChanges.en[id].matchAll(/\(#\d+\)/g)) {
    evidence.ok(changes[id].includes(match[0]), `${language}: ${id}: ${match[0]}`);
  }
}

if (scenario === "18") {
  matched = true;
  const keys = Object.keys(releaseChanges.en).sort((a, b) => a.localeCompare(b));
  for (const language of languages) {
    const changes = releaseChanges[language];
    evidence.deepEqual(Object.keys(changes).sort((a, b) => a.localeCompare(b)), keys, language);
    for (const id of keys) {
      evidence.ok(changes[id].trim(), `${language}: ${id}`);
      evidence.equal(language === "en" || changes[id] !== releaseChanges.en[id], true, `${language}: ${id}`);
      checkReleaseReferences(language, changes, id);
    }
  }
}

function checkReleaseItems({ language, html, release }) {
  const releaseItems = release.groups.flatMap(group => group.categories.flatMap(category => category.items));
  for (const item of releaseItems) {
    const plainTextHtml = html.replace(/<a\b[^>]*>(#\d+)<\/a>/g, "$1");
    const renderedText = renderToStaticMarkup(createElement(KeyboardText, null, item));
    evidence.ok(plainTextHtml.includes(renderedText), `${language}: ${release.version}: ${item}`);
    for (const [, issueNumber] of item.matchAll(/#(\d+)/g)) {
      evidence.match(html, new RegExp(
        String.raw`<a href="https://github\.com/alx-home/msfs2024-vfrnav-efb/issues/${issueNumber}"[^>]*>#${issueNumber}</a>`
      ), `${language}: ${release.version}: #${issueNumber}`);
    }
  }
  if (release.version !== "1.5.0") {
    return;
  }
  for (const [pullNumber, issueNumber] of [
    ["323", "322"], ["326", "5"], ["328", "327"], ["330", "329"],
    ["325", "111"], ["320", "317"], ["324", "321"]
  ]) {
    evidence.ok(releaseItems.some(item => item.includes(`#${issueNumber}`)), `${language}: release references issue #${issueNumber}`);
    evidence.ok(!releaseItems.some(item => item.includes(`#${pullNumber}`)), `${language}: release does not reference PR #${pullNumber}`);
    evidence.match(html, new RegExp(
      String.raw`<a href="https://github\.com/alx-home/msfs2024-vfrnav-efb/issues/${issueNumber}"[^>]*>#${issueNumber}</a>`
    ), `${language}: ${release.version}: issue #${issueNumber}`);
  }
}

if (scenario === "19") {
  matched = true;
  for (const language of languages) {
    const notes = getReleaseNotes(language);
    for (const release of [notes[0], notes[notes.length - 1]]) {
      const html = renderToStaticMarkup(createElement(ReleasesPage, {
        language, locationHash: `#release-${release.version}`, onSelectTopic: () => { }
      }));
      evidence.ok(html.includes(`id="release-${release.version}"`));
      evidence.ok(html.includes(`<h3>${release.version}</h3>`));
      evidence.match(html, new RegExp(`datetime="${release.date}"`, "i"));
      evidence.equal([...html.matchAll(/<option\b/g)].length, notes.length);
      evidence.ok(html.includes(resourceUrls[0]));
      evidence.ok(!/[\u{1F527}\u{1F41E}]/u.test(html));
      evidence.match(html, /<h4[^>]*>[\s\S]*?<svg/);
      checkReleaseItems({ language, html, release });
    }
  }
}

if (scenario === "20") {
  matched = true;
  (() => {
    const html = renderToStaticMarkup(createElement(TabNavigation, {
      activeTab: "overview", labels: tabLabels.en, label: "Navigation", onSelect: () => { }
    }));
    const buttons = [...html.matchAll(/<button\b[\s\S]*?<\/button>/g)].map(match => match[0]);
    evidence.equal(buttons.length, tabIds.length);
    for (const [index, button] of buttons.entries()) {
      evidence.ok(button.includes(tabLabels.en[tabIds[index]]));
      if (tabIds[index] === "support") {
        const expectedSource = renderToStaticMarkup(createElement("img", { src: donationIcon, alt: "" })).match(/src="[^"]*"/)[0];
        evidence.ok(button.includes(expectedSource));
        evidence.match(button, /<img[^>]*alt=""/);
      } else {
        evidence.match(button, /<svg[^>]*aria-hidden="true"/);
      }
    }
  })();
}

if (scenario === "21") {
  matched = true;
  (() => {
    for (const language of languages) {
      const documents = createSearchDocuments(language);
      for (const release of getReleaseNotes(language)) {
        const item = release.groups[0].categories[0].items[0];
        evidence.ok(searchHelp(documents, item).some(result => result.id === `release-${release.version}`),
          `${language}: ${release.version}`);
      }
    }
  })();
}

if (scenario === "22") {
  matched = true;
  await (async () => {
    const source = JSON.parse(await readFile(new URL("../public/releases.json", import.meta.url), "utf8"));
    evidence.deepEqual(parseReleases(source), source);
    evidence.equal(source[0].version, "v1.5.0 (latest)");
    evidence.equal(scoreTone("0 / 71"), "green");
    evidence.equal(scoreTone("3 / 71"), "yellow");
    evidence.equal(scoreTone("4 / 71"), "red");
  })();
}

const scan = {
  type: "installer", filename: "installer.exe", sha256: "a".repeat(64),
  vt: `https://virustotal.com/gui/file/${"a".repeat(64)}`
};
const releases = [
  { version: "Alpha", date: "13-11-2026", scans: [scan, { ...scan, type: "community", filename: "community.zip" }] },
  { version: "Beta", date: "12-11-2026", scans: [{ ...scan, type: "server", filename: "server.exe" }] }
];

if (scenario === "23") {
  matched = true;
  (() => {
    evidence.deepEqual(filterReleases(releases, "Alpha", "  INSTALLER  ")[0].scans, [scan]);
    evidence.deepEqual(filterReleases(releases, "", "BETA"), [releases[1]]);
    evidence.deepEqual(filterReleases(releases, "", "COMMUNITY.ZIP")[0].scans, [releases[0].scans[1]]);
    evidence.deepEqual(filterReleases(releases, "Alpha", "server"), []);
  })();
}

if (scenario === "24") {
  matched = true;
  (() => {
    const stable = { ...releases[0], version: "v1.5.0 (under testing)" };
    const alpha = { ...releases[0], version: ALPHA_REPORT_VERSION };
    const reports = [stable, alpha, { ...releases[0], version: "v1.5.1 (latest)" }];
    evidence.equal(findVersionReport(reports, "1.5.0"), stable);
    evidence.equal(findVersionReport(reports, ALPHA_REPORT_VERSION), alpha);
    evidence.equal(findVersionReport(reports, "1.5"), undefined);
    evidence.equal(findVersionReport(reports, "1.4.0"), undefined);
    evidence.equal(findVersionReport([{ ...stable, scans: [] }], "1.5.0"), undefined);
    evidence.equal(getTabFromHash("#antivirus-1.5.0"), "antivirus");
    evidence.deepEqual(filterReleases(reports, findVersionReport(reports, "1.5.0").version, ""), [stable]);
  })();
}

if (scenario === "25") {
  matched = true;
  (() => {
    evidence.throws(() => parseReleases({}), /array/);
    for (const change of [
      { sha256: "invalid" },
      { vt: "https://example.com/report" }, { filename: null }
    ]) {
      evidence.throws(() => parseReleases([{ ...releases[0], scans: [{ ...scan, ...change }] }]));
    }
  })();
}

if (scenario === "26") {
  matched = true;
  (() => {
    const analysis = {
      analyzedAt: "2026-11-13T21:00:00.000Z", score: "1 / 70",
      vendors: [{ name: "Vendor", category: "malicious", label: "Trojan.Test" }]
    };
    const snapshot = { checkedAt: "2026-11-13T22:00:00.000Z", files: { [scan.sha256]: analysis } };
    evidence.deepEqual(parseVirusTotalSnapshot(snapshot), snapshot);
    evidence.deepEqual(parseVirusTotalSnapshot({ checkedAt: null, files: {} }), { checkedAt: null, files: {} });
    for (const change of [{ score: "0 / 70" }, { score: "1 / 0" }, { analyzedAt: "invalid" },
    { vendors: [{ name: "Vendor", category: "harmless", label: null }] }]) {
      evidence.throws(() => parseVirusTotalSnapshot({ ...snapshot, files: { [scan.sha256]: { ...analysis, ...change } } }));
    }
    evidence.throws(() => parseVirusTotalSnapshot({ ...snapshot, checkedAt: null }));
  })();
}

if (scenario === "27") {
  matched = true;
  (() => {
    const analysis = {
      analyzedAt: "2026-11-13T21:00:00.000Z", score: "1 / 70",
      vendors: [{ name: "Test vendor", category: "suspicious", label: "<script>unsafe</script>" }]
    };
    for (const language of languages) {
      const render = value => renderToStaticMarkup(createElement(VirusTotalAnalysis, { language, analysis: value }));
      const escaped = value => renderToStaticMarkup(createElement("span", null, value)).slice(SPAN_PREFIX_LENGTH, SPAN_OFFSET_FROM_END);
      const html = render(analysis);
      evidence.ok(html.includes("Test vendor"));
      evidence.ok(html.includes("suspicious"));
      evidence.ok(html.includes("&lt;script&gt;unsafe&lt;/script&gt;"));
      evidence.ok(!html.includes("<script>"));
      evidence.ok(render(undefined).includes(escaped(antivirusUpdates[language].pending)), language);
      const clear = render({ ...analysis, score: "0 / 70", vendors: [] });
      evidence.ok(clear.includes(escaped(antivirusUpdates[language].none)), language);
      evidence.ok(!clear.includes(escaped(antivirusUpdates[language].pending)), language);
    }
  })();
}

if (!matched) { throw new Error(`Unknown help scenario: ${scenario}`); }
const orderedCleanup = cleanup.toReversed();
const runCleanup = async index => {
  if (index >= orderedCleanup.length) {
    return;
  }
  await orderedCleanup[index]();
  await runCleanup(index + 1);
};
await runCleanup(0);
writeEvidence();
