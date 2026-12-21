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

export type Scan = { type: string; filename: string; sha256: string; vt: string };
export type Release = { version: string; date: string; scans: Scan[] };
export type VendorDetection = { name: string; category: "malicious" | "suspicious"; label: string | null };
export type FileAnalysis = { analyzedAt: string; score: string; vendors: VendorDetection[] };
export type VirusTotalSnapshot = { checkedAt: string | null; files: Record<string, FileAnalysis> };

/** Hash used by VirusTotal, lower case for stored snapshots. */
const SHA256 = /^[a-f0-9]{64}$/;
/** Hash used by VirusTotal, case insensitive for user-supplied reports. */
const SHA256_ANY_CASE = /^[a-f0-9]{64}$/i;
/** `"<detections> / <total>"`, the score format VirusTotal exposes. */
const DETECTION_SCORE = /^\d+ \/ \d+$/;
/** ISO-8601 timestamp with milliseconds and a `Z` suffix, as written by `toISOString`. */
const ISO_TIMESTAMP = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
/** Hosts a VirusTotal file report may live on. */
const VIRUSTOTAL_HOSTS: ReadonlySet<string> = new Set(["virustotal.com", "www.virustotal.com"]);
/** Characters `\s` matches in a version label. */
const WHITESPACE_CHARACTERS = " \t\n\r\f\v";
/** Detection count above which a tone is no longer a warning. */
const WARNING_DETECTION_LIMIT = 3;
/** `<title>`, used to build the report URL of a hash. */
const VIRUSTOTAL_REPORT_PATH = "/gui/file/";

/** @returns Whether the value is a non-null object. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** @returns Whether the value is a canonical ISO-8601 timestamp. */
function isTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_TIMESTAMP.test(value)) {
    return false;
  }

  return Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

/** @returns Whether the value is a well-formed vendor detection. */
function isVendorDetection(value: unknown): value is VendorDetection {
  if (!isRecord(value) || typeof value.name !== "string" || value.name.trim() === "") {
    return false;
  }

  if (value.category !== "malicious" && value.category !== "suspicious") {
    return false;
  }

  return value.label === null || typeof value.label === "string";
}

/** @returns Whether the value is a well-formed file analysis, before its vendors are checked. */
function isFileAnalysisShape(value: Record<string, unknown>): boolean {
  if (!isTimestamp(value.analyzedAt)) {
    return false;
  }

  if (typeof value.score !== "string" || !DETECTION_SCORE.test(value.score)) {
    return false;
  }

  return Array.isArray(value.vendors);
}

/** @returns Whether the score agrees with the number of reported vendors. */
function hasConsistentDetectionCount(score: string, vendors: readonly unknown[]): boolean {
  const [detections, total] = score.split("/").map(Number);

  if (!Number.isSafeInteger(total) || !Number.isSafeInteger(detections)) {
    return false;
  }

  if (detections > total || total === 0) {
    return false;
  }

  return detections === vendors.length;
}

/**
 * Reads one entry of the `files` map.
 *
 * @param file Raw entry.
 * @returns Validated analysis.
 * @throws When the entry does not match the snapshot schema.
 */
function parseFileAnalysis(file: unknown): FileAnalysis {
  if (!isRecord(file) || !isFileAnalysisShape(file)) {
    throw new Error("Invalid VirusTotal file analysis.");
  }

  const vendors = (file.vendors as unknown[]).map(parseVendorDetection);
  if (!hasConsistentDetectionCount(file.score as string, vendors)) {
    throw new Error("Inconsistent VirusTotal detection count.");
  }

  return { analyzedAt: file.analyzedAt as string, score: file.score as string, vendors };
}

/**
 * @param vendor Raw vendor detection.
 * @returns Validated detection.
 * @throws When the entry does not match the schema.
 */
function parseVendorDetection(vendor: unknown): VendorDetection {
  if (!isVendorDetection(vendor)) {
    throw new Error("Invalid VirusTotal vendor detection.");
  }

  return { name: vendor.name, category: vendor.category, label: vendor.label };
}

/**
 * Checks the snapshot envelope before its files are read.
 *
 * @param value Raw snapshot.
 * @returns Whether the value is a snapshot envelope.
 */
function isSnapshotEnvelope(value: Record<string, unknown>): boolean {
  if (!isRecord(value.files) || Array.isArray(value.files)) {
    return false;
  }

  if (value.checkedAt === null) {
    return Object.keys(value.files).length === 0;
  }

  return isTimestamp(value.checkedAt);
}

/**
 * @param value Raw snapshot, typically a parsed JSON file.
 * @returns Validated snapshot.
 * @throws When the value does not match the snapshot schema.
 */
export function parseVirusTotalSnapshot(value: unknown): VirusTotalSnapshot {
  if (!isRecord(value) || !isSnapshotEnvelope(value)) {
    throw new Error("Invalid VirusTotal snapshot.");
  }

  const files: Record<string, FileAnalysis> = {};
  for (const [hash, file] of Object.entries(value.files as Record<string, unknown>)) {
    if (!SHA256.test(hash)) {
      throw new Error("Invalid VirusTotal file analysis.");
    }

    files[hash] = parseFileAnalysis(file);
  }

  return { checkedAt: value.checkedAt as string | null, files };
}

/**
 * @param release Raw release report.
 * @returns Validated release.
 * @throws When the entry does not match the release schema.
 */
function parseRelease(release: unknown): Release {
  if (!isRecord(release) || !isReleaseShape(release)) {
    throw new Error("Invalid release report.");
  }

  return {
    version: release.version as string,
    date: release.date as string,
    scans: (release.scans as unknown[]).map(parseScan),
  };
}

/** @returns Whether the value looks like a release report. */
function isReleaseShape(release: Record<string, unknown>): boolean {
  if (typeof release.version !== "string" || typeof release.date !== "string") {
    return false;
  }

  return Array.isArray(release.scans);
}

/** @returns Whether the value looks like an antivirus scan. */
function isScanShape(scan: Record<string, unknown>): boolean {
  if (typeof scan.type !== "string" || typeof scan.filename !== "string") {
    return false;
  }

  if (typeof scan.sha256 !== "string" || !SHA256_ANY_CASE.test(scan.sha256)) {
    return false;
  }

  return typeof scan.vt === "string";
}

/**
 * @param scan Raw antivirus scan.
 * @returns Validated scan.
 * @throws When the entry does not match the scan schema.
 */
function parseScan(scan: unknown): Scan {
  if (!isRecord(scan) || !isScanShape(scan)) {
    throw new Error("Invalid antivirus scan.");
  }

  const sha256 = scan.sha256 as string;
  const report = new URL(scan.vt as string);
  if (report.protocol !== "https:") {
    throw new Error("Invalid antivirus report result or URL.");
  }

  if (!VIRUSTOTAL_HOSTS.has(report.hostname) || report.pathname !== `${VIRUSTOTAL_REPORT_PATH}${sha256}`) {
    throw new Error("Invalid antivirus report result or URL.");
  }

  return { sha256, type: scan.type as string, filename: scan.filename as string, vt: scan.vt as string };
}

/**
 * @param value Raw release reports, typically a parsed JSON file.
 * @returns Validated releases.
 * @throws When the value is not an array or an entry does not match the schema.
 */
export function parseReleases(value: unknown): Release[] {
  if (!Array.isArray(value)) {
    throw new TypeError("Expected an array of release reports.");
  }

  return value.map(parseRelease);
}

/**
 * @param releases Validated releases.
 * @param version Version to keep, or an empty string to keep every release.
 * @param query Case-insensitive text to search in the scans.
 * @returns Releases that still have a matching scan, with only the matching scans kept.
 */
export function filterReleases(releases: readonly Release[], version: string, query: string): Release[] {
  const search = query.trim().toLowerCase();
  const matches = (scan: Scan, release: Release): boolean =>
    `${release.version} ${scan.type} ${scan.filename}`.toLowerCase().includes(search);

  return releases
    .filter(release => version === "" || release.version === version)
    .flatMap(release => {
      const scans = release.scans.filter(scan => matches(scan, release));
      return scans.length > 0 ? [{ ...release, scans }] : [];
    });
}

/**
 * Version label without the decorations a report may carry: the leading `v` and the status note
 * a published release adds, such as `v1.5.0 (latest)`.
 *
 * Done by index rather than with a regex on purpose: `/\\s+\\([^)]*\\)$/` reads well but costs
 * quadratically on a long input without a closing parenthesis, and this version comes from a
 * published JSON file.
 *
 * @param version Version label of a release.
 * @returns The bare version, for example `1.5.0`.
 */
export function bareVersion(version: string): string {
  const withoutPrefix = version.startsWith("v") && isDigit(version.charAt(1)) ? version.slice(1) : version;

  if (!withoutPrefix.endsWith(")")) {
    return withoutPrefix;
  }

  const open = withoutPrefix.lastIndexOf("(");
  if (open <= 0) {
    return withoutPrefix;
  }

  // The note has to be separated from the version by whitespace, and `[^)]*` cannot cross a `)`,
  // which is what `lastIndexOf` guarantees by picking the last opening parenthesis.
  const before = withoutPrefix.slice(0, open);
  let end = before.length;
  while (end > 0 && isWhitespace(before.charAt(end - 1))) {
    end -= 1;
  }

  return end === 0 ? withoutPrefix : before.slice(0, end);
}

/**
 * @param character Character to test.
 * @returns Whether the character is an ASCII digit.
 */
function isDigit(character: string): boolean {
  return character >= "0" && character <= "9";
}

/**
 * @param character Character to test.
 * @returns Whether the character is one of the whitespace characters `\s` matches.
 */
function isWhitespace(character: string): boolean {
  return WHITESPACE_CHARACTERS.includes(character);
}

/**
 * @param releases Validated releases.
 * @param version Bare version to look for.
 * @returns The matching release, if any.
 */
export function findVersionReport(releases: readonly Release[], version: string): Release | undefined {
  return releases.find(release => release.scans.length > 0 && bareVersion(release.version) === version);
}

/** Traffic-light tone used to colour a scan result. */
export type Tone = "green" | "yellow" | "red";

/**
 * @param score `"<detections> / <total>"` score.
 * @returns Traffic-light tone matching the detection count.
 */
export function scoreTone(score: string): Tone {
  const detections = Number(score.split("/")[0]);

  if (detections === 0) {
    return "green";
  }

  if (detections <= WARNING_DETECTION_LIMIT) {
    return "yellow";
  }

  return "red";
}