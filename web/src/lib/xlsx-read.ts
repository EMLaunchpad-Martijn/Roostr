// Een Excel-werkmap (.xlsx, of een oud .xls-bestand) lezen: elk tabblad wordt een tabel met tekstcellen,
// in dezelfde vorm als geplakte gegevens.
import { readXls, XlsError } from "./xls-read";

// rowNames: hoe een rij heet in een melding (bv. "les 12" bij een bestand uit Untis); zonder is dat "rij 12".
export type WorkbookSheet = { name: string; rows: string[][]; rowNames?: string[] };

export type FileKind = "xlsx" | "oud-excel" | "tekst";

const maxBytes = 10 * 1024 * 1024;

/** Herkent het soort bestand aan de eerste bytes, niet aan de naam. */
export function fileKind(bytes: Uint8Array): FileKind {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return "xlsx"; // zip: .xlsx (of .ods, dat vangen we bij het lezen)
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) return "oud-excel"; // .xls
  return "tekst";
}

const two = (n: number) => String(n).padStart(2, "0");

/** Wat er in een Excel-cel staat, als tekst zoals een mens die leest. */
export function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return Number.isFinite(value) ? String(Number(value.toPrecision(12))) : "";
  if (typeof value === "boolean") return value ? "ja" : "nee";
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return "";
    // Een uur zonder datum (bv. 08:25) bewaart Excel als een tijdstip op "dag nul".
    if (value.getUTCFullYear() < 1901) return `${value.getUTCHours()}:${two(value.getUTCMinutes())}`;
    return `${two(value.getUTCDate())}/${two(value.getUTCMonth() + 1)}/${value.getUTCFullYear()}`;
  }
  return String(value).trim();
}

/** Maakt tekst van alle cellen en laat lege rijen en lege kolommen achteraan weg. */
export function cleanRows(data: readonly (readonly unknown[])[]): string[][] {
  const rows = data.map((row) => row.map(cellText)).filter((row) => row.some((c) => c !== ""));
  const width = Math.max(0, ...rows.map((row) => row.findLastIndex((c) => c !== "") + 1));
  return rows.map((row) => Array.from({ length: width }, (_, i) => row[i] ?? ""));
}

export class WorkbookError extends Error {}

/**
 * Leest alle tabbladen met inhoud. De bibliotheek wordt pas geladen als iemand
 * echt een Excel-bestand kiest.
 */
export async function readWorkbook(input: Blob | ArrayBuffer): Promise<WorkbookSheet[]> {
  const buffer = input instanceof ArrayBuffer ? input : await input.arrayBuffer();
  if (buffer.byteLength > maxBytes) throw new WorkbookError("Dit bestand is groter dan 10 MB. Bewaar alleen de tabbladen die je nodig hebt.");
  const kind = fileKind(new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength)));
  if (kind === "tekst") throw new WorkbookError("Dit is geen Excel-werkmap (.xlsx of .xls).");

  let sheets: { sheet: string; data: unknown[][] }[];
  if (kind === "oud-excel") {
    try {
      sheets = readXls(buffer);
    } catch (e) {
      const why = e instanceof XlsError ? ` (${e.message.replace(/\.$/, "")})` : "";
      throw new WorkbookError(`Roostr kon dit oude Excel-bestand niet lezen${why}. Open het in Excel en bewaar het als Excel-werkmap (.xlsx).`);
    }
  } else {
    try {
      const { default: readExcelFile } = await import("read-excel-file/universal-single-thread");
      sheets = await readExcelFile(buffer);
    } catch {
      throw new WorkbookError("Roostr kon dit bestand niet lezen. Bewaar het als Excel-werkmap (.xlsx) of als CSV en probeer opnieuw.");
    }
  }
  const filled = sheets.map((s) => ({ name: s.sheet, rows: cleanRows(s.data) })).filter((s) => s.rows.length > 0);
  if (filled.length === 0) throw new WorkbookError("In dit bestand staan geen gegevens.");
  return filled;
}
