import assert from "node:assert/strict";
import { test } from "node:test";
import { applyImport, guessMapping, isNotStaff, normalizeRoomType, parseTable, parseYes } from "./import";
import { parseSchoolData, type SchoolData } from "./school-schema";
import type { SchoolClass, Teacher } from "./types";
import { cycleAvailability, cycleClassSlot, availabilityOf, removeClass, removeTeacher, setDays, setPeriods } from "./school-edit";

const empty = (): SchoolData => ({
  grid: { days: ["Maandag", "Dinsdag", "Woensdag"], periods: ["1", "2", "3", "4"], closed: [{ day: 2, period: 3 }] },
  teachers: [],
  classes: [],
  rooms: [],
  lessons: [],
});

test("geplakte Excel-cellen (tabs) worden rijen en cellen", () => {
  const rows = parseTable("Vak\tLkr\tKlas\tUren\nWiskunde\tPeeters\t1A\t4\n\nFrans\tJacobs\t1A\t3\n");
  assert.deepEqual(rows, [
    ["Vak", "Lkr", "Klas", "Uren"],
    ["Wiskunde", "Peeters", "1A", "4"],
    ["Frans", "Jacobs", "1A", "3"],
  ]);
});

test("CSV met puntkomma's en aanhalingstekens", () => {
  const rows = parseTable('naam;soort;plaatsen\r\n"Labo; chemie";labo;24\r\n"Zaal ""Rood""";klas;30');
  assert.deepEqual(rows[1], ["Labo; chemie", "labo", "24"]);
  assert.deepEqual(rows[2], ['Zaal "Rood"', "klas", "30"]);
});

test("kolommen worden herkend, ook met afkortingen en in een andere volgorde", () => {
  const rows = parseTable("Klas\tDocent\tUren per week\tVak\nx\ty\t2\tz");
  const { mapping, hasHeader } = guessMapping(rows, "lesopdrachten");
  assert.ok(hasHeader);
  assert.deepEqual([mapping.klas, mapping.leerkracht, mapping.uren, mapping.vak], [0, 1, 2, 3]);
  assert.equal(mapping.cluster, null);
});

test("zonder kopregel geldt de standaardvolgorde", () => {
  const { mapping, hasHeader } = guessMapping(parseTable("Wiskunde\tPeeters\t1A\t4"), "lesopdrachten");
  assert.ok(!hasHeader);
  assert.deepEqual([mapping.vak, mapping.leerkracht, mapping.klas, mapping.uren], [0, 1, 2, 3]);
});

test("lesopdrachten importeren maakt leerkrachten en klassen aan en verdubbelt ze niet", () => {
  const rows = parseTable(
    "Vak\tLeerkracht\tKlas\tUren\tLokaal\n" +
      "Wiskunde\tPeeters\t1A\t4\t\n" +
      "Wiskunde\tpeeters\t1B\t4\t\n" +
      "LO\tWillems\t1A + 1B\t2\tSporthal\n" +
      "Frans\t\t1A\t3\t\n" +
      "Engels\tMaes\t1A\tveel\t\n",
  );
  const { mapping, hasHeader } = guessMapping(rows, "lesopdrachten");
  const result = applyImport(empty(), "lesopdrachten", rows, mapping, hasHeader);
  assert.equal(result.added, 4);
  assert.deepEqual(result.created, { leerkrachten: 2, klassen: 2 });
  assert.deepEqual(
    result.skipped.map((s) => s.row),
    [6],
  );
  // Frans heeft nog geen leerkracht: de les komt mee, met een waarschuwing.
  assert.deepEqual(result.warnings, [{ row: 5, reason: "nog geen leerkracht, kies er later een" }]);
  assert.deepEqual(result.data.lessons[3].teacher_ids, []);
  const lo = result.data.lessons[2];
  assert.equal(lo.room_type, "sport");
  assert.equal(lo.class_ids.length, 2);
  assert.equal(result.data.lessons[0].teacher_ids[0], result.data.lessons[1].teacher_ids[0]);
  assert.ok(parseSchoolData(result.data).ok, "geïmporteerde gegevens zijn geldig");
});

test("niet op dag: dagen worden herkend, een onbekende dag of alle dagen geeft een waarschuwing", () => {
  const rows = parseTable(
    "Vak\tLeerkracht\tKlas\tUren\tNiet op dag\n" +
      "LO\tWillems\t1A\t2\tma, woensdag\n" +
      "Zwemmen\tWillems\t1A\t1\tzondag\n" +
      "Frans\tMaes\t1A\t2\tma en di en wo\n" +
      "Engels\tMaes\t1A\t2\tgeen\n",
  );
  const { mapping, hasHeader } = guessMapping(rows, "lesopdrachten");
  const result = applyImport(empty(), "lesopdrachten", rows, mapping, hasHeader);
  assert.equal(result.added, 4);
  assert.deepEqual(result.data.lessons.map((l) => l.not_days ?? null), [[0, 2], null, null, null]);
  assert.equal(result.warnings.length, 2, result.warnings.map((w) => w.reason).join(" | "));
  assert.ok(result.warnings.some((w) => /zondag.*geen lesdag/.test(w.reason)));
  assert.ok(result.warnings.some((w) => /alle dagen/.test(w.reason)));
});

test("aparte dag: de groepsnaam wordt ingelezen, geen of een streepje laat hem leeg", () => {
  const rows = parseTable("Vak\tLeerkracht\tKlas\tUren\tAparte dag\nLO\tWillems\t1A\t2\tsport\nZwemmen\tWillems\t1A\t1\t Sport \nFrans\tMaes\t1A\t2\tgeen\nEngels\tMaes\t1A\t2\t-\n");
  const { mapping, hasHeader } = guessMapping(rows, "lesopdrachten");
  const result = applyImport(empty(), "lesopdrachten", rows, mapping, hasHeader);
  assert.deepEqual(result.data.lessons.map((l) => l.day_group ?? null), ["sport", "Sport", null, null]);
});

test("bestaande namen worden overgeslagen bij leerkrachten, klassen en lokalen", () => {
  let data = applyImport(empty(), "lokalen", parseTable("Naam;Type;Capaciteit\nA101;;28\nLabo 1;Laboratorium;24"), { naam: 0, soort: 1, plaatsen: 2 }, true).data;
  assert.deepEqual(data.rooms.map((r) => [r.name, r.type, r.capacity]), [["A101", "klas", 28], ["Labo 1", "labo", 24]]);
  const again = applyImport(data, "lokalen", parseTable("a101"), { naam: 0, soort: null, plaatsen: null }, false);
  assert.equal(again.added, 0);
  assert.equal(again.skipped.length, 1);
  data = applyImport(data, "klassen", parseTable("1A\t24\n1B\t"), { naam: 0, aantal: 1 }, false).data;
  assert.deepEqual(data.classes.map((c) => c.size), [24, 20]);
});

test("soorten lokalen worden genormaliseerd", () => {
  assert.equal(normalizeRoomType("Turnzaal"), "sport");
  assert.equal(normalizeRoomType("PC"), "computer");
  assert.equal(normalizeRoomType(""), "klas");
  assert.equal(normalizeRoomType("Keuken"), "keuken");
});

test("een klas verwijderen ruimt haar lesopdrachten mee op, een leerkracht verwijderen laat ze staan", () => {
  const rows = parseTable("Wiskunde\tPeeters\t1A\t4\nLO\tWillems\t1A+1B\t2");
  let { data } = applyImport(empty(), "lesopdrachten", rows, guessMapping(rows, "lesopdrachten").mapping, false);
  const klas1a = data.classes[0].id;
  data = removeClass(data, klas1a);
  assert.deepEqual(data.lessons.map((l) => l.subject), ["LO"]);
  assert.equal(data.lessons[0].class_ids.length, 1);
  data = removeTeacher(data, data.lessons[0].teacher_ids[0]);
  assert.deepEqual(data.lessons.map((l) => [l.subject, l.teacher_ids]), [["LO", []]]);
  assert.ok(parseSchoolData(data).ok);
});

test("dagen en lesuren aanpassen verhuist of schrapt de slots", () => {
  let data = empty();
  data.teachers.push({ id: "t", name: "An", unavailable: [{ day: 0, period: 0 }, { day: 1, period: 3 }], wishes: [{ slot: { day: 2, period: 1 }, weight: 3 }] });
  data.classes.push({ id: "k", name: "1A", size: 20, unavailable: [{ day: 0, period: 1 }], wishes: [{ slot: { day: 2, period: 3 }, weight: 3 }] });
  data.rooms.push({ id: "r", name: "Sporthal", type: "sport", capacity: 30, unavailable: [{ day: 1, period: 0 }, { day: 0, period: 2 }] });
  data.lessons.push({ id: "l", subject: "LO", teacher_ids: ["t"], class_ids: ["k"], hours: 2, room_type: "sport", not_days: [0, 2], not_periods: [0, 3] });
  data = setDays(data, ["Dinsdag", "Woensdag", "Donderdag"]);
  assert.deepEqual(data.teachers[0].unavailable, [{ day: 0, period: 3 }]);
  assert.deepEqual(data.teachers[0].wishes[0].slot, { day: 1, period: 1 });
  assert.deepEqual(data.grid.closed, [{ day: 1, period: 3 }]);
  assert.deepEqual(data.classes[0].unavailable, []);
  assert.deepEqual(data.classes[0].wishes?.map((w) => w.slot), [{ day: 1, period: 3 }]);
  assert.deepEqual(data.rooms[0].unavailable, [{ day: 0, period: 0 }]);
  assert.deepEqual(data.lessons[0].not_days, [1], "maandag valt weg, woensdag is nu de tweede dag");
  data = setPeriods(data, ["1", "2", "3"]);
  assert.deepEqual(data.teachers[0].unavailable, []);
  assert.deepEqual(data.grid.closed, []);
  assert.deepEqual(data.classes[0].wishes, []);
  assert.deepEqual(data.lessons[0].not_periods, [0]);
  assert.ok(parseSchoolData(data).ok);
});

test("beschikbaarheid wisselt vrij, niet, liever niet, vrij", () => {
  let t: Teacher = { id: "t", name: "An", unavailable: [], wishes: [] };
  const slot = { day: 0, period: 1 };
  t = cycleAvailability(t, slot);
  assert.equal(availabilityOf(t, slot), "niet");
  t = cycleAvailability(t, slot);
  assert.equal(availabilityOf(t, slot), "liever_niet");
  t = cycleAvailability(t, slot);
  assert.equal(availabilityOf(t, slot), "vrij");
});

test("een lesuur van een klas wisselt: op school, niet op school, liever geen les, op school", () => {
  let c: SchoolClass = { id: "k", name: "1A", size: 20 };
  const slot = { day: 0, period: 7 };
  c = cycleClassSlot(c, slot);
  assert.deepEqual([c.unavailable, c.wishes], [[slot], []]);
  c = cycleClassSlot(c, slot);
  assert.deepEqual([c.unavailable, c.wishes], [[], [{ slot, weight: 3 }]]);
  c = cycleClassSlot(c, slot);
  assert.deepEqual([c.unavailable, c.wishes], [[], []]);
});

test("ongeldige gegevens worden geweigerd met een leesbare melding", () => {
  const data = empty();
  data.classes.push({ id: "k", name: "1A", size: 20 });
  data.lessons.push({ id: "l", subject: "Wiskunde", teacher_ids: ["bestaat-niet"], class_ids: ["k"], hours: 4, room_type: "klas" });
  const result = parseSchoolData(data);
  assert.ok(!result.ok);
  assert.match(result.error, /leerkracht die niet bestaat/);
  const noName = empty();
  noName.teachers.push({ id: "t", name: "  ", unavailable: [], wishes: [] });
  const r2 = parseSchoolData(noName);
  assert.ok(!r2.ok && /Leerkrachten, rij 1/.test(r2.error), JSON.stringify(r2));
  const outside = empty();
  outside.grid.closed.push({ day: 5, period: 0 });
  assert.ok(!parseSchoolData(outside).ok);
});

test("leerkrachten met hun opdracht: de kolom wordt herkend en een onzinnig getal weggelaten", () => {
  const rows = parseTable("Naam\tOpdracht\nPeeters\t20\nJanssens\t\nMaes\t200");
  const { mapping, hasHeader } = guessMapping(rows, "leerkrachten");
  const result = applyImport(empty(), "leerkrachten", rows, mapping, hasHeader);
  assert.deepEqual(result.data.teachers.map((t) => [t.name, t.target_hours ?? null]), [["Peeters", 20], ["Janssens", null], ["Maes", null]]);
  assert.ok(parseSchoolData(result.data).ok);
});

test("klassen importeren met hun klastitularis", () => {
  let data: SchoolData = { grid: { days: ["Ma"], periods: ["1"], closed: [] }, teachers: [], classes: [], rooms: [], lessons: [] };
  data = applyImport(data, "leerkrachten", parseTable("Mevr. Claes"), { naam: 0 }, false).data;
  const table = parseTable("Klas\tLeerlingen\tKlastitularis\n1A\t12\tmevr. claes\n2B\t10\tDhr. Onbekend");
  const { mapping, hasHeader } = guessMapping(table, "klassen");
  assert.equal(mapping.titularis, 2);
  const result = applyImport(data, "klassen", table, mapping, hasHeader);
  const claes = result.data.teachers[0];
  assert.equal(result.data.classes[0].titular_id, claes.id);
  assert.equal(result.data.classes[1].titular_id, undefined);
  assert.match(result.warnings.map((w) => w.reason).join(" "), /Dhr\. Onbekend/);
  assert.ok(parseSchoolData(result.data).ok);
  // Een leerkracht verwijderen haalt haar weg als klastitularis.
  const without = removeTeacher(result.data, claes.id);
  assert.equal(without.classes[0].titular_id, null);
});

test("klassen importeren met busvervoer", () => {
  assert.ok(parseYes(" Ja ") && parseYes("x") && parseYes("1"));
  assert.ok(!parseYes("") && !parseYes("nee") && !parseYes("0"));
  const data: SchoolData = { grid: { days: ["Ma"], periods: ["1"], closed: [] }, teachers: [], classes: [], rooms: [], lessons: [] };
  const table = parseTable("Klas\tBusvervoer\n1A\tja\n2B\tnee\n3C\t");
  const { mapping, hasHeader } = guessMapping(table, "klassen");
  assert.equal(mapping.bus, 1);
  const result = applyImport(data, "klassen", table, mapping, hasHeader);
  assert.deepEqual(result.data.classes.map((c) => c.full_days ?? false), [true, false, false]);
  assert.ok(parseSchoolData(result.data).ok);
});

test("een gebruikerslijst met voornaam en naam apart: alleen het personeel, met de volledige naam", () => {
  // Zoals een export van gebruikers uit een schoolplatform: ook leerlingen en ouders, en kolommen die Roostr niet kent.
  const rows = parseTable(
    [
      "Gebruikersnaam;Naam;Voornaam;Basisrol;Internnummer",
      "an.peeters;Peeters;An;Leerkracht;101",
      "jan.claes;Claes;Jan;Leerling;102",
      "mia.claes;Claes;Mia;Ouder;103",
      "els.wouters;Wouters;Els;Opvoeder;104",
      "tom.maes;Maes;Tom;leerling;105",
    ].join("\n"),
  );
  const { mapping, hasHeader } = guessMapping(rows, "leerkrachten");
  assert.equal(hasHeader, true);
  assert.equal(mapping.naam, 1);
  assert.equal(mapping.voornaam, 2);
  assert.equal(mapping.functie, 3);
  const result = applyImport(empty(), "leerkrachten", rows, mapping, hasHeader);
  assert.deepEqual(
    result.data.teachers.map((t) => [t.name, t.role ?? null]),
    [
      ["An Peeters", null],
      ["Els Wouters", "begeleider"],
    ],
  );
  assert.deepEqual(result.warnings, [{ row: 3, reason: "3 rijen met de rol leerling of ouder niet ingelezen (alleen personeel)" }]);
  assert.equal(result.skipped.length, 0);
});

test("zonder kopregel blijft de volgorde van de kolommen bij leerkrachten dezelfde", () => {
  const { mapping, hasHeader } = guessMapping([["Mevr. Peeters", "6", "4"]], "leerkrachten");
  assert.equal(hasHeader, false);
  assert.equal(mapping.naam, 0);
  assert.equal(mapping.max, 1);
  assert.equal(mapping.dagen, 2);
  assert.equal(mapping.voornaam, null);
});

test("wie geen personeel is", () => {
  for (const role of ["Leerling", "leerlingen", "Ouder", "ouders", "Leerling (secundair)"]) assert.ok(isNotStaff(role), role);
  for (const role of ["", "Leerkracht", "Opvoeder", "Directie", "Kinesitherapeut", "Leerlingenbegeleider"]) assert.ok(!isNotStaff(role), role);
});
