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

import { useEffect, useState } from "react";
import { parseReleases, parseVirusTotalSnapshot } from "./reports";

type DataState<T> = { status: "loading" } | { status: "error" } | { status: "ready"; value: T };

function useReportData<T>(path: string, parse: (value: unknown) => T) {
  const [state, setState] = useState<DataState<T>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    const load = async () => {
      try {
        const response = await fetch(path, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) { throw new Error(`Reports request failed: HTTP ${response.status}`); }
        const data: unknown = await response.json();
        const value = parse(data);
        if (!controller.signal.aborted) { setState({ status: "ready", value }); }
      } catch (error) {
        if (controller.signal.aborted) { return; }
        console.error(`Unable to load VirusTotal reports from ${path}.`, error); // NOSONAR: diagnostic logging is intentional
        setState({ status: "error" });
      }
    };
    void load();
    return () => controller.abort();
  }, [attempt, path, parse]);

  return { state, retry: () => setAttempt(value => value + 1) };
}

export function useAntivirusReports() {
  const { state, retry } = useReportData("./releases.json", parseReleases);
  return { state: state.status === "ready" ? { status: "ready" as const, releases: state.value } : state, retry };
}

export function useVirusTotalResults() {
  return useReportData("./virustotal.json", parseVirusTotalSnapshot);
}
