"use client";

import { useState } from "react";
import type { Pin, Placement, Score } from "@/lib/types";

export type SavedSchedule = {
  id: string;
  name: string;
  status: "concept" | "gepubliceerd";
  createdAt: string;
  createdBy: string | null;
  dataVersion: number;
  placements: Placement[];
  pins: Pin[];
  score: Score | null;
};

type Props = {
  schedules: SavedSchedule[];
  currentId: string | null;
  dataVersion: number;
  hasUnsaved: boolean;
  canGenerate: boolean;
  canPublish: boolean;
  pending: boolean;
  onOpen: (s: SavedSchedule) => void;
  // Vergelijkt het rooster op het scherm met deze bewaarde versie.
  onCompare: (s: SavedSchedule) => void;
  hasRoster: boolean;
  onSave: (name: string) => void;
  onPublish: (id: string) => void;
  onDelete: (id: string) => void;
};

const dateFormat = new Intl.DateTimeFormat("nl-BE", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  // Vaste tijdzone, zodat server en browser hetzelfde tonen.
  timeZone: "Europe/Brussels",
});

export function VersionsPanel(props: Props) {
  const { schedules, currentId, dataVersion, hasUnsaved, hasRoster, canGenerate, canPublish, pending } = props;
  const others = schedules.filter((s) => s.id !== currentId);
  const [name, setName] = useState("");
  const current = schedules.find((s) => s.id === currentId);
  const suggested = `Versie ${schedules.length + 1}`;

  return (
    <section className="rounded-xl bg-paper p-5 text-sm" aria-label="Versies">
      <h2 className="text-base font-semibold">Versies</h2>

      {hasUnsaved && canGenerate && (
        <form
          className="mt-3 flex flex-col gap-2 rounded-lg bg-mist p-3"
          onSubmit={(e) => {
            e.preventDefault();
            props.onSave(name || suggested);
            setName("");
          }}
        >
          <label className="flex flex-col gap-1 font-medium">
            Dit rooster is nog niet bewaard
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={suggested}
              maxLength={80}
              className="rounded-md border border-rule bg-paper px-2.5 py-1.5 font-normal outline-none focus:border-ink"
            />
          </label>
          <button
            type="submit"
            disabled={pending}
            className="rounded-md bg-ink px-3 py-1.5 font-medium text-paper hover:bg-ink-deep disabled:opacity-80"
          >
            {pending ? "Bezig…" : "Bewaren"}
          </button>
        </form>
      )}

      {schedules.length === 0 ? (
        <p className="mt-2 text-ink-soft">
          {canGenerate ? "Bewaarde roosters verschijnen hier." : "Er is nog geen gepubliceerd rooster."}
        </p>
      ) : (
        <ul className="mt-3 flex flex-col gap-1">
          {schedules.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => props.onOpen(s)}
                aria-current={s.id === currentId}
                className={`flex w-full flex-col rounded-md px-3 py-2 text-left ${
                  s.id === currentId ? "bg-mist" : "hover:bg-mist/60"
                }`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="font-medium">{s.name}</span>
                  {s.status === "gepubliceerd" && (
                    <span className="rounded-full bg-good-bg px-2 py-0.5 text-xs font-medium text-good">
                      Gepubliceerd
                    </span>
                  )}
                </span>
                <span className="text-xs text-ink-soft">
                  {dateFormat.format(new Date(s.createdAt))}
                  {s.createdBy ? `, ${s.createdBy}` : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {hasRoster && others.length > 0 && (canGenerate || canPublish) && (
        <label className="mt-3 flex flex-col gap-1 text-xs text-ink-soft">
          Vergelijk dit rooster met
          <select
            value=""
            onChange={(e) => {
              const other = others.find((s) => s.id === e.target.value);
              if (other) props.onCompare(other);
            }}
            className="rounded-md border border-rule bg-paper px-2.5 py-1.5 text-sm text-ink outline-none focus:border-ink"
          >
            <option value="">Kies een versie</option>
            {others.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {current && current.dataVersion !== dataVersion && (
        <p className="mt-3 rounded-md bg-alarm-bg px-3 py-2 text-xs leading-relaxed text-alarm">
          Deze versie is berekend met oudere gegevens. Bereken opnieuw om de laatste wijzigingen mee te nemen.
        </p>
      )}

      {current && (canPublish || canGenerate) && (
        <div className="mt-3 flex flex-wrap gap-3 border-t border-rule pt-3">
          {canPublish && current.status !== "gepubliceerd" && (
            <button
              type="button"
              disabled={pending}
              onClick={() => props.onPublish(current.id)}
              className="rounded-md bg-good px-3 py-1.5 font-medium text-paper disabled:opacity-80"
            >
              Publiceren
            </button>
          )}
          {canGenerate && (
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (confirm(`"${current.name}" verwijderen?`)) props.onDelete(current.id);
              }}
              className="font-medium text-alarm underline underline-offset-2"
            >
              Verwijderen
            </button>
          )}
        </div>
      )}
    </section>
  );
}
