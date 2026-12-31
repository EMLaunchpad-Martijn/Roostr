import assert from "node:assert/strict";
import { test } from "node:test";
import cases from "./fixtures/solver-parity.json";
import { blockLabel, blocksCell, blockSize, looseUnits, maxBlocks, parseBlocks } from "./blocks";
import { applyImport, guessMapping, parseTable } from "./import";
import { blockOf, checkAllMoves, checkMove, conflictLessons, findConflicts, scoreOf } from "./schedule-check";
import { parseSchoolData, type SchoolData } from "./school-schema";
import type { Placement, Score } from "./types";
import { applyWorkbook, planWorkbook, schoolSheets } from "./workbook";

type Case = { name: string; school: SchoolData; placements: Placement[]; score: Score };
// Praktijk: twee blokken van vier. Technologie: vier uur waarvan één blok van drie. Nederlands: drie losse uren.
const { school, placements } = (cases as unknown as Case[]).find((c) => c.name === "blokken van drie en vier")!;
const lesson = (id: string) => school.lessons.find((l) => l.id === id)!;
const only = (id: string): SchoolData => ({ ...school, lessons: school.lessons.filter((l) => l.id === id) });
const place = (lesson_id: string, day: number, period: number, room_id = "k1"): Placement => ({ lesson_id, day, period, room_id });

test("blokken benoemen en tellen", () => {
  assert.equal(blockLabel(1, 2), "1 blokuur");
  assert.equal(blockLabel(2, 2), "2 blokuren");
  assert.equal(blockLabel(1, 3), "1 blok van 3 lesuren");
  assert.equal(blockLabel(2, 4), "2 blokken van 4 lesuren");
  assert.equal(blockSize({}), 2);
  assert.equal(maxBlocks(8, 4), 2);
  assert.equal(maxBlocks(5, 3), 1);
  // Praktijk staat twee keer in de week, technologie twee keer (het blok en het losse uur).
  assert.equal(looseUnits(lesson("prak")), 2);
  assert.equal(looseUnits(lesson("tech")), 2);
  assert.equal(looseUnits(lesson("ned")), 3);
});

test("een cel met blokken lezen: 2, 1x3, 2 × 4", () => {
  assert.deepEqual(parseBlocks(""), { count: 0, size: 2, sameDay: false });
  assert.deepEqual(parseBlocks("2"), { count: 2, size: 2, sameDay: false });
  assert.deepEqual(parseBlocks("1x3"), { count: 1, size: 3, sameDay: false });
  assert.deepEqual(parseBlocks(" 2 × 4 "), { count: 2, size: 4, sameDay: false });
  assert.deepEqual(parseBlocks("1X3"), { count: 1, size: 3, sameDay: false });
  assert.deepEqual(parseBlocks("2x4 op één dag"), { count: 2, size: 4, sameDay: true });
  assert.deepEqual(parseBlocks("2x4 op een dag"), { count: 2, size: 4, sameDay: true });
  assert.deepEqual(parseBlocks("2 op dezelfde dag"), { count: 2, size: 2, sameDay: true });
  // Eén blok kan niet per twee: dan gewoon één blok.
  assert.deepEqual(parseBlocks("1x4 op één dag"), { count: 1, size: 4, sameDay: false });
  assert.equal(parseBlocks("1x5"), null);
  assert.equal(parseBlocks("1x1"), null);
  assert.equal(parseBlocks("veel"), null);
});

test("blokken per twee op één dag: Excel-cel, losse keren en de controle", () => {
  assert.equal(blocksCell({ double_periods: 2, block_size: 4, blocks_same_day: true }), "2x4 op één dag");
  assert.equal(blocksCell({ double_periods: 2, blocks_same_day: true }), "2x2 op één dag");
  assert.equal(blocksCell({ double_periods: 2 }), 2);
  assert.equal(blocksCell({ double_periods: 1, block_size: 3 }), "1x3");
  assert.equal(blocksCell({ double_periods: 1, block_size: 4, blocks_same_day: true }), "1x4");
  assert.equal(blocksCell({}), null);
  // Een paar blokken telt als één keer.
  assert.equal(looseUnits({ hours: 8, double_periods: 2, block_size: 4, blocks_same_day: true }), 1);
  assert.equal(looseUnits({ hours: 8, double_periods: 2, block_size: 4 }), 2);
  assert.equal(looseUnits({ hours: 5, double_periods: 2, blocks_same_day: true }), 2);

  const day: SchoolData = {
    ...school,
    lessons: [{ id: "verz", subject: "Verzorging", teacher_ids: [school.teachers[0].id], class_ids: [school.classes[0].id], hours: 8, room_type: "klas", double_periods: 2, block_size: 4, blocks_same_day: true }],
  };
  const room = school.rooms[0].id;
  const fullDay = Array.from({ length: 8 }, (_, period) => ({ lesson_id: "verz", day: 0, period, room_id: room }));
  // Maandag de hele dag: in orde, en voor de spreiding telt het paar als één keer.
  assert.deepEqual(findConflicts(day, fullDay).filter((c) => c.code === "blokuur"), []);
  assert.equal(scoreOf(day, fullDay).spread, 0);
  // Over twee dagen gespreid: dat is geen paar op één dag.
  const split = [...fullDay.slice(0, 4), ...fullDay.slice(4).map((p) => ({ ...p, day: 1 }))];
  const conflict = findConflicts(day, split).find((c) => c.code === "blokuur");
  assert.match(conflict?.message ?? "", /telkens twee op dezelfde dag/);
});

test("een blok van drie of vier dat niet als blok staat, wordt gemeld", () => {
  assert.deepEqual(findConflicts(school, placements), []);
  const tech = only("tech");
  const blockCodes = (roster: Placement[]) => findConflicts(tech, roster).filter((c) => c.code === "blokuur");
  // Drie uur na elkaar in één lokaal, vóór of na de middag: in orde.
  assert.equal(blockCodes([place("tech", 1, 0), place("tech", 1, 1), place("tech", 1, 2), place("tech", 1, 5)]).length, 0);
  assert.equal(blockCodes([place("tech", 1, 4), place("tech", 1, 5), place("tech", 1, 6), place("tech", 1, 0)]).length, 0);
  // Over de middag (na het 4de uur), met een gat, of in twee lokalen: geen blok.
  const overLunch = blockCodes([place("tech", 1, 2), place("tech", 1, 3), place("tech", 1, 4), place("tech", 1, 7)]);
  assert.equal(overLunch.length, 1);
  assert.match(overLunch[0].message, /een blok van 3 lesuren nodig: drie lesuren na elkaar in hetzelfde lokaal, niet over de middag/);
  assert.equal(blockCodes([place("tech", 1, 0), place("tech", 1, 1), place("tech", 1, 3), place("tech", 1, 5)]).length, 1);
  assert.equal(blockCodes([place("tech", 1, 0), place("tech", 1, 1), place("tech", 1, 2, "w1"), place("tech", 1, 5)]).length, 1);
  // Twee blokken van vier: één halve dag is niet genoeg.
  const prak = only("prak");
  const half = [0, 1, 2, 3].map((p) => place("prak", 0, p, "w1"));
  const loose = [place("prak", 1, 0, "w1"), place("prak", 1, 1, "w1"), place("prak", 1, 2, "w1"), place("prak", 2, 0, "w1")];
  const missing = findConflicts(prak, [...half, ...loose]).filter((c) => c.code === "blokuur");
  assert.equal(missing.length, 1);
  assert.match(missing[0].message, /2 blokken van 4 lesuren nodig: vier lesuren/);
});

test("een blok telt als één keer op een dag", () => {
  const tech = only("tech");
  // Blok van drie en het losse uur op een andere dag: niets te veel.
  let score = scoreOf(tech, [place("tech", 1, 0), place("tech", 1, 1), place("tech", 1, 2), place("tech", 2, 0)]);
  assert.deepEqual([score.spread, score.spread_heavy], [0, 0]);
  // Het losse uur op dezelfde dag: twee keer op een dag.
  score = scoreOf(tech, [place("tech", 1, 0), place("tech", 1, 1), place("tech", 1, 2), place("tech", 1, 3)]);
  assert.deepEqual([score.spread, score.spread_heavy], [1, 0]);
  // Geen blok (over de middag): elk uur telt los.
  score = scoreOf(tech, [place("tech", 1, 2), place("tech", 1, 3), place("tech", 1, 4), place("tech", 2, 0)]);
  assert.deepEqual([score.spread, score.spread_heavy], [2, 1]);
});

test("zelf plannen: één uur uit een blok van vier halen kan niet", () => {
  const source = placements.find((p) => p.lesson_id === "prak")!;
  let refused = 0;
  for (const check of checkAllMoves(school, placements, source).values()) {
    if (check.kind !== "kan_niet") {
      assert.deepEqual(findConflicts(school, check.move!.placements), []);
      continue;
    }
    if (check.reasons.some((r) => /blokken van 4 lesuren nodig/.test(r))) refused++;
  }
  assert.ok(refused > 0);
});

// Een eigen rooster voor de verplaatsingen: praktijk maandag- en woensdagvoormiddag, technologie
// dinsdag (blok van drie en een los uur na de middag), Nederlands maandagnamiddag.
const roster: Placement[] = [
  ...[0, 1, 2, 3].map((p) => place("prak", 0, p, "w1")),
  ...[0, 1, 2, 3].map((p) => place("prak", 2, p, "w1")),
  ...[0, 1, 2, 4].map((p) => place("tech", 1, p)),
  ...[4, 5, 6].map((p) => place("ned", 0, p)),
];
const at = (lesson_id: string, day: number, period: number) => roster.find((p) => p.lesson_id === lesson_id && p.day === day && p.period === period)!;
const periodsOf = (list: Placement[], lesson_id: string, day: number) =>
  list.filter((p) => p.lesson_id === lesson_id && p.day === day).map((p) => p.period).sort((a, b) => a - b);

test("zelf plannen: welke lesuren samen een blok vormen", () => {
  assert.deepEqual(findConflicts(school, roster), []);
  assert.deepEqual(blockOf(school, roster, at("prak", 0, 2)).map((p) => p.period), [0, 1, 2, 3]);
  assert.deepEqual(blockOf(school, roster, at("tech", 1, 1)).map((p) => p.period), [0, 1, 2]);
  // Het losse uur na de middag hoort niet bij het blok, en een les zonder blokken is altijd één lesuur.
  assert.deepEqual(blockOf(school, roster, at("tech", 1, 4)).map((p) => p.period), [4]);
  assert.deepEqual(blockOf(school, roster, at("ned", 0, 5)).map((p) => p.period), [5]);
});

test("zelf plannen: een heel blok verhuist naar een andere halve dag", () => {
  // Het tweede lesuur van het blok vastnemen en op dinsdag het 6de uur loslaten: het blok zou op 5 tot 8 staan.
  // Daar staat het losse uur technologie, en dat kan niet naar maandag: Bert is er dan niet.
  const clash = checkMove(school, roster, at("prak", 0, 1), { day: 1, period: 5 }, new Set(), undefined, true);
  assert.equal(clash.kind, "kan_niet");
  assert.match(clash.reasons.join(" "), /Technologie \(3A\) kan niet op ma het 1ste uur: Bert is dan niet beschikbaar/);
  // "Toch verplaatsen": de verplaatsing met de regel die ze breekt, ligt klaar.
  assert.ok(clash.forced, "een regelbreuk geeft een verplaatsing om toch door te voeren");
  assert.deepEqual(periodsOf(clash.forced!.placements, "prak", 1), [4, 5, 6, 7]);
  assert.ok(findConflicts(school, clash.forced!.placements).some((c) => /Bert is dan niet beschikbaar/.test(c.message)));
  // Met technologie helemaal in de voormiddag is de namiddag vrij en verhuist het blok.
  const free = [...roster.filter((p) => !(p.lesson_id === "tech" && p.period === 4)), place("tech", 1, 3)];
  const source = free.find((p) => p.lesson_id === "prak" && p.day === 0 && p.period === 1)!;
  const check = checkMove(school, free, source, { day: 1, period: 5 }, new Set(), undefined, true);
  assert.notEqual(check.kind, "kan_niet", check.reasons.join(" "));
  assert.match(check.reasons[0], /^Het blok staat dan op di van het 5de tot en met het 8ste uur\.$/);
  assert.deepEqual(periodsOf(check.move!.placements, "prak", 1), [4, 5, 6, 7]);
  assert.deepEqual(periodsOf(check.move!.placements, "prak", 0), []);
  assert.deepEqual(findConflicts(school, check.move!.placements), []);
  // Zonder "het hele blok" gaat alleen dat ene lesuur, en dat breekt het blok.
  assert.equal(checkMove(school, free, source, { day: 1, period: 5 }).kind, "kan_niet");
});

test("zelf plannen: een blok dat buiten de lesdag of op een gesloten lesuur valt, wordt geweigerd met uitleg", () => {
  const late = checkMove(school, roster, at("prak", 0, 0), { day: 1, period: 6 }, new Set(), undefined, true);
  assert.equal(late.kind, "kan_niet");
  assert.match(late.reasons[0], /Het blok van 4 lesuren past daar niet: het zou na het laatste lesuur eindigen\./);
  const early = checkMove(school, roster, at("prak", 0, 3), { day: 1, period: 1 }, new Set(), undefined, true);
  assert.match(early.reasons[0], /het zou voor het 1ste lesuur beginnen/);
  const shut = checkMove(school, roster, at("prak", 0, 0), { day: 2, period: 3 }, new Set(), undefined, true);
  assert.equal(shut.kind, "kan_niet");
  assert.match(shut.reasons[0], /Het blok van 4 lesuren past daar niet: op wo het 5de uur is er geen les\./);
  // Buiten de lesdag of op een gesloten lesuur kan het ook niet "toch".
  assert.equal(late.forced, undefined);
  assert.equal(early.forced, undefined);
  assert.equal(shut.forced, undefined);
});

test("overtreden regels: Roostr vindt de les die erbij hoort", () => {
  const clash = checkMove(school, roster, at("prak", 0, 1), { day: 1, period: 5 }, new Set(), undefined, true);
  const forced = clash.forced!.placements;
  const conflicts = findConflicts(school, forced);
  assert.ok(conflicts.length > 0);
  const moved = new Set(clash.forced!.moved);
  const at2 = conflictLessons(school, forced, conflicts, (p) => moved.has(p));
  const bert = conflicts.find((c) => /Bert is dan niet beschikbaar/.test(c.message))!;
  // Technologie moest wijken naar maandag, waar Bert er niet is: zonder die les is de melding weg.
  assert.equal(at2.get(bert.message)?.lesson_id, "tech");
  assert.equal(at2.get(bert.message)?.day, 0);
  // Zonder overtredingen is er niets te zoeken.
  assert.equal(conflictLessons(school, roster, []).size, 0);
});

test("zelf plannen: een blok wisselt met de lessen die in de weg staan", () => {
  // Praktijk van maandagvoormiddag naar maandagnamiddag: Nederlands (5de tot 7de uur) komt naar de voormiddag.
  const check = checkMove(school, roster, at("prak", 0, 0), { day: 0, period: 4 }, new Set(), undefined, true);
  assert.notEqual(check.kind, "kan_niet", check.reasons.join(" "));
  const after = check.move!.placements;
  assert.deepEqual(findConflicts(school, after), []);
  assert.deepEqual(periodsOf(after, "prak", 0), [4, 5, 6, 7]);
  assert.deepEqual(periodsOf(after, "ned", 0), [0, 1, 2]);
  assert.equal(check.move!.from.length, 4);
  assert.deepEqual(check.move!.from.map((p) => p.period), check.move!.moved.map((p) => p.period - 4));
  assert.ok(check.reasons.some((r) => /Wisselt van plaats met Nederlands \(3A\)/.test(r)), check.reasons.join(" "));
  // Staat één van die lessen vast, dan kan het niet.
  const pinned = checkMove(school, roster, at("prak", 0, 0), { day: 0, period: 4 }, new Set(["ned@0-5"]), undefined, true);
  assert.equal(pinned.kind, "kan_niet");
  assert.match(pinned.reasons[0], /staat daar vast/);
  assert.equal(pinned.forced, undefined, "een vastgezette les wordt nooit toch verdrongen");
});

test("zelf plannen: een blok één lesuur opschuiven", () => {
  // Technologie van 1-3 naar 2-4: het eerste lesuur vastnemen en op het tweede loslaten.
  const check = checkMove(school, roster, at("tech", 1, 0), { day: 1, period: 1 }, new Set(), undefined, true);
  assert.notEqual(check.kind, "kan_niet", check.reasons.join(" "));
  assert.deepEqual(periodsOf(check.move!.placements, "tech", 1), [1, 2, 3, 4]);
  assert.deepEqual(findConflicts(school, check.move!.placements), []);
  // Alle doelen in één keer: wat kan, levert een rooster zonder overtredingen op.
  let open = 0;
  for (const c of checkAllMoves(school, roster, at("prak", 2, 0), new Set(), true).values()) {
    if (!c.move) continue;
    open++;
    assert.deepEqual(findConflicts(school, c.move.placements), []);
    assert.equal(c.move.placements.length, roster.length);
  }
  assert.ok(open > 0);
});

test("zelf plannen: een blok dat verhuist, blijft in één lokaal dat vrij is", () => {
  // Een tweede klas heeft dinsdagnamiddag praktijk in Werkplaats 1.
  const busy: SchoolData = {
    ...school,
    teachers: [...school.teachers, { ...school.teachers[0], id: "dirk", name: "Dirk", unavailable: [] }],
    classes: [...school.classes, { ...school.classes[0], id: "3b", name: "3B" }],
    lessons: [...school.lessons, { ...lesson("prak"), id: "prak-b", teacher_ids: ["dirk"], class_ids: ["3b"], hours: 4, double_periods: 1 }],
  };
  const withB = [...roster.filter((p) => !(p.lesson_id === "tech" && p.period === 4)), place("tech", 1, 3), ...[4, 5, 6, 7].map((p) => place("prak-b", 1, p, "w1"))];
  assert.deepEqual(findConflicts(busy, withB), []);
  const source = withB.find((p) => p.lesson_id === "prak" && p.day === 0 && p.period === 0)!;
  const check = checkMove(busy, withB, source, { day: 1, period: 4 }, new Set(), undefined, true);
  assert.notEqual(check.kind, "kan_niet", check.reasons.join(" "));
  assert.deepEqual(check.move!.moved.map((p) => p.room_id), ["w2", "w2", "w2", "w2"]);
});

const empty = (): SchoolData => ({
  grid: { days: ["Maandag", "Dinsdag", "Woensdag"], periods: ["1", "2", "3", "4", "5", "6", "7", "8"], closed: [], lunch_after: 3 },
  teachers: [],
  classes: [],
  rooms: [],
  lessons: [],
});

test("lesopdrachten inlezen met blokken van drie en vier", () => {
  const rows = parseTable(
    [
      "Vak\tLeerkracht\tKlas\tUren\tBlokuren\tLesuren per blok",
      "Praktijk\tAn\t3A\t8\t2x4\t",
      "Technologie\tBert\t3A\t4\t1\t3",
      "LO\tCas\t3A\t2\t1\t",
      "Nederlands\tCas\t3A\t3\t\t",
      "Frans\tDirk\t3A\t3\t3x3\t",
      "Engels\tDirk\t3A\t2\tveel\t",
      "Wiskunde\tDirk\t3A\t4\t1\t7",
    ].join("\n"),
  );
  const { mapping, hasHeader } = guessMapping(rows, "lesopdrachten");
  assert.equal(mapping.blokuren, 4);
  assert.equal(mapping.bloklengte, 5);
  const result = applyImport(empty(), "lesopdrachten", rows, mapping, hasHeader);
  assert.equal(result.added, 7);
  const got = result.data.lessons.map((l) => [l.subject, l.double_periods ?? 0, l.block_size ?? 2]);
  assert.deepEqual(got, [
    ["Praktijk", 2, 4],
    ["Technologie", 1, 3],
    ["LO", 1, 2],
    ["Nederlands", 0, 2],
    // Drie blokken van drie passen niet in drie uur: het worden er zoveel als er passen.
    ["Frans", 1, 3],
    ["Engels", 0, 2],
    ["Wiskunde", 1, 2],
  ]);
  assert.ok(result.warnings.some((w) => /"veel" niet begrepen/.test(w.reason)));
  assert.ok(result.warnings.some((w) => /2, 3 of 4 lesuren/.test(w.reason)));
  assert.ok(parseSchoolData(result.data).ok, "geïmporteerde gegevens zijn geldig");
});

test("de werkmap bewaart de lengte van een blok en leest ze weer in", () => {
  const sheets = schoolSheets(school);
  const text = (name: string) => sheets.find((s) => s.name === name)!.rows.map((row) => row.map((c) => (c && typeof c === "object" ? c.value : c)));
  const header = text("Lesopdrachten")[0];
  const blocks = text("Lesopdrachten")
    .slice(1)
    .map((row) => [row[0], row[header.indexOf("Blokuren")]]);
  assert.deepEqual(blocks, [
    ["Praktijk", "2x4"],
    ["Technologie", "1x3"],
    ["Nederlands", null],
  ]);
  const plan = planWorkbook(sheets.map((s) => ({ name: s.name, rows: text(s.name).map((row) => row.map((c) => (c == null ? "" : String(c)))) })));
  const again = applyWorkbook({ ...empty(), grid: school.grid }, plan).data;
  assert.deepEqual(
    again.lessons.map((l) => [l.subject, l.hours, l.double_periods ?? 0, l.block_size ?? 2]),
    school.lessons.map((l) => [l.subject, l.hours, l.double_periods ?? 0, l.block_size ?? 2]),
  );
});

test("meer blokken dan er in de uren passen, worden geweigerd", () => {
  const bad = { ...school, lessons: school.lessons.map((l) => (l.id === "tech" ? { ...l, double_periods: 2 } : l)) };
  const parsed = parseSchoolData(bad);
  assert.ok(!parsed.ok);
  assert.match(parsed.error, /daar passen geen 2 blokken van 3 lesuren in/);
  const size = { ...school, lessons: school.lessons.map((l) => (l.id === "tech" ? { ...l, block_size: 5 } : l)) };
  assert.ok(!parseSchoolData(size).ok);
});
