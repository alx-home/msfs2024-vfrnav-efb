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
import { useCallback, useState } from "react";
import type { Language } from "../content";
import { antivirusText, formatReportVersion } from "../content/antivirus";
import { antivirusUpdates } from "../content/antivirusUpdates";
import { filterReleases, findVersionReport } from "../reports";
import { useAntivirusReports, useVirusTotalResults } from "../useAntivirusReports";
import SectionHeading from "../components/SectionHeading";
import SupportIcon from "../components/SupportIcon";
import VirusTotalAnalysis from "../components/VirusTotalAnalysis";

type VirusTotalState = ReturnType<typeof useVirusTotalResults>["state"];
type AntivirusText = (typeof antivirusText)[Language];
type ReportRelease = ReturnType<typeof filterReleases>[number];

function AntivirusScan({ language, scan, text, resultsState }: {
  readonly language: Language;
  readonly scan: ReportRelease["scans"][number];
  readonly text: AntivirusText;
  readonly resultsState: VirusTotalState;
}) {
  return <li key={scan.sha256} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-4 p-6 max-[600px]:grid-cols-1">
    <div className="min-w-0">
      <span className="mb-1 block text-xs tracking-wide text-muted uppercase">{text.component}</span>
      <h4 className="font-semibold text-ink">{scan.type}</h4>
      <p className="mt-1 text-sm break-all text-muted">{scan.filename}</p>
    </div>
    <div className="flex flex-wrap items-center gap-3">
      <a className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line px-3 text-sm font-semibold text-accent no-underline hover:border-accent"
        href={scan.vt} target="_blank" rel="noopener noreferrer">{text.view}<SupportIcon name="arrow" /></a>
    </div>
    {resultsState.status === "ready" && <div className="col-span-full min-w-0">
      <VirusTotalAnalysis language={language} analysis={resultsState.value.files[scan.sha256]} />
    </div>}
    <p className="col-span-full min-w-0 rounded-lg bg-page/50 px-4 py-3 text-xs leading-6 text-muted">
      <span className="mr-3 font-semibold">{text.hash}</span><code className="break-all select-all">{scan.sha256}</code>
    </p>
  </li>;
}

function AntivirusResultsList({ language, text, releases, resultsState }: {
  readonly language: Language;
  readonly text: AntivirusText;
  readonly releases: ReturnType<typeof filterReleases>;
  readonly resultsState: VirusTotalState;
}) {
  return <>
    {!releases.length && <output className="block py-8 text-muted">{text.empty}</output>}
    <div className="space-y-8">
      {releases.map(release => <article key={release.version} className="overflow-hidden rounded-2xl border border-line bg-surface">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-accent/5 px-6 py-5">
          <h3 className="text-xl font-bold text-accent">{formatReportVersion(release.version, language)}</h3>
          <span className="text-sm text-muted">{release.date}</span>
        </header>
        <ul className="divide-y divide-line">
          {release.scans.map(scan => <AntivirusScan key={scan.sha256} language={language} scan={scan} text={text} resultsState={resultsState} />)}
        </ul>
      </article>)}
    </div>
  </>;
}

function VirusTotalStatus({ language, text, state, retry }: {
  readonly language: Language;
  readonly text: AntivirusText;
  readonly state: VirusTotalState;
  readonly retry: () => void;
}) {
  if (state.status === "loading") {
    return <output className="mb-6 block text-muted">{text.loading}</output>;
  }
  if (state.status === "error") {
    return <div role="alert" className="mb-6 rounded-xl border border-red-400/30 p-4">
      <p className="text-red-300">{text.error}</p>
      <button type="button" className="mt-2 min-h-11 cursor-pointer text-accent underline" onClick={retry}>{text.retry}</button>
    </div>;
  }
  const checkedAt = state.value.checkedAt;
  if (!checkedAt) {
    return <p className="mb-6 text-sm text-muted">{antivirusUpdates[language].pending}</p>;
  }
  return <p className="mb-6 text-sm text-muted">
    {antivirusUpdates[language].checked}: <time dateTime={checkedAt}>
      {new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" }).format(new Date(checkedAt))}
    </time>
  </p>;
}

function ReportsFilters({ language, text, state, query, selectedVersion, setQuery, setVersion }: {
  readonly language: Language;
  readonly text: AntivirusText;
  readonly state: ReturnType<typeof useAntivirusReports>["state"];
  readonly query: string;
  readonly selectedVersion: string;
  readonly setQuery: (value: string) => void;
  readonly setVersion: (value: string) => void;
}) {
  if (state.status !== "ready") {
    return null;
  }
  return <div className="mb-8 grid grid-cols-[minmax(0,1fr)_auto] gap-4 max-[600px]:grid-cols-1">
    <label className="relative min-w-0">
      <span className="sr-only">{text.search}</span>
      <span className="pointer-events-none absolute top-3.5 left-4 text-muted"><SupportIcon name="search" /></span>
      <input id="report-search" type="search" value={query} onChange={event => setQuery(event.currentTarget.value)}
        placeholder={text.search}
        className="min-h-12 w-full min-w-0 rounded-xl border border-line bg-surface py-3 pr-4 pl-11 text-ink focus-visible:outline-2 focus-visible:outline-accent" />
    </label>
    <label className="min-w-0">
      <span className="sr-only">{text.releases}</span>
      <select id="report-release" value={selectedVersion} onChange={event => setVersion(event.currentTarget.value)}
        className="min-h-12 w-full min-w-0 rounded-xl border border-line bg-surface px-4 py-3 text-ink">
        <option value="">{text.releases}</option>
        {state.releases.map(release => <option key={release.version} value={release.version}>{formatReportVersion(release.version, language)}</option>)}
      </select>
    </label>
  </div>;
}

function resolveSelectedVersion(
  locationHash: string,
  version: string | null,
  state: ReturnType<typeof useAntivirusReports>["state"]
) {
  if (state.status !== "ready") {
    return version ?? "";
  }

  let fallbackVersion = "";
  if (locationHash.startsWith("#antivirus-")) {
    const requestedVersion = locationHash.slice("#antivirus-".length);
    fallbackVersion = findVersionReport(state.releases, requestedVersion)?.version ?? requestedVersion;
  }
  return version ?? fallbackVersion;
}

export default function AntivirusPage({ language, locationHash }: { readonly language: Language; readonly locationHash: string }) {
  const text = antivirusText[language];
  const { state, retry } = useAntivirusReports();
  const results = useVirusTotalResults();
  const updateText = antivirusUpdates[language];
  const virusTotal = results.state;
  const [versionState, setVersionState] = useState<{ readonly hash: string; readonly version: string | null }>({ hash: locationHash, version: null });
  const [queryState, setQueryState] = useState<{ readonly hash: string; readonly query: string }>({ hash: locationHash, query: "" });
  const version = versionState.hash === locationHash ? versionState.version : null;
  const query = queryState.hash === locationHash ? queryState.query : "";
  const setVersion = useCallback((value: string) => setVersionState({ hash: locationHash, version: value }), [locationHash]);
  const setQuery = useCallback((value: string) => setQueryState({ hash: locationHash, query: value }), [locationHash]);

  const selectedVersion = resolveSelectedVersion(locationHash, version, state);
  const releases = state.status === "ready" ? filterReleases(state.releases, selectedVersion, query) : [];
  return (
    <section id="antivirus" className="scroll-mt-24 py-[clamp(3.4rem,7vw,5rem)] max-[600px]:py-10">
      <SectionHeading title={text.title} description={text.subtitle} />
      <div className="mb-8 flex items-start gap-4 rounded-2xl border border-sky/25 bg-sky/5 p-5 text-sm leading-7 text-muted">
        <span className="mt-1 shrink-0 text-sky"><SupportIcon name="shield" /></span>
        <div className="min-w-0 space-y-3">
          <p>{text.packing}</p>
          <p>{text.installed}</p>
        </div>
      </div>
      <p className="mb-4 text-sm leading-7 text-muted">{updateText.explanation}</p>
      <VirusTotalStatus language={language} text={text} state={virusTotal} retry={results.retry} />
      {state.status === "loading" && <output className="block py-8 text-muted">{text.loading}</output>}
      {state.status === "error" && <div role="alert" className="rounded-2xl border border-red-400/30 bg-surface p-6">
        <p className="mb-4 text-red-300">{text.error}</p>
        <button type="button" className="min-h-11 cursor-pointer rounded-lg border border-line px-4 text-ink hover:border-accent"
          onClick={retry}>{text.retry}</button>
      </div>}
      {state.status === "ready" && <>
        <ReportsFilters text={text} state={state} query={query} selectedVersion={selectedVersion} setQuery={setQuery} setVersion={setVersion} language={language} />
        <AntivirusResultsList language={language} text={text} releases={releases} resultsState={virusTotal} />
      </>}
    </section>
  );
}
