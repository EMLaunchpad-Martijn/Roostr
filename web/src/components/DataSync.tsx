"use client";

// Samen aan de gegevens werken: wie er nog bezig is, of een collega intussen bewaarde, en een
// venster om botsingen op te lossen als jullie allebei hetzelfde wijzigden.
import { useEffect, useState } from "react";
import { conflictTitle, conflictValue, type MergeConflict } from "@/lib/merge";
import type { SchoolData } from "@/lib/school-schema";

export type RemoteStatus = { version: number; at: string; by: string | null; byMe: boolean; editors: string[] };

// Zo vaak vraagt de werkruimte of er een nieuwe versie is.
const POLL_MS = 20_000;

/**
 * Vraagt elke 20 seconden (en als het tabblad terug zichtbaar wordt) welke versie er bewaard is en
 * wie er nog bezig is, en meldt of jij zelf niet-bewaarde wijzigingen hebt.
 */
export function useDataStatus(organizationId: string | null, dirty: boolean): RemoteStatus | null {
  const [status, setStatus] = useState<RemoteStatus | null>(null);
  useEffect(() => {
    if (!organizationId) return;
    let stopped = false;
    const ask = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        const res = await fetch(`/api/gegevens?school=${encodeURIComponent(organizationId)}&bewerkt=${dirty ? 1 : 0}`, { cache: "no-store" });
        if (!res.ok || stopped) return;
        setStatus((await res.json()) as RemoteStatus);
      } catch {
        // Geen verbinding: volgende keer opnieuw.
      }
    };
    void ask();
    const timer = window.setInterval(ask, POLL_MS);
    const onVisible = () => void ask();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [organizationId, dirty]);
  return status;
}

export const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString("nl-BE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Brussels" });

export const nameList = (names: string[]) =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} en ${names[names.length - 1]}`;

/** Wie er nog met de gegevens bezig is, en of er een nieuwere versie bewaard is. */
export function SyncBanner({
  status,
  dataVersion,
  dirty,
  busy,
  notice,
  onMerge,
  onDismiss,
}: {
  status: RemoteStatus | null;
  dataVersion: number;
  dirty: boolean;
  busy: boolean;
  notice: string | null;
  onMerge: () => void;
  onDismiss: () => void;
}) {
  const editors = status?.editors ?? [];
  const newer = status && status.version > dataVersion && !status.byMe;
  if (editors.length === 0 && !(newer && dirty) && !notice) return null;
  return (
    <div className="flex flex-col gap-2 px-6 pt-3 text-sm" aria-live="polite">
      {editors.length > 0 && (
        <p data-presence className="rounded-lg bg-mist px-4 py-2 text-ink">
          Ook bezig met de gegevens: <strong className="font-semibold">{nameList(editors)}</strong>. Bewaar gerust: Roostr voegt jullie wijzigingen
          samen.
        </p>
      )}
      {newer && dirty && (
        <div data-remote-change className="flex flex-wrap items-center gap-3 rounded-lg bg-warn-bg px-4 py-2 text-ink">
          <span>
            {status.by ?? "Een collega"} bewaarde de gegevens om {timeOf(status.at)}. Bij het bewaren voegt Roostr dat samen met jouw wijzigingen.
          </span>
          <button type="button" onClick={onMerge} disabled={busy} className="font-medium underline underline-offset-2">
            Nu samenvoegen
          </button>
        </div>
      )}
      {notice && (
        <div data-sync-notice className="flex flex-wrap items-center gap-3 rounded-lg bg-good-bg px-4 py-2 text-ink">
          <span>{notice}</span>
          <button type="button" onClick={onDismiss} className="text-ink-soft underline underline-offset-2 hover:text-ink">
            Sluiten
          </button>
        </div>
      )}
    </div>
  );
}

/** Kies per botsing welke versie blijft. Standaard die van jou. */
export function MergeDialog({
  conflicts,
  data,
  by,
  self,
  busy,
  save,
  onResolve,
  onCancel,
}: {
  conflicts: MergeConflict[];
  data: SchoolData;
  by: string | null;
  // Zelf bewaard in een ander tabblad.
  self: boolean;
  busy: boolean;
  // Bewaren na het samenvoegen (bij "Wijzigingen bewaren"), of alleen samenvoegen op het scherm.
  save: boolean;
  onResolve: (theirsFor: Set<string>) => void;
  onCancel: () => void;
}) {
  const [theirs, setTheirs] = useState<Set<string>>(new Set());
  const colleague = by ?? "je collega";
  const theirLabel = self ? "Versie uit je andere tabblad" : `Versie van ${colleague}`;
  const choose = (key: string, takeTheirs: boolean) =>
    setTheirs((prev) => {
      const next = new Set(prev);
      if (takeTheirs) next.add(key);
      else next.delete(key);
      return next;
    });
  return (
    <dialog
      open
      data-merge-dialog
      className="fixed inset-0 z-30 m-0 flex h-full max-h-none w-full max-w-none items-center justify-center bg-ink-deep/40 p-4"
      aria-labelledby="merge-title"
    >
      <div className="flex max-h-full w-full max-w-2xl flex-col gap-5 overflow-y-auto rounded-xl bg-paper p-6 text-sm text-ink">
        <div>
          <h3 id="merge-title" className="text-xl font-semibold">
            {self ? "Je wijzigde hetzelfde in een ander tabblad" : `Jij en ${colleague} wijzigden hetzelfde`}
          </h3>
          <p className="mt-1 text-ink-soft">
            De rest van jullie wijzigingen is samengevoegd. Kies hier welke versie blijft; {conflicts.length === 1 ? "deze botsing staat" : "deze botsingen staan"}{" "}
            standaard op jouw versie.
          </p>
        </div>
        <ul className="flex flex-col gap-3">
          {conflicts.map((c) => {
            const title = conflictTitle(c, data);
            return (
              <li key={c.key} data-conflict={c.key} className="rounded-lg p-3 shadow-[inset_0_0_0_1px_var(--color-rule)]">
                <fieldset>
                  <legend className="font-medium">{title}</legend>
                  <div className="mt-2 flex flex-col gap-1 sm:flex-row sm:gap-6">
                    <label className="flex items-center gap-2">
                      <input type="radio" name={c.key} checked={!theirs.has(c.key)} onChange={() => choose(c.key, false)} className="h-4 w-4 accent-ink" />
                      Jouw versie: {conflictValue(c, "mine", data)}
                    </label>
                    <label className="flex items-center gap-2">
                      <input type="radio" name={c.key} checked={theirs.has(c.key)} onChange={() => choose(c.key, true)} className="h-4 w-4 accent-ink" />
                      {theirLabel}: {conflictValue(c, "theirs", data)}
                    </label>
                  </div>
                </fieldset>
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <button type="button" onClick={onCancel} disabled={busy} className="font-medium underline underline-offset-2">
            Later beslissen
          </button>
          <button
            type="button"
            onClick={() => onResolve(theirs)}
            disabled={busy}
            className="rounded-lg bg-good px-5 py-2 font-medium text-paper disabled:opacity-80"
          >
            {busy ? "Bezig…" : save ? "Samenvoegen en bewaren" : "Samenvoegen"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
