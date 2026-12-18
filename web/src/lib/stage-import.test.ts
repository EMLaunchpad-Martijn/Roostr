import assert from "node:assert/strict";
import { test } from "node:test";
import { parseStageRows, stageColumns } from "./stage-import";
import type { SchoolData } from "./school-schema";

const data = {
  grid: { days: ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag"], periods: ["1", "2", "3", "4", "5", "6", "7", "8"], closed: [], lunch_after: 3, holidays: [] },
  teachers: [
    { id: "w", name: "Mevr. Wouters", code: "WOU", unavailable: [], wishes: [] },
    { id: "g", name: "Dhr. Goossens", unavailable: [], wishes: [] },
  ],
  classes: [{ id: "3vz", name: "3VZ", size: 8, unavailable: [] }],
} as unknown as SchoolData;
let n = 0;
const id = () => `p${++n}`;

test("stages met een kopregel, in een andere volgorde en met Belgische datums", () => {
  const text = [
    "Stageplaats\tLeerling\tKlas\tGemeente\tVan\tTot en met\tDagen\tMentor\tAantal bezoeken",
    "Bakkerij Smet\tL.V.\t3vz\tBrugge\t11/01/2027\t26/03/2027\tdi en do\tWOU\t3",
    "Rusthuis De Linde\tK.P.\t3VZ\tGent\t1-2-2027\t28-5-2027\t\t\t",
  ].join("\n");
  const { placements, errors } = parseStageRows(text, data, id);
  assert.deepEqual(errors, []);
  assert.equal(placements.length, 2);
  assert.deepEqual(
    { ...placements[0], id: "" },
    { id: "", label: "L.V.", classId: "3vz", place: "Bakkerij Smet", town: "Brugge", start: "2027-01-11", end: "2027-03-26", weekdays: [1, 3], mentorId: "w", visits: 3, length: 2 },
  );
  assert.deepEqual(placements[1].weekdays, []);
  assert.equal(placements[1].mentorId, null);
  assert.equal(placements[1].visits, 2);
});

test("zonder kopregel: de vaste volgorde", () => {
  const { placements, errors } = parseStageRows("Z.D.;3VZ;Garage Peeters;Brugge;2027-02-01;2027-02-26;donderdag;Goossens;1;3", data, id);
  assert.deepEqual(errors, []);
  assert.equal(placements[0].mentorId, "g");
  assert.equal(placements[0].visits, 1);
  assert.equal(placements[0].length, 3);
  assert.deepEqual(placements[0].weekdays, [3]);
});

test("wat niet klopt, wordt per rij gemeld; de rest komt binnen", () => {
  const text = [
    "Leerling,Klas,Stageplaats,Van,Tot,Dagen,Begeleider",
    "A.B.,4XX,Bakkerij,1/2/2027,1/3/2027,zaterdag,Iemand",
    "C.D.,3VZ,,31/2/2027,1/1/2027,,",
    "E.F.,3VZ,Garage,1/2/2027,1/3/2027,ma,",
  ].join("\n");
  const { placements, errors } = parseStageRows(text, data, id);
  assert.equal(placements.length, 1);
  assert.equal(placements[0].label, "E.F.");
  assert.deepEqual(errors, [
    'Rij 2 (A.B.): klas "4XX" bestaat niet, "zaterdag" zijn geen lesdagen, stagebegeleider "Iemand" staat niet bij het personeel.',
    'Rij 3 (C.D.): geen stageplaats, "31/2/2027" is geen datum.',
  ]);
  assert.deepEqual(parseStageRows("", data, id).errors, ["Plak eerst de rijen uit Excel."]);
  assert.deepEqual(parseStageRows("Klas;Gemeente\n3VZ;Brugge", data, id).errors, ["Er is geen kolom Leerling."]);
});

test("het lege Excel-blad voor stages: kolommen die het plakken herkent, met een uitleg per kolom", async () => {
  const { pasteTemplate } = await import("./paste-template");
  const [sheet, guide] = pasteTemplate("Stages", stageColumns);
  const header = sheet.rows[0].map((c) => (typeof c === "object" && c ? c.value : c));
  assert.deepEqual(header, stageColumns.map((c) => c.name));
  assert.ok(guide.rows.slice(1, stageColumns.length + 1).every((r) => typeof r[1] === "string" && (r[1] as string).length > 5));
  assert.ok(stageColumns.every((c) => header.some((h) => String(h).toLowerCase() === c.synonyms[0] || c.synonyms.includes(String(h).toLowerCase()))), "elke kop is een herkende naam");
});
