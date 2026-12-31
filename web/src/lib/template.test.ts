import assert from "node:assert/strict";
import { test } from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { demoBuso, demoSchool } from "./demo";
import { importFields, type ImportKind } from "./import";
import { parseSchoolData, type SchoolData } from "./school-schema";
import { choicesFor, fieldHelp, templateData, templateSheets, withHelp, type TemplateKind } from "./template";
import { applyWorkbook, guideSheetName, planWorkbook, schoolSheets } from "./workbook";
import { readWorkbook } from "./xlsx-read";
import { writeWorkbook } from "./xlsx-write";

const toBuffer = (bytes: Uint8Array) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
const today = new Date("2026-12-18T10:00:00Z");

const current = (): SchoolData => ({
  grid: { days: ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag"], periods: ["1", "2", "3", "4", "5", "6", "7"], closed: [], holidays: [] },
  teachers: [],
  classes: [],
  rooms: [],
  lessons: [],
});

/** De bladen van de werkmap als XML, op hun naam. */
function sheetXml(bytes: Uint8Array): Record<string, string> {
  const files = unzipSync(bytes);
  const workbook = strFromU8(files["xl/workbook.xml"]);
  const names = [...workbook.matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1]);
  return Object.fromEntries(names.map((name, i) => [name, strFromU8(files[`xl/worksheets/sheet${i + 1}.xml`])]));
}

test("elke kolom die Roostr inleest, heeft uitleg die in Excel past", () => {
  for (const [kind, fields] of Object.entries(importFields) as [ImportKind, { key: string }[]][]) {
    for (const field of fields) {
      const help = fieldHelp[kind][field.key];
      assert.ok(help, `${kind}.${field.key} heeft geen uitleg`);
      assert.ok(help.length <= 255, `${kind}.${field.key} is te lang (${help.length})`);
      const list = choicesFor(kind, field.key, demoSchool as unknown as SchoolData)?.list;
      if (list) assert.ok(list.join(",").length + 2 <= 255, `keuzelijst ${kind}.${field.key} is te lang`);
    }
  }
});

for (const [kind, demo] of [
  ["secundair", demoSchool],
  ["buso", demoBuso],
] as [TemplateKind, typeof demoSchool][]) {
  test(`het voorbeeld ${kind} leest zichzelf terug in, zonder fouten`, async () => {
    // De school heeft dezelfde dagindeling als het voorbeeld (anders zegt Roostr dat een lesuur niet bestaat).
    const school = { ...current(), grid: { ...structuredClone(demo.grid), holidays: [] } } as SchoolData;
    const sheets = await readWorkbook(toBuffer(writeWorkbook(templateSheets(templateData(kind, school, today), null))));
    assert.equal(sheets[0].name, guideSheetName);
    const plan = planWorkbook(sheets);
    assert.deepEqual(plan.unknown, []);
    const result = applyWorkbook(school, plan);
    for (const part of result.parts) {
      assert.deepEqual(part.result.skipped, [], part.kind);
      assert.deepEqual(part.result.warnings, [], part.kind);
    }
    assert.equal(result.data.lessons.length, demo.lessons.length);
    assert.equal(result.data.teachers.length, demo.teachers.length);
    assert.equal(result.data.classes.length, demo.classes.length);
    assert.equal(result.data.rooms.length, demo.rooms.length);
    // De Vlaamse schoolvakanties van dit schooljaar staan als voorbeeld bij Vrije dagen.
    assert.ok((result.data.grid.holidays ?? []).some((h) => /kerst/i.test(h.name) && h.start.startsWith("2026-12")));
    assert.ok(parseSchoolData(result.data).ok);
    if (kind === "buso") {
      const titulars = demo.classes.filter((c) => c.titular_id).length;
      assert.ok(titulars > 0);
      assert.equal(result.data.classes.filter((c) => c.titular_id).length, titulars);
      assert.equal(result.data.teachers.filter((t) => t.role === "therapeut").length, demo.teachers.filter((t) => t.role === "therapeut").length);
    }
  });
}

test("het lege sjabloon heeft alleen kopregels, met de dagen van de school in de keuzelijst", async () => {
  const data = { ...current(), teachers: [{ id: "t", name: "Mevr. Peeters", unavailable: [], wishes: [] }] } as SchoolData;
  const bytes = writeWorkbook(templateSheets(templateData("leeg", data, today), null));
  const sheets = await readWorkbook(toBuffer(bytes));
  const plan = planWorkbook(sheets);
  assert.deepEqual(plan.unknown, []);
  assert.deepEqual(
    plan.parts.map((p) => [p.kind, p.rowCount]),
    ["lokalen", "leerkrachten", "klassen", "lesopdrachten", "beschikbaarheid", "vrijedagen"].map((k) => [k, 0]),
  );
  const xml = sheetXml(bytes);
  assert.match(xml.Beschikbaarheid, /<formula1>&quot;Maandag,Dinsdag,Woensdag,Donderdag,Vrijdag&quot;<\/formula1>/);
  assert.match(xml.Lesopdrachten, /sqref="B2:B1000"><formula1>Leerkrachten!\$A\$2:\$A\$1000<\/formula1>/);
  assert.match(xml.Lesopdrachten, /&quot;Liefst voormiddag,Liefst namiddag,Alleen voormiddag,Alleen namiddag&quot;/);
  assert.match(xml.Lesopdrachten, /promptTitle="Uren" prompt="Hoeveel lesuren per week/);
  assert.match(xml.Klassen, /&quot;ja,nee&quot;/);
  // Een fout geeft Excel nooit: andere schrijfwijzen (vm, 1A + 1B) blijven welkom.
  assert.doesNotMatch(xml.Lesopdrachten, /showErrorMessage="1"/);
  // dataValidations staat na sheetData, zoals Excel vraagt.
  assert.ok(xml.Lesopdrachten.indexOf("</sheetData>") < xml.Lesopdrachten.indexOf("<dataValidations"));
});

test("het tabblad Uitleg somt elke kolom op, met wat verplicht is", async () => {
  const sheets = templateSheets(templateData("leeg", current(), today), null);
  const guide = sheets[0];
  const rows = guide.rows.map((r) => r.map((c) => (c && typeof c === "object" ? String(c.value) : String(c ?? ""))));
  const columns = schoolSheets(current()).reduce((n, s) => n + s.rows[0].length, 0);
  const start = rows.findIndex((r) => r[0] === "Tabblad");
  assert.equal(rows.length - start - 1, columns);
  assert.deepEqual(rows.find((r) => r[0] === "Lesopdrachten" && r[1] === "Uren")?.[2], "ja");
  // Een lesopdracht zonder leerkracht mag: die kolom is niet verplicht om in te vullen.
  assert.deepEqual(rows.find((r) => r[0] === "Lesopdrachten" && r[1] === "Leerkracht")?.[2], "");
  assert.deepEqual(rows.find((r) => r[0] === "Klassen" && r[1] === "Busvervoer")?.[2], "");
});

test("ook de gedownloade gegevens krijgen uitleg en keuzelijsten", () => {
  const sheets = withHelp(schoolSheets(demoSchool as unknown as SchoolData), demoSchool as unknown as SchoolData);
  const lessons = sheets.find((s) => s.name === "Lesopdrachten")!;
  assert.equal(lessons.validations?.length, lessons.rows[0].length);
  assert.ok(sheets.every((s) => (s.validations?.length ?? 0) > 0));
});
