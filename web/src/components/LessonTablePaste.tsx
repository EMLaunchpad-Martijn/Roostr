"use client";

import { useMemo, useState } from "react";
import { downloadBlob } from "@/lib/export";
import { applyLessonTable, lessonTableTemplate, parseLessonTable } from "@/lib/lesson-table-paste";
import { writeWorkbook, xlsxMime } from "@/lib/xlsx-write";
import type { SchoolData } from "@/lib/school-schema";
import { Modal } from "./Modal";
import type { Update } from "./DataEditor";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Een venster om een lessentabel uit Excel te plakken, met een voorbeeld van wat er verandert. */
export function LessonTablePaste({
  data,
  extra = [],
  update,
  onDone,
  onClose,
}: {
  data: SchoolData;
  /** Vakken die al een rij hebben in de lessentabel maar nog geen les. */
  extra?: string[];
  update: Update;
  onDone: (status: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  // Wie een naam of code uit de tabel is, als Roostr die niet zelf herkende (sleutel in kleine letters).
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const table = useMemo(() => parseLessonTable(text, data.classes.map((c) => c.name)), [text, data.classes]);
  const preview = useMemo(() => (table.cells.length > 0 ? applyLessonTable(data, table, chosen) : null), [data, table, chosen]);
  const teachers = useMemo(() => [...data.teachers].sort((a, b) => a.name.localeCompare(b.name, "nl")), [data.teachers]);

  const take = () => {
    if (!preview) return;
    update((d) => applyLessonTable(d, table, chosen).data);
    const parts = [`${plural(preview.cells, "lesopdracht", "lesopdrachten")} in de lessentabel gezet`];
    if (preview.classesAdded.length > 0) parts.push(`${plural(preview.classesAdded.length, "nieuwe klas", "nieuwe klassen")}`);
    if (preview.teachersAdded.length > 0) parts.push(`${plural(preview.teachersAdded.length, "nieuwe leerkracht", "nieuwe leerkrachten")}`);
    onDone(`${parts.join(", ")}. Kijk de tabel na en bewaar.`);
  };

  return (
    <Modal labelledBy="lessentabel-plakken-title" onClose={onClose} data-lesson-paste>
      <div className="flex max-h-full w-full max-w-2xl flex-col gap-4 overflow-y-auto rounded-xl bg-paper p-6 text-ink">
        <h3 id="lessentabel-plakken-title" className="text-xl font-semibold">
          Je tabel plakken uit Excel
        </h3>
        <p className="text-sm text-ink-soft">
          Selecteer in Excel de hele tabel, met de vakken in de eerste kolom en de klassen in de eerste rij (of omgekeerd),
          kopieer en plak ze hieronder. In elke cel staat het aantal lesuren, eventueel met de naam of code van wie het vak
          geeft, bv. <span className="font-medium text-ink">4 Peeters</span>. Lege cellen laat Roostr zoals ze zijn.
        </p>
        <p className="text-sm text-ink-soft" data-lesson-template>
          Nog geen tabel in Excel?{" "}
          <button
            type="button"
            onClick={() => downloadBlob("roostr-lessentabel-invullen.xlsx", new Blob([writeWorkbook(lessonTableTemplate(data, extra))], { type: xlsxMime }))}
            className="font-medium text-ink underline underline-offset-2"
          >
            Download een Excel-blad om in te vullen
          </button>
          {data.classes.length > 0 ? ", met je klassen en vakken er al in." : ", met een gangbare vakkenlijst er al in."}
        </p>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Tabel uit Excel
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            placeholder={"Vak\t1A\t1B\nNederlands\t5 Janssens\t5 Janssens\nWiskunde\t4 Peeters\t4"}
            className="rounded-lg border border-rule px-3 py-2 font-mono text-xs font-normal outline-none focus:border-ink"
          />
        </label>
        {text.trim() && (
          <div className="flex flex-col gap-2 rounded-lg bg-mist px-4 py-3 text-sm" role="status" data-lesson-paste-preview={preview?.cells ?? 0}>
            {preview ? (
              <>
                <p className="font-medium">
                  {plural(preview.cells, "lesopdracht", "lesopdrachten")} in {plural(table.subjects.length, "vak", "vakken")} voor {plural(table.classes.length, "klas", "klassen")} ({table.classes.join(", ")}).
                </p>
                {preview.classesAdded.length > 0 && <p>Nieuwe klassen: {preview.classesAdded.join(", ")}.</p>}
                {preview.teachersAdded.length > 0 && (
                  <p data-lesson-paste-new-teachers>
                    Nieuwe leerkrachten: {preview.teachersAdded.join(", ")}.{" "}
                    {teachers.length > 0
                      ? "Staat iemand al in Roostr onder een andere naam, kies die dan hieronder."
                      : "Heet iemand al anders in Roostr, pas de naam dan aan in de tabel uit Excel of later bij Leerkrachten."}
                  </p>
                )}
                {teachers.length > 0 && preview.unmatched.length > 0 && (
                  <div className="grid gap-2 sm:grid-cols-2" data-lesson-paste-choose={preview.unmatched.length}>
                    {preview.unmatched.map((name) => {
                      const key = name.toLocaleLowerCase("nl");
                      return (
                        <label key={key} className="flex flex-col gap-1">
                          <span>Wie is {name}?</span>
                          <select
                            value={chosen[key] ?? ""}
                            onChange={(e) => setChosen((c) => ({ ...c, [key]: e.target.value }))}
                            className="rounded-md border border-rule bg-paper px-2 py-1.5 outline-none focus:border-ink"
                          >
                            <option value="">Een nieuwe leerkracht: {name}</option>
                            {teachers.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name}
                                {t.code ? ` (${t.code})` : ""}
                              </option>
                            ))}
                          </select>
                        </label>
                      );
                    })}
                  </div>
                )}
                {preview.skipped.length > 0 && (
                  <p>Niet aangepast, want die lesopdracht is samengesteld (cluster, twee klassen of A- en B-week): {preview.skipped.join("; ")}.</p>
                )}
              </>
            ) : (
              <p>Roostr vond nog geen lesuren. Staan de vakken in de eerste kolom en de klassen in de eerste rij?</p>
            )}
            {table.problems.length > 0 && (
              <div data-lesson-paste-problems={table.problems.length}>
                <p className="font-medium">Deze cellen begreep Roostr niet:</p>
                <ul className="list-disc pl-5">
                  {table.problems.slice(0, 8).map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                  {table.problems.length > 8 && <li>en nog {table.problems.length - 8}</li>}
                </ul>
              </div>
            )}
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-medium underline underline-offset-2">
            Annuleren
          </button>
          <button
            type="button"
            onClick={take}
            disabled={!preview}
            className="rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper disabled:opacity-60"
          >
            In de tabel zetten
          </button>
        </div>
      </div>
    </Modal>
  );
}
