"use client";

import { useMemo, useRef, useState } from "react";
import { applyImport, guessMapping, importFields, parseTable, type ImportKind, type ImportResult, type Mapping } from "@/lib/import";
import type { SchoolData } from "@/lib/school-schema";
import { kindLabels } from "@/lib/workbook";
import { fileKind, readWorkbook, WorkbookError, type WorkbookSheet } from "@/lib/xlsx-read";

type Props = {
  kind: ImportKind;
  data: SchoolData;
  onImport: (next: SchoolData) => void;
  onClose: () => void;
};

const examples: Record<ImportKind, string> = {
  lesopdrachten: "Vak\tLeerkracht\tKlas\tUren\tLokaal\nWiskunde\tPeeters\t1A\t4\t\nLO\tWillems\t1A + 1B\t2\tSporthal",
  leerkrachten: "Naam\nMevr. Peeters\nDhr. Janssens",
  klassen: "Klas\tLeerlingen\n1A\t24\n1B\t22",
  lokalen: "Lokaal\tSoort\tPlaatsen\nA101\tKlas\t28\nLabo 1\tLabo\t24",
  beschikbaarheid: "Leerkracht\tDag\tLesuur\tSoort\nMevr. Peeters\tWoensdag\thele dag\tNiet beschikbaar\nDhr. Janssens\tVrijdag\t7-8\tLiever niet",  vrijedagen: "Naam\tVan\tTot en met\nHerfstvakantie\t2/11/2026\t8/11/2026\nPedagogische studiedag\t14/10/2026\t",
};

const hints: Record<ImportKind, string> = {
  lesopdrachten: "Leerkrachten en klassen die nog niet bestaan, maakt Roostr zelf aan. Meerdere klassen of leerkrachten in één cel scheid je met een plusteken. Een blok van drie of vier lesuren schrijf je bij Blokuren als 1x3 of 2x4.",
  leerkrachten: "",
  klassen: "Heeft de school meer dan één campus? Zet dan een kolom Campus erbij.",
  lokalen: "Heeft de school meer dan één campus? Zet dan een kolom Campus erbij.",
  beschikbaarheid:
    "Eén rij per leerkracht en dag. Bij lesuur mag een nummer, een reeks zoals 1-4 of “hele dag”. Wat er al stond voor die lesuren wordt vervangen.",  vrijedagen: "Eén rij per vakantie of vrije dag. Voor één dag mag “tot en met” leeg blijven. Wat er al staat, komt er geen tweede keer bij.",
};

type Book = { fileName: string; sheets: WorkbookSheet[]; index: number };

/** Het tabblad waarvan de kopregel het best bij deze soort gegevens past. */
function bestSheet(sheets: WorkbookSheet[], kind: ImportKind): number {
  let best = 0;
  let bestScore = -1;
  sheets.forEach((sheet, i) => {
    const { mapping, hasHeader } = guessMapping(sheet.rows, kind);
    const score = hasHeader ? Object.values(mapping).filter((v) => v !== null).length : 0;
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
  });
  return best;
}

export function ImportDialog({ kind, data, onImport, onClose }: Props) {
  const fields = importFields[kind];
  const [text, setText] = useState("");
  const [override, setOverride] = useState<{ mapping?: Mapping; hasHeader?: boolean }>({});
  const [result, setResult] = useState<ImportResult | null>(null);
  const [book, setBook] = useState<Book | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const rows = useMemo(() => (book ? book.sheets[book.index].rows : parseTable(text)), [book, text]);
  const guess = useMemo(() => guessMapping(rows, kind), [rows, kind]);
  const mapping = override.mapping ?? guess.mapping;
  const hasHeader = override.hasHeader ?? guess.hasHeader;
  const width = Math.max(0, ...rows.map((r) => r.length));
  const bodyCount = Math.max(0, rows.length - (hasHeader ? 1 : 0));
  const missing = fields.filter((f) => f.required && mapping[f.key] === null);

  const columnName = (i: number) => (hasHeader && rows[0]?.[i] ? rows[0][i] : `Kolom ${i + 1}`);

  async function openFile(file: File) {
    setFileError(null);
    setOverride({});
    setReading(true);
    try {
      const buffer = await file.arrayBuffer();
      if (fileKind(new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength))) === "tekst") {
        setBook(null);
        setText(new TextDecoder().decode(buffer));
      } else {
        const sheets = await readWorkbook(buffer);
        setBook({ fileName: file.name, sheets, index: bestSheet(sheets, kind) });
      }
    } catch (error) {
      setBook(null);
      setFileError(error instanceof WorkbookError ? error.message : "Roostr kon dit bestand niet openen.");
    } finally {
      setReading(false);
    }
  }

  function run() {
    const res = applyImport(data, kind, rows, mapping, hasHeader);
    onImport(res.data);
    setResult(res);
  }

  return (
    <dialog
      open
      className="fixed inset-0 z-20 m-0 flex h-full max-h-none w-full max-w-none items-center justify-center bg-ink-deep/40 p-4"
      aria-labelledby="import-title"
    >
      <div className="flex max-h-full w-full max-w-3xl flex-col gap-4 overflow-y-auto rounded-xl bg-paper p-6 text-ink">
        <h2 id="import-title" className="text-xl font-semibold">
          {kindLabels[kind]} importeren
        </h2>

        {result ? (
          <>
            <p className="rounded-md bg-good-bg px-4 py-3 text-sm text-good">
              {result.added} {kindLabels[kind].toLowerCase()} toegevoegd
              {result.created.leerkrachten > 0 && `, ${result.created.leerkrachten} nieuwe leerkrachten`}
              {result.created.klassen > 0 && `, ${result.created.klassen} nieuwe klassen`}. Vergeet niet te bewaren.
            </p>
            {result.warnings.length > 0 && (
              <div className="text-sm">
                <p className="font-medium">Niet alles kon worden ingevuld</p>
                <ul className="mt-1 max-h-40 overflow-y-auto text-ink-soft">
                  {result.warnings.map((w, i) => (
                    <li key={i}>
                      Rij {w.row}: {w.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {result.skipped.length > 0 && (
              <div className="text-sm">
                <p className="font-medium">
                  {result.skipped.length === 1 ? "1 rij overgeslagen" : `${result.skipped.length} rijen overgeslagen`}
                </p>
                <ul className="mt-1 max-h-40 overflow-y-auto text-ink-soft">
                  {result.skipped.map((s) => (
                    <li key={s.row}>
                      Rij {s.row}: {s.reason}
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
            <p className="text-sm leading-relaxed text-ink-soft">
              Kies een Excel-bestand (.xlsx) of een CSV-bestand, of kopieer de cellen in Excel en plak ze hieronder. Een
              kopregel mag, maar hoeft niet. {hints[kind]}
            </p>
            {book ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-mist px-4 py-3 text-sm" data-workbook>
                <span className="font-medium">{book.fileName}</span>
                {book.sheets.length > 1 && (
                  <label className="flex items-center gap-2">
                    Tabblad
                    <select
                      value={book.index}
                      onChange={(e) => {
                        setBook({ ...book, index: Number(e.target.value) });
                        setOverride({});
                      }}
                      className="rounded-md border border-rule bg-paper px-2 py-1"
                    >
                      {book.sheets.map((sheet, i) => (
                        <option key={i} value={i}>
                          {sheet.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setBook(null);
                    setOverride({});
                  }}
                  className="ml-auto font-medium underline underline-offset-2"
                >
                  Toch plakken
                </button>
              </div>
            ) : (
              <textarea
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setOverride({});
                }}
                placeholder={examples[kind]}
                rows={7}
                aria-label="Geplakte gegevens"
                className="rounded-lg border border-rule p-3 font-mono text-xs outline-none focus:border-ink"
              />
            )}
            <div>
              <input
                ref={fileInput}
                type="file"
                accept=".xlsx,.csv,.tsv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="sr-only"
                aria-label="Excel- of CSV-bestand"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void openFile(file);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                disabled={reading}
                onClick={() => fileInput.current?.click()}
                className="text-sm font-medium underline underline-offset-2 disabled:opacity-50"
              >
                {reading ? "Bestand lezen…" : book ? "Ander bestand kiezen" : "Excel- of CSV-bestand kiezen"}
              </button>
            </div>
            {fileError && (
              <p role="alert" className="rounded-md bg-alarm-bg px-3 py-2 text-sm text-alarm">
                {fileError}
              </p>
            )}

            {rows.length > 0 && (
              <>
                <fieldset className="grid gap-3 sm:grid-cols-2">
                  <legend className="mb-2 text-sm font-semibold">Welke kolom is wat?</legend>
                  {fields.map((f) => (
                    <label key={f.key} className="flex items-center justify-between gap-3 text-sm">
                      <span>
                        {f.label}
                        {f.required && <span className="text-alarm"> *</span>}
                      </span>
                      <select
                        value={mapping[f.key] ?? ""}
                        onChange={(e) =>
                          setOverride({
                            hasHeader,
                            mapping: { ...mapping, [f.key]: e.target.value === "" ? null : Number(e.target.value) },
                          })
                        }
                        className="w-44 rounded-md border border-rule bg-paper px-2 py-1"
                      >
                        <option value="">Niet gebruiken</option>
                        {Array.from({ length: width }, (_, i) => (
                          <option key={i} value={i}>
                            {columnName(i)}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </fieldset>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={hasHeader}
                    onChange={(e) => setOverride({ mapping, hasHeader: e.target.checked })}
                    className="accent-ink"
                  />
                  De eerste rij is een kopregel
                </label>
                <div className="overflow-x-auto rounded-lg border border-rule">
                  <table className="w-full text-xs">
                    <tbody>
                      {rows.slice(0, 4).map((r, i) => (
                        <tr key={i} className={i === 0 && hasHeader ? "bg-mist font-medium" : "border-t border-rule"}>
                          {Array.from({ length: width }, (_, c) => (
                            <td key={c} className="px-2 py-1.5 whitespace-nowrap">
                              {r[c] ?? ""}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {missing.length > 0 && rows.length > 0 && (
              <p role="alert" className="rounded-md bg-alarm-bg px-3 py-2 text-sm text-alarm">
                Kies nog een kolom voor: {missing.map((f) => f.label.toLowerCase()).join(", ")}.
              </p>
            )}
            <div className="flex items-center justify-end gap-4">
              <button type="button" onClick={onClose} className="text-sm font-medium underline underline-offset-2">
                Annuleren
              </button>
              <button
                type="button"
                disabled={bodyCount === 0 || missing.length > 0}
                onClick={run}
                className="rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper disabled:opacity-50"
              >
                {bodyCount === 1 ? "1 rij importeren" : bodyCount > 1 ? `${bodyCount} rijen importeren` : "Importeren"}
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
