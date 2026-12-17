"use client";

import { useRef, useState } from "react";
import { placeCards, type RosterImport } from "@/lib/roster-import";
import { findConflicts } from "@/lib/schedule-check";
import { readSchoolFiles, SchoolFilesError } from "@/lib/school-files";
import type { SchoolData } from "@/lib/school-schema";
import type { Placement } from "@/lib/types";

type Props = {
  school: SchoolData;
  /** Staat er al een rooster op het scherm? Dan vervangt het overgenomen rooster dat. */
  replaces: boolean;
  onAdopt: (placements: Placement[]) => void;
  onClose: () => void;
};

const hours = (n: number) => (n === 1 ? "1 lesuur" : `${n} lesuren`);

/** Het rooster overnemen dat de school in Untis of aSc Timetables maakte, als nieuw en nog niet bewaard rooster. */
export function RosterImportDialog({ school, replaces, onAdopt, onClose }: Props) {
  const [found, setFound] = useState<{ program: string; roster: RosterImport; conflicts: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  async function openFiles(chosen: File[]) {
    setError(null);
    setFound(null);
    setReading(true);
    try {
      const files = await Promise.all(chosen.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
      const source = readSchoolFiles(files, school.grid.periods.length);
      if (source.cards.length === 0) {
        setError(
          source.program === "Untis"
            ? "Het rooster zit niet bij deze bestanden. Kies ook GPU001.TXT: daarin staat het rooster dat Untis maakte."
            : "In dit bestand staat geen rooster. Exporteer in aSc Timetables nadat het rooster gemaakt is.",
        );
        return;
      }
      const roster = placeCards(school, source.cards);
      setFound({ program: source.program, roster, conflicts: findConflicts(school, roster.placements).length });
    } catch (e) {
      setError(e instanceof SchoolFilesError ? e.message : "Roostr kon dit bestand niet openen.");
    } finally {
      setReading(false);
    }
  }

  const roster = found?.roster;
  const remarks = roster
    ? [
        roster.unmatched.length > 0 && {
          text: `Bij ${roster.unmatched.length === 1 ? "deze les" : "deze lessen"} uit het bestand vond Roostr geen lesopdracht met hetzelfde vak, dezelfde leerkracht en dezelfde klas:`,
          list: roster.unmatched,
        },
        roster.misfits.length > 0 && {
          text: "Deze lessen staan in een lokaal dat volgens de gegevens niet past. Pas bij de lesopdracht de soort lokaal of het vaste lokaal aan, of verplaats de les:",
          list: roster.misfits,
        },
        roster.roomsChosen > 0 && { text: `Bij ${hours(roster.roomsChosen)} stond geen lokaal dat Roostr kent. Roostr koos zelf een passend lokaal.`, list: [] },
        roster.noRoom > 0 && { text: `${hours(roster.noRoom)} ${roster.noRoom === 1 ? "staat" : "staan"} niet in het rooster, omdat de school er geen passend lokaal voor heeft.`, list: [] },
        roster.outside > 0 && { text: `${hours(roster.outside)} ${roster.outside === 1 ? "valt" : "vallen"} buiten de dagindeling van Roostr en ${roster.outside === 1 ? "is" : "zijn"} weggelaten.`, list: [] },
        roster.missing > 0 && { text: `${hours(roster.missing)} uit de lesopdrachten ${roster.missing === 1 ? "staat" : "staan"} niet in het bestand. Je plaatst ze zelf, of je laat Roostr opnieuw berekenen met “Zo weinig mogelijk wijzigen”.`, list: [] },
      ].filter((r): r is { text: string; list: string[] } => Boolean(r))
    : [];

  return (
    <dialog
      open
      className="fixed inset-0 z-20 m-0 flex h-full max-h-none w-full max-w-none items-center justify-center bg-ink-deep/40 p-4"
      aria-labelledby="roster-import-title"
    >
      <div className="flex max-h-full w-full max-w-2xl flex-col gap-4 overflow-y-auto rounded-xl bg-paper p-6 text-ink">
        <h2 id="roster-import-title" className="text-xl font-semibold">
          Rooster overnemen uit Untis of aSc Timetables
        </h2>
        <div className="flex flex-col gap-2 text-sm leading-relaxed text-ink-soft">
          <p>
            Heb je de gegevens van je school al ingelezen met “Overstappen van Untis of aSc”? Dan zet Roostr hier ook
            het rooster klaar dat je in je oude programma maakte. Je ziet meteen wat er volgens de regels van Roostr
            botst, en je kan verder verbeteren of laten herberekenen.
          </p>
          <p>
            Kies dezelfde bestanden als bij de gegevens. Bij Untis hoort GPU001.TXT er nu ook bij; bij aSc Timetables
            is het hetzelfde XML-bestand.
          </p>
        </div>
        <div>
          <input
            ref={fileInput}
            type="file"
            accept=".txt,.xml,text/plain,text/xml,application/xml"
            multiple
            className="sr-only"
            aria-label="Exportbestanden met het rooster"
            onChange={(e) => {
              const chosen = [...(e.target.files ?? [])];
              if (chosen.length > 0) void openFiles(chosen);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            disabled={reading}
            onClick={() => fileInput.current?.click()}
            className="rounded-lg border border-ink px-4 py-1.5 text-sm font-medium hover:bg-mist disabled:opacity-50"
          >
            {reading ? "Bestand lezen…" : found ? "Andere bestanden kiezen" : "Bestanden kiezen"}
          </button>
        </div>

        {error && (
          <p role="alert" className="rounded-md bg-alarm-bg px-3 py-2 text-sm text-alarm">
            {error}
          </p>
        )}

        {found && roster && (
          <div className="flex flex-col gap-3 text-sm leading-relaxed" data-roster-import={roster.placements.length}>
            <p className={`rounded-md px-4 py-3 ${roster.placements.length > 0 ? "bg-good-bg text-good" : "bg-alarm-bg text-alarm"}`}>
              {roster.placements.length > 0
                ? `${hours(roster.placements.length)} uit ${found.program} ${roster.placements.length === 1 ? "staat" : "staan"} klaar. ${
                    found.conflicts === 0
                      ? "Volgens de regels van Roostr botst er niets."
                      : `Volgens de regels van Roostr ${found.conflicts === 1 ? "is er 1 probleem" : `zijn er ${found.conflicts} problemen`}: je ziet ${found.conflicts === 1 ? "het" : "ze"} bij het rooster.`
                  }`
                : "Roostr vond bij geen enkel lesuur uit het bestand een lesopdracht. Lees eerst de gegevens in met “Overstappen van Untis of aSc” en bewaar ze."}
            </p>
            {remarks.map((remark, i) => (
              <div key={i} className="text-ink-soft">
                <p>{remark.text}</p>
                {remark.list.length > 0 && (
                  <ul className="mt-1 max-h-32 list-disc overflow-y-auto pl-5">
                    {remark.list.map((item, n) => (
                      <li key={n}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
            <p className="rounded-md bg-mist px-3 py-2 text-ink-soft">
              Het overnemen uit {found.program} is nog niet met het bestand van een echte school getest. Vergelijk het
              rooster met dat in je oude programma.
            </p>
          </div>
        )}

        <div className="flex items-center justify-end gap-4">
          <button type="button" onClick={onClose} className="text-sm font-medium underline underline-offset-2">
            Annuleren
          </button>
          <button
            type="button"
            disabled={!roster || roster.placements.length === 0}
            onClick={() => roster && onAdopt(roster.placements)}
            className="rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper disabled:opacity-50"
          >
            {replaces ? "Dit rooster tonen in plaats van het huidige" : "Dit rooster tonen"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
