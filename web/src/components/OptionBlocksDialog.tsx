"use client";

import { useMemo, useState } from "react";
import { parseTable } from "@/lib/import";
import { applyBlocks, buildBlocks, groupLabel, MAX_GROUP, parseChoices } from "@/lib/option-blocks";
import type { SchoolData } from "@/lib/school-schema";

type Props = {
  data: SchoolData;
  onApply: (next: SchoolData) => void;
  onClose: () => void;
};

const field = "rounded-md border border-rule bg-paper px-2.5 py-1.5 text-sm";
const example = "Leerling\tKlas\tKeuze 1\tKeuze 2\nA.J.\t3A\tLatijn\tEconomie\nB.K.\t3B\tSTEM\tMuziek";

/** Keuzevakken in blokken verdelen uit de keuzes van de leerlingen, en als lesopdrachten toevoegen. */
export function OptionBlocksDialog({ data, onApply, onClose }: Props) {
  const [text, setText] = useState("");
  const [maxGroup, setMaxGroup] = useState(25);
  const [hours, setHours] = useState<Record<number, number>>({});
  const [done, setDone] = useState<{ added: number; clusters: string[] } | null>(null);
  const className = (id: string) => data.classes.find((c) => c.id === id)?.name ?? "?";

  const parsed = useMemo(() => (text.trim() ? parseChoices(data, parseTable(text)) : null), [data, text]);
  const result = useMemo(() => (parsed && parsed.students.length > 0 ? buildBlocks(data, parsed.students, maxGroup) : null), [data, parsed, maxGroup]);

  const apply = () => {
    if (!result) return;
    const applied = applyBlocks(data, result, result.blocks.map((_, i) => hours[i] ?? 2));
    onApply(applied.data);
    setDone({ added: applied.added, clusters: applied.clusters });
  };

  return (
    <dialog open className="fixed inset-0 z-20 m-0 flex h-full max-h-none w-full max-w-none items-center justify-center bg-ink-deep/40 p-4" aria-labelledby="options-title">
      <div className="flex max-h-full w-full max-w-3xl flex-col gap-4 overflow-y-auto rounded-xl bg-paper p-6 text-ink" data-option-blocks>
        <h2 id="options-title" className="text-xl font-semibold">
          Keuzevakken indelen
        </h2>
        {done ? (
          <>
            <p className="rounded-md bg-good-bg px-4 py-3 text-sm text-good" data-option-done={done.added}>
              {done.added} lesopdrachten toegevoegd in {done.clusters.join(", ")}, nog zonder leerkracht. Kies de leerkrachten in de lijst en vergeet niet te bewaren.
            </p>
            <div className="flex justify-end">
              <button type="button" onClick={onClose} className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-paper">
                Sluiten
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-ink-soft">
              Plak uit Excel per leerling een code of initialen, de klas en de gekozen vakken (elk in een kolom, of samen in één cel met komma&apos;s). Roostr
              verdeelt de keuzevakken over zo weinig mogelijk blokken, zodat geen leerling twee keuzes in hetzelfde blok heeft. Elk blok staat altijd tegelijk
              in het rooster. De keuzes zelf worden niet bewaard.
            </p>
            <label className="flex flex-col gap-1 text-sm font-medium">
              Keuzes van de leerlingen
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={7}
                placeholder={example}
                className={`${field} font-mono text-xs`}
                spellCheck={false}
              />
            </label>
            <label className="flex items-center gap-2 text-sm">
              Hoogstens
              <input
                type="number"
                min={1}
                max={MAX_GROUP}
                value={maxGroup}
                onChange={(e) => setMaxGroup(Math.max(1, Math.min(MAX_GROUP, Number(e.target.value) || 1)))}
                className={`${field} w-20`}
                aria-label="Hoogstens leerlingen per groep"
              />
              leerlingen per groep (een groter vak wordt gesplitst)
            </label>

            {parsed && (parsed.unknownClasses.length > 0 || parsed.skipped > 0) && (
              <p className="text-sm text-ink-soft" data-option-skipped={parsed.skipped}>
                {parsed.skipped === 1 ? "1 rij" : `${parsed.skipped} rijen`} overgeslagen
                {parsed.unknownClasses.length > 0 ? `: deze klassen bestaan niet: ${parsed.unknownClasses.join(", ")}` : " (zonder klas of keuze)"}.
              </p>
            )}

            {result && (
              <div className="flex flex-col gap-3" data-option-result={result.blocks.length}>
                <p className="font-medium">
                  {result.students} leerlingen, {result.blocks.length === 1 ? "1 blok" : `${result.blocks.length} blokken`}
                </p>
                {result.blocks.map((block, i) => (
                  <section key={i} className="rounded-lg bg-mist p-3" data-option-block={i + 1}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-semibold">Blok {i + 1}</h3>
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={hours[i] ?? 2}
                          onChange={(e) => setHours({ ...hours, [i]: Math.max(1, Math.min(10, Number(e.target.value) || 1)) })}
                          className={`${field} w-16`}
                          aria-label={`Lesuren per week voor blok ${i + 1}`}
                        />
                        lesuren per week
                      </label>
                    </div>
                    <ul className="mt-2 flex flex-col gap-0.5 text-sm">
                      {block.map((g) => (
                        <li key={`${g.subject}-${g.part}`}>
                          <span className="font-medium">{groupLabel(g)}</span>: {g.students.length} leerlingen uit {g.classIds.map(className).join(" + ")}
                        </li>
                      ))}
                    </ul>
                    {result.idle[i] > 0 && (
                      <p className="mt-1 text-sm text-ink-soft">
                        {result.idle[i] === 1 ? "1 leerling heeft" : `${result.idle[i]} leerlingen hebben`} in dit blok geen keuzevak.
                      </p>
                    )}
                  </section>
                ))}
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-3">
              <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]">
                Annuleren
              </button>
              <button type="button" onClick={apply} disabled={!result} className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-paper disabled:opacity-60">
                Toevoegen aan de lesopdrachten
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
