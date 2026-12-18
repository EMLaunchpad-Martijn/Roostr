"use client";

import { useRef, useState } from "react";
import { downloadBlob, fetchLogo } from "@/lib/export";
import { readSchoolFiles, SchoolFilesError } from "@/lib/school-files";
import type { SchoolData } from "@/lib/school-schema";
import { templateData, templateFiles, templateSheets, type TemplateKind } from "@/lib/template";
import { applyWorkbook, createdLabel, kindLabels, sheetLogo, planWorkbook, rowLabel, type WorkbookPlan, type WorkbookResult } from "@/lib/workbook";
import { readWorkbook, WorkbookError } from "@/lib/xlsx-read";
import { writeWorkbook, xlsxMime } from "@/lib/xlsx-write";

type Props = {
  /** "programma": de exportbestanden van Untis of aSc Timetables in plaats van een Excel-werkmap. */
  source?: "excel" | "programma";
  data: SchoolData;
  onImport: (next: SchoolData) => void;
  onClose: () => void;
};

const rowsText = (n: number) => (n === 1 ? "1 rij" : `${n} rijen`);

type Chosen = {
  name: string;
  plan: WorkbookPlan;
  /** Alleen bij een ander programma: wat anders is of niet overgenomen wordt, en bestanden die niet meetellen. */
  notes: string[];
  ignored: string[];
};

/**
 * Een hele school in één keer inlezen: uit een Excel-werkmap met een tabblad per soort gegevens,
 * of uit de exportbestanden van een ander roosterprogramma.
 */
export function WorkbookDialog({ source = "excel", data, onImport, onClose }: Props) {
  const other = source === "programma";
  const [file, setFile] = useState<Chosen | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [result, setResult] = useState<WorkbookResult | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function openFiles(chosen: File[]) {
    setError(null);
    setReading(true);
    try {
      if (other) {
        const files = await Promise.all(chosen.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
        const school = readSchoolFiles(files, data.grid.periods.length);
        setFile({ name: school.program, plan: planWorkbook(school.sheets), notes: school.notes, ignored: school.ignored });
      } else {
        setFile({ name: chosen[0].name, plan: planWorkbook(await readWorkbook(chosen[0])), notes: [], ignored: [] });
      }
    } catch (e) {
      setFile(null);
      setError(e instanceof WorkbookError || e instanceof SchoolFilesError ? e.message : "Roostr kon dit bestand niet openen.");
    } finally {
      setReading(false);
    }
  }

  function run() {
    if (!file) return;
    const res = applyWorkbook(data, file.plan);
    onImport(res.data);
    setResult(res);
  }

  async function downloadTemplate(kind: TemplateKind) {
    const logo = await fetchLogo();
    const sheets = templateSheets(templateData(kind, data, new Date()), logo && sheetLogo(logo));
    downloadBlob(templateFiles[kind], new Blob([writeWorkbook(sheets)], { type: xlsxMime }));
  }

  const plan = file?.plan;
  const problems = result?.parts.flatMap((p) => [
    ...p.result.skipped.filter((s) => !s.known).map((s) => ({ sheet: p.sheet, row: rowLabel(p, s.row), text: `overgeslagen: ${s.reason}` })),
    ...p.result.warnings.map((w) => ({ sheet: p.sheet, row: rowLabel(p, w.row), text: w.reason })),
  ]);

  return (
    <dialog
      open
      className="fixed inset-0 z-20 m-0 flex h-full max-h-none w-full max-w-none items-center justify-center bg-ink-deep/40 p-4"
      aria-labelledby="workbook-title"
    >
      <div className="flex max-h-full w-full max-w-2xl flex-col gap-4 overflow-y-auto rounded-xl bg-paper p-6 text-ink">
        <h2 id="workbook-title" className="text-xl font-semibold">
          {other ? "Overstappen van Untis of aSc Timetables" : "Hele school inlezen uit Excel"}
        </h2>

        {result ? (
          <>
            <ul className="rounded-md bg-good-bg px-4 py-3 text-sm text-good" data-workbook-result>
              {result.parts.map((p, i) => (
                <li key={i}>
                  {kindLabels[p.kind]}: {p.result.added} toegevoegd
                  {createdLabel(p.result.created)}
                  {p.result.skipped.some((s) => s.known) && `, ${p.result.skipped.filter((s) => s.known).length} stonden er al`}
                </li>
              ))}
            </ul>
            <p className="text-sm text-ink-soft">Kijk de gegevens na en vergeet niet te bewaren.</p>
            {problems && problems.length > 0 && (
              <div className="text-sm">
                <p className="font-medium">
                  {problems.length === 1 ? "1 rij vraagt aandacht" : `${problems.length} rijen vragen aandacht`}
                </p>
                <ul className="mt-1 max-h-48 overflow-y-auto text-ink-soft">
                  {problems.map((p, i) => (
                    <li key={i}>
                      {p.sheet}, {p.row}: {p.text}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <button type="button" onClick={onClose} className="self-end rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper">
              Sluiten
            </button>
          </>
        ) : (
          <>
            {other ? (
              <div className="flex flex-col gap-2 text-sm leading-relaxed text-ink-soft">
                <p>
                  Roostr neemt de klassen, leerkrachten, lokalen en lessen over uit de bestanden die je oude programma
                  exporteert. Wat al in Roostr staat, blijft staan.
                </p>
                <p>
                  <strong className="font-semibold text-ink">Untis:</strong> exporteer de DIF-bestanden (in Untis onder
                  Bestand, Import/Export) en kies ze hier allemaal samen: GPU002.TXT (lessen), GPU003.TXT (klassen),
                  GPU004.TXT (leerkrachten), GPU005.TXT (lokalen), GPU006.TXT (vakken) en GPU016.TXT (tijdwensen).
                </p>
                <p>
                  <strong className="font-semibold text-ink">aSc Timetables:</strong> exporteer naar “aSc Timetables
                  XML” en kies dat ene bestand.
                </p>
              </div>
            ) : (
              <p className="text-sm leading-relaxed text-ink-soft">
                Kies één Excel-bestand (.xlsx, of het oudere .xls) met een tabblad per soort gegevens: lesopdrachten, leerkrachten, klassen,
                lokalen en beschikbaarheid. Niet elk tabblad hoeft erin te staan. Roostr herkent de tabbladen aan hun
                kopregel. Wat al in Roostr staat, blijft staan.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <input
                ref={fileInput}
                type="file"
                accept={other ? ".txt,.xml,text/plain,text/xml,application/xml" : ".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"}
                multiple={other}
                className="sr-only"
                aria-label={other ? "Exportbestanden" : "Excel-werkmap"}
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
                {reading ? "Bestand lezen…" : other ? (file ? "Andere bestanden kiezen" : "Bestanden kiezen") : file ? "Ander bestand kiezen" : "Excel-bestand kiezen"}
              </button>
            </div>
            {!other && (
              <div className="flex flex-col gap-1.5 text-sm" data-templates>
                <p className="text-ink-soft">
                  Nog geen bestand? Begin met een sjabloon. Het tabblad Uitleg en elke kolom zeggen wat je invult, en
                  waar het kan kies je uit een lijst.
                </p>
                <div className="flex flex-wrap gap-x-5 gap-y-1">
                  <button type="button" onClick={() => void downloadTemplate("leeg")} className="font-medium underline underline-offset-2">
                    Leeg sjabloon downloaden
                  </button>
                  <button type="button" onClick={() => void downloadTemplate("secundair")} className="font-medium underline underline-offset-2">
                    Voorbeeld secundair
                  </button>
                  <button type="button" onClick={() => void downloadTemplate("buso")} className="font-medium underline underline-offset-2">
                    Voorbeeld buitengewoon secundair
                  </button>
                </div>
              </div>
            )}

            {error && (
              <p role="alert" className="rounded-md bg-alarm-bg px-3 py-2 text-sm text-alarm">
                {error}
              </p>
            )}

            {file && plan && (
              <div className="shrink-0 overflow-x-auto rounded-lg border border-rule" data-workbook-plan>
                <table className="w-full text-sm">
                  <caption className="bg-mist px-3 py-2 text-left font-medium">{file.name}</caption>
                  <thead>
                    <tr className="text-left text-xs text-ink-soft">
                      <th className="px-3 py-2 font-medium">{other ? "Uit het bestand" : "Tabblad"}</th>
                      <th className="px-3 py-2 font-medium">Roostr leest dit in als</th>
                      <th className="px-3 py-2 text-right font-medium">Rijen</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plan.parts.map((p, i) => (
                      <tr key={i} className="border-t border-rule">
                        <td className="px-3 py-2">{p.sheet.name}</td>
                        <td className="px-3 py-2 font-medium">{kindLabels[p.kind]}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{p.rowCount}</td>
                      </tr>
                    ))}
                    {plan.unknown.map((sheet, i) => (
                      <tr key={`u${i}`} className="border-t border-rule text-ink-soft">
                        <td className="px-3 py-2">{sheet.name}</td>
                        <td className="px-3 py-2">Niet herkend, wordt overgeslagen</td>
                        <td className="px-3 py-2 text-right tabular-nums">{sheet.rows.length}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {file && other && (
              <div className="flex flex-col gap-2 text-sm leading-relaxed" data-import-notes>
                {file.notes.length > 0 && (
                  <>
                    <p className="font-medium">Goed om te weten</p>
                    <ul className="flex list-disc flex-col gap-1 pl-5 text-ink-soft">
                      {file.notes.map((note, i) => (
                        <li key={i}>{note}</li>
                      ))}
                    </ul>
                  </>
                )}
                {file.ignored.length > 0 && <p className="text-ink-soft">Niet gebruikt: {file.ignored.join(", ")}.</p>}
                <p className="rounded-md bg-mist px-3 py-2 text-ink-soft">
                  Het inlezen uit {file.name} is nog niet met het bestand van een echte school getest. Kijk de gegevens
                  na het inlezen goed na.
                </p>
              </div>
            )}
            {plan && !other && plan.unknown.length > 0 && (
              <p className="text-sm leading-relaxed text-ink-soft">
                Een tabblad wordt herkend als de eerste rij de kolomnamen bevat, zoals Vak, Leerkracht, Klas en Uren.
                Een tabblad dat niet herkend wordt, kun je per soort inlezen met “Importeren uit Excel of CSV”. Daar
                kies je zelf welke kolom wat is.
              </p>
            )}
            {plan && !other && plan.parts.length === 0 && (
              <p role="alert" className="rounded-md bg-alarm-bg px-3 py-2 text-sm text-alarm">
                Roostr herkent geen enkel tabblad in dit bestand. Download een sjabloon om te zien welke kolomnamen
                werken.
              </p>
            )}

            <div className="flex items-center justify-end gap-4">
              <button type="button" onClick={onClose} className="text-sm font-medium underline underline-offset-2">
                Annuleren
              </button>
              <button
                type="button"
                disabled={!plan || plan.parts.length === 0}
                onClick={run}
                className="rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper disabled:opacity-50"
              >
                {plan && plan.parts.length > 0
                  ? `${rowsText(plan.parts.reduce((n, p) => n + p.rowCount, 0))} inlezen`
                  : "Inlezen"}
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
