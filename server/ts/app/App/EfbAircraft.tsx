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
import { useEffect, useMemo, useState, type PropsWithChildren, type ReactNode } from "react";
import { Button, Scroll, Select, SelectOption } from "@alx-home/Utils";
import loadingIcon from "@alx-home/images/loading.svg";
import { useEvent } from "react-use-event-hook";
import { AircraftResults, OperationStatus } from "./EfbAircraft/AircraftResults";
import { PatchPlan } from "./EfbAircraft/PatchPlan";
import { useAircraftManager } from "./EfbAircraft/useAircraftManager";
import type { Confirmation, Mode, Report } from "./EfbAircraft/types";
import { pendingAircraftChanges, selectedCareerRisks } from "./EfbAircraft/types";
import { useTranslation } from "@vfrnav/i18n";

type Translate = ReturnType<typeof useTranslation>["t"];
type CareerRisk = ReturnType<typeof selectedCareerRisks>[number];

const Elem = ({ children }: PropsWithChildren) =>
   <div className='flex flex-row bg-slate-800 p-3 text-left h-14'>{children}</div>;

const IntroBlock = ({ line1, line2 }: { readonly line1: string; readonly line2: string }) => (
   <blockquote className="p-4 border-s-4 border-gray-500 bg-gray-800">
      <p className="text-sm italic font-medium leading-relaxed text-white">
         {line1}<br />
         {line2}
      </p>
   </blockquote>
);

const ModeDescription = ({ mode, t }: { readonly mode: Mode; readonly t: Translate }) => (
   <blockquote className="p-4 border-s-4 border-gray-500 bg-gray-800">
      <p className="text-sm italic font-medium leading-relaxed text-white">{mode === "standard"
         ? t('efbAircraft.modeStandardDesc')
         : t('efbAircraft.modeDeepDesc')}</p>
   </blockquote>
);

const LoadingNotice = ({ visible, t }: { readonly visible: boolean; readonly t: Translate }) => {
   if (!visible) {
      return null;
   }

   return <output className="flex items-center gap-3 p-4 border-s-4 border-sky-500 bg-gray-800 text-sm text-sky-200">
      <img src={loadingIcon} alt="" className="w-12 h-6 shrink-0" />
      <span>{t('efbAircraft.loadingInstalled')}</span>
   </output>;
};

const CareerNotice = ({ dismissed, onDismiss, t }: { readonly dismissed: boolean; readonly onDismiss: () => void; readonly t: Translate }) => {
   if (dismissed) {
      return null;
   }

   return <div className="flex items-center gap-3 p-4 border-s-4 border-yellow-500 bg-gray-800 text-sm text-yellow-300 shadow-lg shadow-black/40">
      <output>
         {t('efbAircraft.careerNoticeLine1')}<br />
         {t('efbAircraft.careerNoticeLine2')}
      </output>
      <div className="flex flex-1 ml-auto mr-4 max-w-32">
         <Button active={true} onClick={onDismiss}>{t('efbAircraft.gotIt')}</Button>
      </div>
   </div>;
};

const CareerRiskAlert = ({ risk, t }: { readonly risk: readonly CareerRisk[]; readonly t: Translate }) => {
   if (risk.length === 0) {
      return null;
   }

   return <p role="alert" className="p-4 border-s-4 border-yellow-500 bg-gray-800 text-sm text-yellow-300 shadow-lg shadow-black/40">
      {t(risk.length === 1 ? 'efbAircraft.careerRiskWarningOne' : 'efbAircraft.careerRiskWarningMany', {
         aircraft: risk.map(item => item.name).join(t('efbAircraft.listSeparator'))
      })}
   </p>;
};

const ConfirmationPanel = ({ confirmation, blocked, busy, report, installed, selected, onConfirm, onCancel, t }: {
   readonly confirmation?: Confirmation;
   readonly blocked: boolean;
   readonly busy: boolean;
   readonly report?: Report;
   readonly installed?: Report;
   readonly selected: Set<string>;
   readonly onConfirm: () => void;
   readonly onCancel: () => void;
   readonly t: Translate;
}) => {
   if (!confirmation) {
      return null;
   }

   return <div role="alert" className="flex flex-col gap-3 p-4 border-s-4 border-yellow-500 bg-gray-800 text-sm shadow-lg shadow-black/40">
      <PatchPlan action={confirmation} report={report} installed={installed} selected={selected} />
      <div className="flex gap-2">
         <Button active={!blocked} disabled={blocked} onClick={onConfirm}>{t('efbAircraft.confirm')}</Button>
         <Button active={!busy} disabled={busy} onClick={onCancel}>{t('efbAircraft.cancel')}</Button>
      </div>
   </div>;
};

const ReportSummary = ({ report, selectedCount, installedCount, outdatedCount, t }: {
   readonly report?: Report;
   readonly selectedCount: number;
   readonly installedCount: number;
   readonly outdatedCount: number;
   readonly t: Translate;
}) => {
   if (!report) {
      return null;
   }

   return <div className="flex flex-col gap-2 bg-slate-800 p-3 text-left text-sm border border-slate-700 shadow-md">
      <p className="break-all">{report.community}</p>
      <p>
         {
            t('efbAircraft.reportSummary', {
               total: report.aircraft.length,
               selected: selectedCount,
               patched: installedCount,
               outdated: outdatedCount
            })
         }
      </p>
      {
         report.restartRequired
         && <p>
            {t('efbAircraft.lastOperationSummary', {
               generated: report.generated,
               removed: report.removed
            })}
         </p>
      }
   </div>;
};

const ReportsList = ({ reports, t }: { readonly reports: readonly ReactNode[]; readonly t: Translate }) => {
   if (reports.length === 0) {
      return null;
   }

   return <div className="flex flex-col bg-slate-800">
      <div className="flex flex-col pl-4 p-2 w-full shadow-black/20 shadow-lg border-b border-slate-700">
         {t('efbAircraft.reportsTitle')}
      </div>
      <Scroll className="max-h-32 gap-2">
         <ul aria-label={t('efbAircraft.reportsAriaLabel')} className="flex flex-col w-full gap-2 pl-8 p-4 h-fit text-sm">
            {reports}
         </ul>
      </Scroll>
   </div>;
};

/** @brief Coordinate aircraft scanning, patch confirmation, and operation feedback.
 *
 * @returns The aircraft management view. */
const isConfirmationBlocked = (
   busy: boolean,
   deepBlocked: boolean,
   hasScanned: boolean,
   confirmation: Confirmation | undefined,
   hasPendingChanges: boolean
) => {
   const removeConfirmationBlocked = deepBlocked && hasScanned && confirmation !== "remove";
   const applyConfirmationBlocked = confirmation === "apply" && !hasPendingChanges;
   return busy || removeConfirmationBlocked || applyConfirmationBlocked;
};

const useAircraftNoticeState = (report: Report | undefined) => {
   // A new report may require a fresh acknowledgement after later package changes.
   const [dismissedRestartReport, setDismissedRestartReport] = useState<Report>();
   // Acknowledged notices persist in the registry; start hidden until the stored state loads.
   const [careerNoticeDismissed, setCareerNoticeDismissed] = useState(true);
   const [restartNoticeDismissed, setRestartNoticeDismissed] = useState(true);

   const restartRequired = (report?.restartRequired ?? false) && report !== dismissedRestartReport
      && !restartNoticeDismissed;

   useEffect(() => {
      void (async () => {
         setCareerNoticeDismissed(await globalThis.window.careerNoticeDismissed());
         setRestartNoticeDismissed(await globalThis.window.restartNoticeDismissed());
      })();
   }, []);

   const dismissRestart = useEvent(() => {
      setDismissedRestartReport(report);
      setRestartNoticeDismissed(true);
      void globalThis.window.restartNoticeDismissed(true);
   });
   const dismissCareerNotice = useEvent(() => {
      setCareerNoticeDismissed(true);
      void globalThis.window.careerNoticeDismissed(true);
   });

   return { careerNoticeDismissed, restartRequired, dismissRestart, dismissCareerNotice };
};

const useAircraftReportSummary = (report: Report | undefined) => {
   const reports = useMemo(() =>
      report?.entries
         .filter(value => value.state !== "ok")
         .map(entry =>
            <li key={entry.source} className="whitespace-pre-wrap break-words">
               <strong>{entry.source}</strong>: {entry.state} — {entry.message}
            </li>) ?? [], [report]);

   const installedCount = useMemo(() => report?.aircraft.filter(item => item.status === "patched" || item.status === "outdated").length ?? 0, [report]);
   const outdatedCount = useMemo(() => report?.aircraft.filter(item => item.status === "outdated").length ?? 0, [report]);

   return { reports, installedCount, outdatedCount };
};

const useAircraftViewState = () => {
   const { t } = useTranslation();
   const { mode, operation, busy, loadingInstalled, error, installed, report, selected, setSelected, confirmation, setConfirmation, hasScanned,
      vfs, deepBlocked, run, changeMode } = useAircraftManager();
   const blocked = busy || deepBlocked;
   const pending = pendingAircraftChanges(report?.aircraft ?? [], selected);
   const careerRisk = selectedCareerRisks(report?.aircraft ?? [], selected);
   const hasPendingChanges = pending.toPatch.length > 0 || pending.toRemove.length > 0;
   const confirmationBlocked = isConfirmationBlocked(busy, deepBlocked, hasScanned, confirmation, hasPendingChanges);
   const { careerNoticeDismissed, restartRequired, dismissRestart, dismissCareerNotice } = useAircraftNoticeState(report);
   const { reports, installedCount, outdatedCount } = useAircraftReportSummary(report);

   const applyBlocked = busy || (hasScanned && deepBlocked) || !hasPendingChanges;

   const confirm = useEvent(() => {
      if (confirmation && !confirmationBlocked) {
         void run(confirmation);
      }
   });

   return {
      t, mode, operation, busy, loadingInstalled, error, installed, report, selected, setSelected,
      confirmation, setConfirmation, vfs, deepBlocked, run, changeMode,
      blocked, careerRisk, confirmationBlocked, applyBlocked, restartRequired,
      careerNoticeDismissed, dismissRestart, dismissCareerNotice, confirm, reports,
      installedCount, outdatedCount
   };
};

export const EfbAircraft = () => {
   const {
      t, mode, operation, busy, loadingInstalled, error, installed, report, selected, setSelected,
      confirmation, setConfirmation, vfs, deepBlocked, run, changeMode,
      blocked, careerRisk, confirmationBlocked, applyBlocked, restartRequired,
      careerNoticeDismissed, dismissRestart, dismissCareerNotice, confirm, reports,
      installedCount, outdatedCount
   } = useAircraftViewState();
   const scan = useEvent(() => { void run("scan"); });
   const requestApply = useEvent(() => setConfirmation("apply"));
   const cancel = useEvent(() => setConfirmation(undefined));

   return <Scroll className='flex-col grow'>
      <div className='flex flex-col grow w-full min-w-0 box-border justify-center p-5 gap-3 py-6'>
         <section className="flex flex-col gap-3" aria-label={t('efbAircraft.title')} aria-busy={busy}>
            <h2 className="mt-1 text-lg">{t('efbAircraft.title')}</h2>
            <IntroBlock line1={t('efbAircraft.introLine1')} line2={t('efbAircraft.introLine2')} />
            <div className="flex items-center gap-3 mt-2">
               <h2 className="text-lg">{t('efbAircraft.scanSettings')}</h2>
            </div>
            <Elem>
               <div className="m-auto mr-5 grow min-w-0">{t('efbAircraft.aircraftSource')}</div>
               <div className="shrink">
                  <Select<Mode> value={mode} active={!busy} disabled={busy} onChange={changeMode} className="min-w-40">
                     <SelectOption<Mode> id="standard">{t('efbAircraft.modeStandard')}</SelectOption>
                     <SelectOption<Mode> id="deep">{t('efbAircraft.modeDeep')}</SelectOption>
                  </Select>
               </div>
            </Elem>
            <ModeDescription mode={mode} t={t} />
            <IntroBlock line1={t('efbAircraft.scanNoteLine1')} line2={t('efbAircraft.scanNoteLine2')} />
            <LoadingNotice visible={loadingInstalled} t={t} />
            <div className="sticky top-0 z-30 flex shrink-0 flex-col gap-3">
               <CareerNotice dismissed={careerNoticeDismissed} onDismiss={dismissCareerNotice} t={t} />
               <CareerRiskAlert risk={careerRisk} t={t} />
               <OperationStatus mode={mode} operation={operation} error={error} vfs={deepBlocked ? vfs : undefined} restartRequired={restartRequired} onDismissRestart={dismissRestart} />
               <ConfirmationPanel confirmation={confirmation} blocked={confirmationBlocked} busy={busy} report={report} installed={installed} selected={selected} onConfirm={confirm} onCancel={cancel} t={t} />
            </div>
            <AircraftResults report={report} selected={selected} setSelected={setSelected} busy={busy} />
            <div className="flex flex-col gap-3 bg-gray-800 p-2">
               <div className="flex flex-row gap-3">
                  <div className="flex flex-1">
                     <Button active={!blocked} disabled={blocked} onClick={scan}>{t('efbAircraft.scanButton')}</Button>
                  </div>
                  <div className="flex flex-1">
                     <Button active={!applyBlocked} disabled={applyBlocked} onClick={requestApply}>{t('efbAircraft.applyButton')}</Button>
                  </div>
               </div>
               <ReportSummary report={report} selectedCount={selected.size} installedCount={installedCount} outdatedCount={outdatedCount} t={t} />
            </div>
            <ReportsList reports={reports} t={t} />
         </section>
      </div>
   </Scroll>;
};
