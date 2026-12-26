import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { demoSchool } from "./demo";
import { placeCards, type Card } from "./roster-import";
import { findConflicts } from "./schedule-check";
import { readSchoolFiles } from "./school-files";
import type { SchoolData } from "./school-schema";
import { applyWorkbook, planWorkbook } from "./workbook";

const fixture = async (name: string) => ({ name: name.split("/").pop()!, bytes: new Uint8Array(await readFile(new URL(`./fixtures/${name}`, import.meta.url))) });
const blank = (): SchoolData => ({ grid: structuredClone(demoSchool.grid), teachers: [], classes: [], rooms: [], lessons: [] });

async function load(names: string[]) {
  const school = readSchoolFiles(await Promise.all(names.map(fixture)), 8);
  return { school, data: applyWorkbook(blank(), planWorkbook(school.sheets)).data };
}

test("het rooster uit Untis overnemen: elke regel vindt haar lesopdracht en er botst niets", async () => {
  const { school, data } = await load(["GPU001.TXT", "GPU002.TXT", "GPU003.TXT", "GPU004.TXT", "GPU005.TXT", "GPU006.TXT", "GPU016.TXT"].map((n) => `untis/${n}`));
  // 30 regels: een les voor twee klassen of in een koppeling staat er per klas en per leerkracht.
  assert.equal(school.cards.length, 30);
  const roster = placeCards(data, school.cards);
  assert.equal(roster.placements.length, 24);
  // De les zonder leerkracht (Frans voor 1B, 3 lesuren) staat niet in het rooster van Untis.
  assert.deepEqual({ ...roster, placements: [] }, { placements: [], unmatched: [], outside: 0, roomsChosen: 0, noRoom: 0, misfits: [], missing: 3 });
  assert.deepEqual(findConflicts(data, roster.placements).map((c) => c.message), ["Frans (1B): 0 van de 3 lesuren staan in het rooster."]);
  // De koppeling Godsdienst en Zedenleer staat op dezelfde lesuren.
  const slots = (subject: string) =>
    roster.placements
      .filter((p) => data.lessons.find((l) => l.id === p.lesson_id)!.subject === subject)
      .map((p) => `${p.day}/${p.period}`)
      .sort();
  assert.deepEqual(slots("Godsdienst"), slots("Zedenleer"));
  assert.equal(slots("Godsdienst").length, 2);
});

test("het rooster uit aSc overnemen: blokken tellen voor elk lesuur, A- en B-weken delen een lesuur", async () => {
  const { school, data } = await load(["asc.xml"]);
  assert.equal(school.cards.length, 18);
  const roster = placeCards(data, school.cards);
  assert.equal(roster.placements.length, 18);
  assert.deepEqual({ ...roster, placements: [] }, { placements: [], unmatched: [], outside: 0, roomsChosen: 0, noRoom: 0, misfits: [], missing: 0 });
  assert.deepEqual(findConflicts(data, roster.placements), []);
});

test("wat niet past wordt gemeld en niet stil weggelaten", async () => {
  const { data } = await load(["GPU002.TXT", "GPU003.TXT", "GPU004.TXT", "GPU005.TXT", "GPU006.TXT"].map((n) => `untis/${n}`));
  const card = (over: Partial<Card>): Card => ({ subject: "Wiskunde", teachers: ["An Peeters"], classes: ["1A"], room: "A101", day: 0, period: 0, week: null, ...over });
  const roster = placeCards(data, [
    card({}),
    // Dezelfde les op hetzelfde lesuur nog eens: geen tweede plaats.
    card({}),
    // Geen lokaal in het bestand: het eigen lokaal van de leerkracht, als dat vrij is.
    card({ day: 1, room: "" }),
    // Een lokaal dat de school niet kent telt als geen lokaal.
    card({ day: 2, room: "Zolder" }),
    // Wiskunde in de sporthal: het staat er, maar het past niet volgens de gegevens.
    card({ day: 3, room: "SPH" }),
    card({ subject: "Chinees", day: 4 }),
    card({ teachers: ["Bart Janssens"], day: 4, period: 1 }),
    card({ day: 9 }),
    card({ period: 20 }),
  ]);
  const a101 = data.rooms.find((r) => r.name === "A101")!.id;
  assert.deepEqual(
    roster.placements.map((p) => [p.day, p.period, data.rooms.find((r) => r.id === p.room_id)!.name]),
    [
      [0, 0, "A101"],
      [1, 0, "A101"],
      [2, 0, "A101"],
      [3, 0, "SPH"],
    ],
  );
  assert.equal(roster.placements[1].room_id, a101);
  assert.deepEqual(roster.unmatched, ["Chinees (1A, An Peeters)", "Wiskunde (1A, Bart Janssens)"]);
  assert.equal(roster.outside, 2);
  assert.equal(roster.roomsChosen, 2);
  assert.deepEqual(roster.misfits, ["Wiskunde in SPH"]);
  // 27 lesuren in de lesopdrachten, 4 geplaatst.
  assert.equal(roster.missing, 23);
});
