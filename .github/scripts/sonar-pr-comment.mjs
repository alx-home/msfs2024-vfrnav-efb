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

/**
 * Publish the SonarQube pull-request findings as a single sticky GitHub comment.
 *
 * The SonarQube Community Branch Plugin exposes every finding as a GitHub check-run annotation.
 * This script reads those annotations with the workflow token and renders them by file, severity
 * and line. It never reads or prints the SonarQube server URL and never links to it.
 *
 * Environment: GITHUB_TOKEN, GITHUB_REPOSITORY, PR_NUMBER, HEAD_SHA.
 */

import { pathToFileURL } from "node:url";

export const COMMENT_MARKER = "<!-- sonar-pr-issue-list -->";
export const SONAR_CHECK_NAME = "SonarQube Code Analysis";
export const MAX_COMMENT_LENGTH = 60000;

const SEVERITY_ORDER = { failure: 0, warning: 1, notice: 2 };
const SEVERITY_LABELS = { failure: "Error", warning: "Warning", notice: "Notice" };
const SEVERITY_ICONS = { failure: "❌", warning: "⚠️", notice: "ℹ️" };
const API_VERSION = "2022-11-28";
const PER_PAGE = 100;
const MAX_ERROR_DETAIL_LENGTH = 500;
const DEFAULT_ATTEMPTS = 10;
const DEFAULT_DELAY_MS = 3000;
const TRUNCATION_RESERVE = 260;
const FILE_HEADING_PREFIX = "### ";
const DETAILS_OPEN = "<details>";
const DETAILS_CLOSE = "</details>";
const UNKNOWN_FILE = "(unknown file)";

function severityRank(level) {
   return SEVERITY_ORDER[level] ?? SEVERITY_ORDER.notice;
}

function severityLabel(level) {
   return SEVERITY_LABELS[level] ?? "Notice";
}

function severityIcon(level) {
   return SEVERITY_ICONS[level] ?? SEVERITY_ICONS.notice;
}

function pluralize(count, singular) {
   if (count === 1) {
      return `${count} ${singular}`;
   }
   return `${count} ${singular}s`;
}

function annotationLine(annotation) {
   return annotation.start_line ?? annotation.end_line ?? annotation.line ?? 0;
}

/** Escape text so Sonar messages cannot alter the comment's Markdown structure. */
export function escapeMarkdown(text) {
   return String(text ?? "")
      .replaceAll(/[\r\n]+/g, " ")
      .replaceAll("\\", "\\\\")
      .replaceAll(/([`*_[\]<>])/g, String.raw`\$1`)
      .trim();
}

function escapeHtml(text) {
   return String(text ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
}

export function sortAnnotations(annotations) {
   return [...annotations].sort((left, right) => {
      const pathOrder = String(left.path ?? "").localeCompare(String(right.path ?? ""));
      if (pathOrder !== 0) {
         return pathOrder;
      }

      const rankOrder = severityRank(left.annotation_level) - severityRank(right.annotation_level);
      if (rankOrder !== 0) {
         return rankOrder;
      }

      const lineOrder = annotationLine(left) - annotationLine(right);
      if (lineOrder !== 0) {
         return lineOrder;
      }

      return String(left.message ?? "").localeCompare(String(right.message ?? ""));
   });
}

function severityCounts(annotations) {
   const counts = { failure: 0, warning: 0, notice: 0 };
   for (const annotation of annotations) {
      if (Object.hasOwn(counts, annotation.annotation_level)) {
         counts[annotation.annotation_level] += 1;
      } else {
         counts.notice += 1;
      }
   }
   return counts;
}

function severityBreakdown(counts) {
   return [
      `${SEVERITY_ICONS.failure} ${pluralize(counts.failure, "error")}`,
      `${SEVERITY_ICONS.warning} ${pluralize(counts.warning, "warning")}`,
      `${SEVERITY_ICONS.notice} ${pluralize(counts.notice, "notice")}`
   ].join(" · ");
}

function summaryLine(annotations) {
   const issueCount = pluralize(annotations.length, "new issue");
   return `**${issueCount}:** ${severityBreakdown(severityCounts(annotations))}.`;
}

function titleLine(conclusion) {
   if (conclusion === "success") {
      return "## SonarQube PR analysis — Quality Gate passed";
   }
   return "## SonarQube PR analysis — Quality Gate failed";
}

function detailsSummary(count, files) {
   // A <details> block without an open attribute is collapsed by default on GitHub.
   return `<summary>Show ${pluralize(count, "issue")} in ${pluralize(files, "file")}</summary>`;
}

function groupByPath(sorted) {
   const groups = new Map();
   for (const annotation of sorted) {
      const path = String(annotation.path ?? UNKNOWN_FILE);
      if (!groups.has(path)) {
         groups.set(path, []);
      }
      groups.get(path).push(annotation);
   }
   return groups;
}

function issueLine(annotation) {
   const line = annotationLine(annotation);
   let location = "";
   if (line > 0) {
      location = ` · \`L${line}\``;
   }
   const message = escapeMarkdown(annotation.message);
   const level = annotation.annotation_level;
   return `- ${severityIcon(level)} **${severityLabel(level)}**${location} — ${message}`;
}

function reportedSeverityBreakdown(counts) {
   const parts = [];
   if (counts.failure > 0) {
      parts.push(`${SEVERITY_ICONS.failure} ${pluralize(counts.failure, "error")}`);
   }
   if (counts.warning > 0) {
      parts.push(`${SEVERITY_ICONS.warning} ${pluralize(counts.warning, "warning")}`);
   }
   if (counts.notice > 0) {
      parts.push(`${SEVERITY_ICONS.notice} ${pluralize(counts.notice, "notice")}`);
   }
   return parts.join(" · ");
}

function fileBlock(path, annotations) {
   const breakdown = reportedSeverityBreakdown(severityCounts(annotations));
   const summary = `${pluralize(annotations.length, "issue")}: ${breakdown}.`;
   const lines = [
      DETAILS_OPEN,
      `<summary><code>${escapeHtml(path)}</code> — ${summary}</summary>`,
      "",
      ...annotations.map(issueLine),
      "",
      DETAILS_CLOSE
   ];
   return lines.join("\n");
}

function buildDocument({ header, total, fileBlocks, shown, omitted }) {
   const lines = [...header, DETAILS_OPEN, detailsSummary(total, fileBlocks.length), ""];
   let body = `${lines.join("\n")}\n`;
   if (shown.length > 0) {
      body += `${shown.join("\n\n")}\n\n`;
   }
   if (omitted > 0) {
      body += `_Showing the first ${total - omitted} of ${total} issues; ${omitted} more are available as annotations on the SonarQube Code Analysis check._\n\n`;
   }
   return `${body}${DETAILS_CLOSE}\n`;
}

function fitFileBlocks({ header, total, fileBlocks, maxLength }) {
   const kept = [...fileBlocks];
   let shownCount = fileBlocks.reduce((count, block) => count + block.annotations.length, 0);
   let body = buildDocument({ header, total, fileBlocks, shown: kept.map(block => block.text), omitted: 0 });
   while (kept.length > 0 && body.length > maxLength) {
      const removed = kept.pop();
      shownCount -= removed.annotations.length;
      body = buildDocument({
         header,
         total,
         fileBlocks,
         shown: kept.map(block => block.text),
         omitted: total - shownCount
      });
   }
   return body;
}

/**
 * Render check-run annotations as one Markdown comment.
 *
 * @param {{annotations: object[], conclusion?: string, maxLength?: number}} input
 * @returns {string}
 */
export function renderComment({ annotations, conclusion = "failure", maxLength = MAX_COMMENT_LENGTH }) {
   const sorted = sortAnnotations(annotations);
   const header = [
      COMMENT_MARKER,
      titleLine(conclusion),
      "",
      summaryLine(sorted),
      ""
   ];

   if (sorted.length === 0) {
      let message = "No new SonarQube issues were reported as annotations for this pull request.";
      if (conclusion === "success") {
         message = "No new SonarQube issues were reported for this pull request.";
      }
      header.push(message);
      return `${header.join("\n")}\n`;
   }

   const groups = groupByPath(sorted);
   const fileBlocks = [...groups.entries()].map(([path, items]) => {
      const text = fileBlock(path, items);
      return { annotations: items, text };
   });
   const full = buildDocument({
      header,
      fileBlocks,
      total: sorted.length,
      shown: fileBlocks.map(block => block.text),
      omitted: 0
   });
   if (full.length <= maxLength) {
      return full;
   }
   return fitFileBlocks({ header, fileBlocks, maxLength, total: sorted.length });
}

function githubHeaders(token) {
   return {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": API_VERSION,
      "User-Agent": "vfrnav-sonar-pr-comment"
   };
}

async function githubRequest(url, { token, method = "GET", body } = {}) {
   const headers = githubHeaders(token);
   let payload;
   if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      payload = JSON.stringify(body);
   }

   const response = await fetch(url, { method, headers, body: payload });
   if (!response.ok) {
      const detail = await response.text();
      throw new Error(`GitHub API ${method} ${url} returned ${response.status}: ${detail.slice(0, MAX_ERROR_DETAIL_LENGTH)}`);
   }

   const text = await response.text();
   let data = null;
   if (text) {
      data = JSON.parse(text);
   }
   return { data, link: response.headers.get("link") };
}

function nextLink(linkHeader) {
   if (!linkHeader) {
      return null;
   }
   for (const part of linkHeader.split(",")) {
      if (part.includes('rel="next"')) {
         return part.split(";")[0].trim().replace(/^<|>$/g, "");
      }
   }
   return null;
}

async function listCheckRuns(repo, sha, token) {
   const url = `https://api.github.com/repos/${repo}/commits/${sha}/check-runs?per_page=${PER_PAGE}&filter=all`;
   const { data } = await githubRequest(url, { token });
   return data.check_runs ?? [];
}

function parseWaitInteger(value, fallback, minimum) {
   const parsed = Number.parseInt(value ?? String(fallback), 10);
   if (Number.isFinite(parsed) && parsed >= minimum) {
      return parsed;
   }
   return fallback;
}

function waitForTimeout(delayMs) {
   return new Promise(resolve => {
      setTimeout(resolve, delayMs);
   });
}

async function pollForSonarCheckRun({ repo, sha, token, remaining, delayMs }) {
   const runs = await listCheckRuns(repo, sha, token);
   const [latest] = runs
      .filter(run => run.name === SONAR_CHECK_NAME || run.name.endsWith(`] ${SONAR_CHECK_NAME}`))
      .sort((left, right) => (right.id ?? 0) - (left.id ?? 0));
   if (latest?.status === "completed") {
      return latest;
   }
   if (remaining <= 1) {
      return null;
   }
   await waitForTimeout(delayMs);
   return pollForSonarCheckRun({ repo, sha, token, delayMs, remaining: remaining - 1 });
}

async function findSonarCheckRun(repo, sha, token, { attempts = DEFAULT_ATTEMPTS, delayMs = DEFAULT_DELAY_MS } = {}) {
   return pollForSonarCheckRun({ repo, sha, token, delayMs, remaining: attempts });
}

async function collectAnnotations(url, token, annotations) {
   const { data, link } = await githubRequest(url, { token });
   annotations.push(...data);
   const next = nextLink(link);
   if (!next) {
      return annotations;
   }
   return collectAnnotations(next, token, annotations);
}

async function listAnnotations(repo, checkRunId, token) {
   const url = `https://api.github.com/repos/${repo}/check-runs/${checkRunId}/annotations?per_page=${PER_PAGE}`;
   return collectAnnotations(url, token, []);
}

async function findMatchingComment(url, token) {
   const { data, link } = await githubRequest(url, { token });
   const existing = data.find(comment => String(comment.body ?? "").includes(COMMENT_MARKER));
   if (existing) {
      return existing;
   }
   const next = nextLink(link);
   if (!next) {
      return null;
   }
   return findMatchingComment(next, token);
}

async function findExistingComment(repo, prNumber, token) {
   const url = `https://api.github.com/repos/${repo}/issues/${prNumber}/comments?per_page=${PER_PAGE}`;
   return findMatchingComment(url, token);
}

async function upsertComment(repo, prNumber, token, body) {
   const existing = await findExistingComment(repo, prNumber, token);
   if (existing) {
      await githubRequest(`https://api.github.com/repos/${repo}/issues/comments/${existing.id}`, {
         token,
         method: "PATCH",
         body: { body }
      });
      return "updated";
   }

   await githubRequest(`https://api.github.com/repos/${repo}/issues/${prNumber}/comments`, {
      token,
      method: "POST",
      body: { body }
   });
   return "created";
}

async function main() {
   const token = process.env.GITHUB_TOKEN;
   const repo = process.env.GITHUB_REPOSITORY;
   const prNumber = process.env.PR_NUMBER;
   const headSha = process.env.HEAD_SHA;

   if (!token || !repo || !prNumber || !headSha) {
      throw new Error("GITHUB_TOKEN, GITHUB_REPOSITORY, PR_NUMBER and HEAD_SHA are required");
   }

   const checkRun = await findSonarCheckRun(repo, headSha, token, {
      attempts: parseWaitInteger(process.env.SONAR_CHECK_WAIT_ATTEMPTS, DEFAULT_ATTEMPTS, 1),
      delayMs: parseWaitInteger(process.env.SONAR_CHECK_WAIT_DELAY_MS, DEFAULT_DELAY_MS, 0)
   });

   if (!checkRun) {
      throw new Error(`No completed "${SONAR_CHECK_NAME}" check run found for ${headSha}`);
   }

   const annotations = await listAnnotations(repo, checkRun.id, token);
   const body = renderComment({ annotations, conclusion: checkRun.conclusion });
   const action = await upsertComment(repo, prNumber, token, body);
   process.stdout.write(
      `${action} SonarQube PR comment on #${prNumber}: ${annotations.length} issue(s), check run ${checkRun.id}\n`
   );
}

const invokedDirectly =
   process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
   try {
      await main();
   } catch (error) {
      process.stderr.write(`${error.stack ?? error}\n`);
      process.exitCode = 1;
   }
}
