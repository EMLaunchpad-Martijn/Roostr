// Een Excel-werkmap (.xlsx) schrijven. Bewust klein gehouden: tekst en getallen,
// een vette kopregel, kolombreedtes, tekstterugloop en uitleg of keuzelijsten per kolom.
import { strToU8, zipSync } from "fflate";

export type CellStyle = "kop" | "titel" | "blok";
export type SheetCell = string | number | null | { value: string | number; style: CellStyle };

export type SheetSpec = {
  name: string;
  rows: SheetCell[][];
  /** Breedte per kolom, in tekens. */
  widths?: number[];
  /** Zoveel rijen bovenaan blijven staan bij het scrollen. */
  frozenRows?: number;
  /** Liggend afdrukken, op de breedte van één blad. */
  landscape?: boolean;
  /** Hoogte van een rij in punten, per rijnummer vanaf 0. */
  rowHeights?: Record<number, number>;
  /** Een afbeelding linksboven op het blad (bv. het logo). */
  image?: SheetImage;
  /** Uitleg en keuzelijsten per kolom: Excel toont ze als je in een cel klikt. */
  validations?: SheetValidation[];
};

/**
 * Een kolom met uitleg (Excel toont ze bij de cel) en eventueel een keuzelijst. Iets anders typen
 * blijft altijd mogelijk: Roostr herkent ook andere schrijfwijzen.
 */
export type SheetValidation = {
  /** Kolom vanaf 0. */
  column: number;
  /** Rijen vanaf 0, tot en met. */
  fromRow: number;
  toRow: number;
  /** Titel boven de uitleg; Excel laat hoogstens 32 tekens toe. */
  title?: string;
  /** De uitleg; Excel laat hoogstens 255 tekens toe. */
  prompt?: string;
  /** Vaste keuzes (zonder komma's), of een bereik op een ander tabblad zoals Leerkrachten!$A$2:$A$500. */
  list?: string[];
  source?: string;
};

export type SheetImage = { png: Uint8Array; width: number; height: number; description?: string };

// 0 gewoon, 1 kopregel (vet op lichtblauw), 2 titel (vet), 3 blok (terugloop, bovenaan)
const styleIndex: Record<CellStyle, number> = { kop: 1, titel: 2, blok: 3 };

const escapeXml = (text: string) =>
  text
    // Tekens die XML niet toelaat
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** 0 -> A, 25 -> Z, 26 -> AA */
export function columnLetter(index: number): string {
  let n = index;
  let out = "";
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

/** Excel laat maximaal 31 tekens toe in de naam van een tabblad, en geen []:*?/\ */
export function sheetNames(names: string[]): string[] {
  const taken = new Set<string>();
  return names.map((raw, i) => {
    const base = raw.replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").replace(/^'+|'+$/g, "").trim().slice(0, 31) || `Blad ${i + 1}`;
    let name = base;
    for (let n = 2; taken.has(name.toLowerCase()); n++) {
      const suffix = ` (${n})`;
      name = base.slice(0, 31 - suffix.length) + suffix;
    }
    taken.add(name.toLowerCase());
    return name;
  });
}

/** Excel weigert een lijst van meer dan 255 tekens en een uitleg van meer dan 255 tekens. */
const LIST_MAX = 255;
const PROMPT_MAX = 255;
const TITLE_MAX = 32;

function validationXml(v: SheetValidation): string {
  const ref = `${columnLetter(v.column)}${v.fromRow + 1}:${columnLetter(v.column)}${v.toRow + 1}`;
  const items = (v.list ?? []).map((item) => item.replace(/[,"]/g, " ").trim()).filter(Boolean);
  let formula = "";
  if (v.source) formula = escapeXml(v.source);
  else if (items.length > 0 && items.join(",").length + 2 <= LIST_MAX) formula = escapeXml(`"${items.join(",")}"`);
  const type = formula ? ` type="list"` : "";
  const prompt = v.prompt
    ? ` showInputMessage="1"${v.title ? ` promptTitle="${escapeXml(v.title.slice(0, TITLE_MAX))}"` : ""} prompt="${escapeXml(v.prompt.slice(0, PROMPT_MAX))}"`
    : "";
  // Geen foutmelding: wie iets anders typt (bv. "1A + 1B" of "vm"), mag dat.
  return `<dataValidation${type} allowBlank="1" showErrorMessage="0"${prompt} sqref="${ref}">${formula ? `<formula1>${formula}</formula1>` : ""}</dataValidation>`;
}

function sheetXml(sheet: SheetSpec): string {
  const heightOf = (r: number) => {
    const points = sheet.rowHeights?.[r];
    return points ? ` ht="${points}" customHeight="1"` : "";
  };
  const rows = sheet.rows
    .map((row, r) => {
      const cells = row
        .map((cell, c) => {
          if (cell === null || cell === "") return "";
          const value = typeof cell === "object" ? cell.value : cell;
          const style = typeof cell === "object" ? ` s="${styleIndex[cell.style]}"` : "";
          const ref = `${columnLetter(c)}${r + 1}`;
          // Een lege cel met opmaak: zo loopt het raster van een weekrooster door.
          if (value === "") return `<c r="${ref}"${style}/>`;
          if (typeof value === "number" && Number.isFinite(value)) return `<c r="${ref}"${style}><v>${value}</v></c>`;
          return `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${escapeXml(String(value))}</t></is></c>`;
        })
        .join("");
      return cells || heightOf(r) ? `<row r="${r + 1}"${heightOf(r)}>${cells}</row>` : "";
    })
    .join("");
  const cols = sheet.widths?.length
    ? `<cols>${sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>`
    : "";
  const validations = (sheet.validations ?? []).filter((v) => v.prompt || v.list?.length || v.source).map(validationXml);
  const frozen = sheet.frozenRows
    ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${sheet.frozenRows}" topLeftCell="A${sheet.frozenRows + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    : "";
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    (sheet.landscape ? `<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>` : "") +
    `${frozen}${cols}<sheetData>${rows}</sheetData>` +
    (validations.length > 0 ? `<dataValidations count="${validations.length}">${validations.join("")}</dataValidations>` : "") +
    (sheet.landscape ? `<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>` : "") +
    (sheet.image ? `<drawing r:id="rId1"/>` : "") +
    `</worksheet>`
  );
}

// Excel rekent afbeeldingen in EMU: 9525 per beeldpunt.
const emu = (px: number) => Math.round(px * 9525);

function drawingXml(image: SheetImage): string {
  const size = `cx="${emu(image.width)}" cy="${emu(image.height)}"`;
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">` +
    `<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>${emu(4)}</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>${emu(4)}</xdr:rowOff></xdr:from>` +
    `<xdr:ext ${size}/><xdr:pic>` +
    `<xdr:nvPicPr><xdr:cNvPr id="2" name="Logo" descr="${escapeXml(image.description ?? "")}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>` +
    `<xdr:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>` +
    `<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${size}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr>` +
    `</xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`
  );
}

const stylesXml =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
  `<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>` +
  `<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>` +
  `<fill><patternFill patternType="solid"><fgColor rgb="FFE6EAF5"/><bgColor indexed="64"/></patternFill></fill></fills>` +
  `<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>` +
  `<border>${["left", "right", "top", "bottom"].map((side) => `<${side} style="thin"><color rgb="FFC5CBDD"/></${side}>`).join("")}<diagonal/></border></borders>` +
  `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
  `<cellXfs count="4">` +
  `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
  `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
  `<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>` +
  `<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>` +
  `</cellXfs>` +
  `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>` +
  `</styleSheet>`;

/** Maakt de bytes van een .xlsx-bestand met de gegeven tabbladen. */
export function writeWorkbook(sheets: SheetSpec[]): Uint8Array<ArrayBuffer> {
  if (sheets.length === 0) throw new Error("Een werkmap heeft minstens één tabblad nodig.");
  const names = sheetNames(sheets.map((s) => s.name));
  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const pkg = "http://schemas.openxmlformats.org/package/2006";
  const head = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`;

  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(
      `${head}<Types xmlns="${pkg}/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        (sheets.some((s) => s.image) ? `<Default Extension="png" ContentType="image/png"/>` : "") +
        sheets
          .map((s, i) =>
            s.image
              ? `<Override PartName="/xl/drawings/drawing${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`
              : "",
          )
          .join("") +
        `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
        `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
        sheets
          .map(
            (_, i) =>
              `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
          )
          .join("") +
        `</Types>`,
    ),
    "_rels/.rels": strToU8(
      `${head}<Relationships xmlns="${pkg}/relationships">` +
        `<Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    "xl/workbook.xml": strToU8(
      `${head}<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>` +
        names.map((name, i) => `<sheet name="${escapeXml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") +
        `</sheets></workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      `${head}<Relationships xmlns="${pkg}/relationships">` +
        sheets
          .map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
          .join("") +
        `<Relationship Id="rId${sheets.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    ),
    "xl/styles.xml": strToU8(stylesXml),
  };
  // Dezelfde afbeelding op meerdere bladen komt maar één keer in het bestand.
  const media = new Map<Uint8Array, string>();
  sheets.forEach((sheet, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(sheet));
    if (!sheet.image) return;
    let name = media.get(sheet.image.png);
    if (!name) {
      name = `image${media.size + 1}.png`;
      media.set(sheet.image.png, name);
      files[`xl/media/${name}`] = sheet.image.png;
    }
    files[`xl/worksheets/_rels/sheet${i + 1}.xml.rels`] = strToU8(
      `${head}<Relationships xmlns="${pkg}/relationships">` +
        `<Relationship Id="rId1" Type="${rel}/drawing" Target="../drawings/drawing${i + 1}.xml"/></Relationships>`,
    );
    files[`xl/drawings/drawing${i + 1}.xml`] = strToU8(drawingXml(sheet.image));
    files[`xl/drawings/_rels/drawing${i + 1}.xml.rels`] = strToU8(
      `${head}<Relationships xmlns="${pkg}/relationships">` +
        `<Relationship Id="rId1" Type="${rel}/image" Target="../media/${name}"/></Relationships>`,
    );
  });
  return zipSync(files, { level: 6 }) as Uint8Array<ArrayBuffer>;
}

export const xlsxMime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
