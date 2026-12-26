import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCareRows } from "./care-import";
import type { SchoolData } from "./school-schema";

const data = {
  classes: [
    { id: "1a", name: "1A", size: 8, unavailable: [] },
    { id: "1b", name: "1B", size: 8, unavailable: [] },
  ],
  teachers: [
    { id: "kim", name: "Kim Kine", code: "KK", role: "therapeut", unavailable: [], wishes: [] },
    { id: "lien", name: "Lien Logo", role: "therapeut", unavailable: [], wishes: [] },
  ],
  lessons: [
    { id: "w", subject: "Wiskunde", teacher_ids: [], class_ids: ["1a"], hours: 4, room_type: "klas" },
    { id: "p", subject: "PAV", teacher_ids: [], class_ids: ["1a", "1b"], hours: 4, room_type: "klas" },
  ],
  rooms: [{ id: "kine", name: "Kinelokaal", type: "klas", capacity: 4 }],
} as unknown as SchoolData;

let n = 0;
const newId = () => `c${++n}`;

test("begeleiding plakken met een kopregel: groepje, keer per week, vakken die niet mogen", () => {
  const text = "Klas\tInitialen\tTherapeut\tKeer per week\tNiet missen\n1A\tJ.D.\tKim\t2\twiskunde en PAV\n1a en 1B\tSova\tLien Logo\t\t\n";
  const { items, errors } = parseCareRows(text, data, newId);
  assert.deepEqual(errors, []);
  assert.deepEqual(
    items.map((i) => [i.label, i.classIds, i.staffId, i.sessions, i.avoid]),
    [
      ["J.D.", ["1a"], "kim", 2, ["Wiskunde", "PAV"]],
      ["Sova", ["1a", "1b"], "lien", 1, []],
    ],
  );
});

test("begeleiding plakken zonder kopregel, met fouten per rij en zonder dubbels", () => {
  const existing = [{ id: "x", staffId: "kim", label: "K.L.", classIds: ["1b"], sessions: 1, avoid: [] }];
  const text = ["A.B.;1B;KK;1", "C.D.;9Z;Kim;1", "E.F.;1A;Onbekend;1", "G.H.;1A;Kim;12", "k.l.;1B;Kim;2", "I.J.;1B;Kim;1;Wiskunde"].join("\n");
  const { items, errors } = parseCareRows(text, data, newId, existing);
  assert.deepEqual(items.map((i) => i.label), ["A.B."]);
  assert.deepEqual(errors, [
    'Rij 2 (C.D.): klas "9Z" bestaat niet.',
    'Rij 3 (E.F.): begeleider "Onbekend" staat niet bij het personeel.',
    "Rij 4 (G.H.): keer per week: 1 tot 10.",
    "Rij 5 (k.l.): staat er al bij Kim Kine.",
    'Rij 6 (I.J.): vak "Wiskunde" staat niet bij de lesopdrachten van die klas.',
  ]);
  assert.deepEqual(parseCareRows("", data, newId).errors, ["Plak eerst de rijen uit Excel."]);
  assert.deepEqual(parseCareRows("Klas\tBegeleider\n1A\tKim", data, newId).errors, ["Er is geen kolom Leerling."]);
});

test("het lege Excel-blad heeft de kolommen die het plakken herkent, en een uitleg per kolom", async () => {
  const { pasteTemplate } = await import("./paste-template");
  const { careColumns } = await import("./care-import");
  const [sheet, guide] = pasteTemplate("Begeleiding", careColumns);
  const header = sheet.rows[0].map((c) => (typeof c === "object" && c ? c.value : c));
  assert.deepEqual(header, ["Leerling", "Klas", "Begeleider", "Keer per week", "Niet missen", "Lokaal", "Na elkaar", "Van", "Tot"]);
  assert.equal(sheet.rows.length, 1, "geen voorbeeldrij die mee geplakt wordt");
  assert.equal(guide.name, "Uitleg");
  assert.equal(guide.rows.length, careColumns.length + 3);
  // Ingevuld en geplakt (kolommen in de volgorde van het blad, met de kopregel): het plakken leest het.
  const { items, errors } = parseCareRows(`${header.join("\t")}\nQ.R.\t1B\tLien Logo\t2\tPAV`, data, newId);
  assert.deepEqual(errors, []);
  assert.deepEqual(items.map((i) => [i.label, i.sessions, i.avoid]), [["Q.R.", 2, ["PAV"]]]);
});

test("begeleiding plakken met een lokaal: bekend lokaal komt mee, een onbekend wordt gemeld", () => {
  const text = "Leerling\tKlas\tBegeleider\tLokaal\nS.T.\t1A\tKim\tkinelokaal\nU.V.\t1A\tKim\tZwembad\nW.X.\t1B\tLien Logo\t\n";
  const { items, errors } = parseCareRows(text, data, newId);
  assert.deepEqual(items.map((i) => [i.label, i.roomId]), [["S.T.", "kine"], ["W.X.", undefined]]);
  assert.deepEqual(errors, ['Rij 3 (U.V.): lokaal "Zwembad" bestaat niet.']);
});

test("begeleiding plakken met in de klas als lokaal", () => {
  const { items, errors } = parseCareRows("Leerling\tKlas\tBegeleider\tLokaal\nY.Z.\t1A\tKim\tin de klas\n", data, newId);
  assert.deepEqual(errors, []);
  assert.deepEqual(items.map((i) => [i.label, i.inClass, i.roomId]), [["Y.Z.", true, undefined]]);
});

test("begeleiding plakken met twee lesuren na elkaar", () => {
  const text = "Leerling\tKlas\tBegeleider\tKeer per week\tNa elkaar\nA.A.\t1A\tKim\t1\t2\nB.B.\t1A\tKim\t1\tja\nC.C.\t1A\tKim\t1\t\nD.D.\t1A\tKim\t1\tsoms\n";
  const { items, errors } = parseCareRows(text, data, newId);
  assert.deepEqual(items.map((i) => [i.label, i.pair]), [["A.A.", true], ["B.B.", true], ["C.C.", undefined]]);
  assert.deepEqual(errors, ["Rij 5 (D.D.): na elkaar: 2 of leeg."]);
});

test("begeleiding plakken met van en tot", () => {
  const text = "Leerling\tKlas\tBegeleider\tVan\tTot\nE.E.\t1A\tKim\t1/02/2027\t30/06/2027\nF.F.\t1A\tKim\tmorgen\t\nG.G.\t1A\tKim\t30/06/2027\t1/02/2027\n";
  const { items, errors } = parseCareRows(text, data, newId);
  assert.deepEqual(items.map((i) => [i.label, i.from, i.until]), [["E.E.", "2027-02-01", "2027-06-30"]]);
  assert.deepEqual(errors, ['Rij 3 (F.F.): van: "morgen" is geen datum.', "Rij 4 (G.G.): van ligt na tot."]);
});
