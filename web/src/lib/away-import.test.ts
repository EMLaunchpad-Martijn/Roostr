import assert from "node:assert/strict";
import { test } from "node:test";
import { awayColumns, parseAwayRows } from "./away-import";
import type { SchoolData } from "./school-schema";

const data = {
  grid: { days: ["Maandag", "Dinsdag", "Woensdag"], periods: ["8.30", "9.20", "10.25", "13.00"], closed: [{ day: 2, period: 3 }], lunch_after: 2, holidays: [] },
  classes: [
    { id: "1a", name: "1A", size: 8, unavailable: [] },
    { id: "2b", name: "2B", size: 8, unavailable: [] },
  ],
} as unknown as SchoolData;
let n = 0;
const newId = () => `a${++n}`;

test("niet altijd op school plakken: meer rijen voor dezelfde leerling, de hele dag zonder lesuren", () => {
  const text = "Leerling\tKlas\tDag\tVan lesuur\tTot lesuur\nP.Q.\t1A\tmaandag\t3\t4\np.q.\t1a\tdi\t\t\nR.S.\t2B\twoensdag\t\t\n";
  const { away, errors } = parseAwayRows(text, data, newId);
  assert.deepEqual(errors, []);
  assert.deepEqual(
    away.map((a) => [a.label, a.classId, a.slots.map((s) => `${s.day}-${s.period}`)]),
    [
      ["P.Q.", "1a", ["0-2", "0-3", "1-0", "1-1", "1-2", "1-3"]],
      ["R.S.", "2b", ["2-0", "2-1", "2-2"]],
    ],
  );
});

test("niet altijd op school plakken: fouten per rij, bij een bestaande leerling komen de uren erbij", () => {
  const existing = [{ id: "x", label: "P.Q.", classId: "1a", slots: [{ day: 0, period: 0 }] }];
  const text = ["P.Q.;1A;dinsdag;2;2", "T.U.;9Z;maandag", "V.W.;1A;zondag", "X.Y.;1A;maandag;4;2", "Z.A.;1A;maandag;7"].join("\n");
  const { away, errors } = parseAwayRows(text, data, newId, existing);
  assert.deepEqual(away.map((a) => [a.id, a.slots.length]), [["x", 2]]);
  assert.deepEqual(errors, [
    'Rij 2 (T.U.): klas "9Z" bestaat niet.',
    'Rij 3 (V.W.): dag "zondag" bestaat niet.',
    "Rij 4 (X.Y.): het eerste lesuur komt na het laatste.",
    "Rij 5 (Z.A.): lesuren van 1 tot 4.",
  ]);
  assert.equal(existing[0].slots.length, 1, "het bestaande plan wordt niet gewijzigd");
  assert.equal(awayColumns.length, 5);
});
