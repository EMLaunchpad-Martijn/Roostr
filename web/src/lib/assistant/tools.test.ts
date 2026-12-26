import assert from "node:assert/strict";
import { test } from "node:test";
import cases from "../fixtures/solver-parity.json";
import { findConflicts, slotName } from "../schedule-check";
import { parseSchoolData, type SchoolData } from "../school-schema";
import type { Placement } from "../types";
import { applyDataProposal, describeProposal, isDataProposal } from "./proposals";
import { checkMoveTool, failedRun, findSlots, listLessons, overview, propose, quality, viewTimetable, type AssistantContext } from "./tools";

const demo = (cases as unknown as { school: SchoolData; placements: Placement[] }[])[0];
const ctx: AssistantContext = { schoolName: "Demoschool", school: demo.school, placements: demo.placements, pins: [] };
const noRoster: AssistantContext = { ...ctx, placements: null };

// Waar een les van 1A in het voorbeeldrooster staat, zodat de tests niet afhangen van één bepaald rooster.
const dayNames = demo.school.grid.days.map((d) => d.toLowerCase());
function where(subject: string) {
  const lesson = demo.school.lessons.find((l) => l.subject === subject && l.class_ids.includes("1a"))!;
  const placed = demo.placements.filter((p) => p.lesson_id === lesson.id).sort((a, b) => a.day - b.day || a.period - b.period);
  const [first] = placed;
  return { lesson, placed, dag: dayNames[first.day], lesuur: first.period + 1, naam: slotName(demo.school.grid, first.day, first.period) };
}
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

test("de stand van zaken noemt de school, de namen en de score", () => {
  const text = overview(ctx);
  assert.match(text, /School: Demoschool\./);
  assert.match(text, /Klassen \(4\): 1A, 1B, 2A, 2B\./);
  assert.match(text, /Mevr\. Peeters \(\d+ u\)/);
  assert.match(text, /middagpauze na lesuur 4/);
  assert.match(text, /0 strafpunten/);
  assert.match(text, /Geen overtreden harde regels\./);
  assert.match(overview(noRoster), /nog geen rooster/);
  assert.doesNotMatch(text, /peeters[^)]/, "geen interne codes");
});

test("een rooster bekijken per klas, leerkracht en lokaal", () => {
  const klas = viewTimetable(ctx, { soort: "klas", naam: "1a" });
  assert.match(klas, /^Rooster van 1A/);
  const lo = where("LO");
  const loDay = klas.split("\n").find((line) => line.toLowerCase().startsWith(`${lo.dag}:`))!;
  assert.match(loDay, new RegExp(`${lo.lesuur} LO \\(Dhr\\. Willems, Sporthal\\); ${lo.lesuur + 1} LO`), "het blokuur LO staat na elkaar");
  assert.match(klas, /\d Latijn \(Mevr\. Mertens, A\d+\) \/ STEM/, "clusterlessen staan samen");
  assert.match(klas, /Woensdag: .*4 [^;]+$/m, "gesloten lesuren staan er niet bij");

  const leerkracht = viewTimetable(ctx, { soort: "leerkracht", naam: "peeters" });
  assert.match(leerkracht, /^Rooster van Mevr\. Peeters/);
  assert.match(leerkracht, /Liever geen les: ma 8, di 8, do 8, vr 8\./);
  assert.match(leerkracht, /\d vrij/);

  assert.match(viewTimetable(ctx, { soort: "lokaal", naam: "sporthal" }), new RegExp(`${lo.lesuur} LO \\(Dhr\\. Willems, 1A\\)`));
  assert.match(viewTimetable(noRoster, { soort: "klas", naam: "1A" }), /nog geen rooster/);
});

test("onbekende en dubbelzinnige namen geven uitleg in plaats van een gok", () => {
  assert.match(viewTimetable(ctx, { soort: "klas", naam: "3C" }), /Er is geen klas "3C"\. Bestaande namen: 1A, 1B, 2A, 2B\./);
  assert.match(viewTimetable(ctx, { soort: "leerkracht", naam: "m" }), /past bij meerdere/);
  assert.match(checkMoveTool(ctx, { vak: "Wiskunde", klas: "1A", van_dag: "zaterdag", van_lesuur: 1, naar_dag: "maandag", naar_lesuur: 1 }), /geen lesdag/);
  // Op de plek van LO staat geen Wiskunde.
  const lo = where("LO");
  assert.match(
    checkMoveTool(ctx, { vak: "Wiskunde", klas: "1A", van_dag: lo.dag, van_lesuur: lo.lesuur, naar_dag: "dinsdag", naar_lesuur: 1 }),
    new RegExp(`staat niet op ${escape(lo.naam)}\\. Die les staat op: `),
  );
  assert.match(checkMoveTool(ctx, { vak: "Chinees", klas: "1A", van_dag: "maandag", van_lesuur: 1, naar_dag: "dinsdag", naar_lesuur: 1 }), /heeft geen les "Chinees"\. Vakken van 1A: /);
});

test("lesopdrachten en kwaliteit", () => {
  const lessons = listLessons(ctx, { klas: "1A" });
  assert.match(lessons, /LO.*2 u per week, Dhr\. Willems, lokaal van soort sport, 1 blokuur/);
  assert.equal(listLessons(ctx, { leerkracht: "Willems" }).split("\n").length >= 2, true);
  const q = quality(ctx);
  assert.match(q, /Leerkrachten:\nMevr\. Peeters: \d+ lesuren op \d dagen, 0 springuren/);
  assert.match(q, /Lokalen:\n[\s\S]*Sporthal: \d+ van \d+ lesuren bezet/);
});

test("een verplaatsing nakijken en vrije plekken zoeken", () => {
  // Woensdagnamiddag is er geen les: daar kan Muziek van 1A niet heen.
  const muziek = where("Muziek");
  const blocked = checkMoveTool(ctx, { vak: "Muziek", klas: "1A", van_dag: muziek.dag, van_lesuur: muziek.lesuur, naar_dag: "woensdag", naar_lesuur: 6 });
  assert.match(blocked, /Kan niet\./);
  const slots = findSlots(ctx, { vak: "Muziek", klas: "1A", van_dag: muziek.dag.slice(0, 2), van_lesuur: muziek.lesuur });
  assert.match(slots, new RegExp(`staat nu op ${escape(muziek.naam)}`));
  assert.match(slots, /Mogelijke lesuren, de beste eerst \(\d+ in totaal\):\n\w+ het \d\w+ uur: Kan/);
});

test("een voorstel voor beschikbaarheid: klaargezet, beschreven en toepasbaar", () => {
  const { text, proposal } = propose(ctx, { soort: "leerkracht_niet_beschikbaar", uitleg: "Ze volgt een opleiding.", leerkracht: "Peeters", dag: "vrijdag", lesuren: [5, 6, 7, 8] }, "v1");
  assert.ok(proposal && proposal.kind === "niet_beschikbaar");
  assert.match(text, /Voorstel klaargezet.*nog niet toegepast/);
  assert.equal(describeProposal(ctx.school, proposal), "Mevr. Peeters is niet beschikbaar op vrijdag lesuur 5, 6, 7, 8.");
  assert.equal(isDataProposal(proposal), true);

  const next = applyDataProposal(ctx.school, proposal);
  const peeters = next.teachers.find((t) => t.id === "peeters")!;
  assert.deepEqual(peeters.unavailable, [4, 5, 6, 7].map((period) => ({ day: 4, period })));
  assert.equal(peeters.wishes.some((w) => w.slot.day === 4), false, "de wens op dat lesuur vervalt");
  assert.equal(parseSchoolData(next).ok, true, "de gegevens blijven geldig");
  assert.equal(ctx.school.teachers.find((t) => t.id === "peeters")!.unavailable.length, 0, "het origineel blijft ongemoeid");

  // De hele dag, en gesloten lesuren tellen niet mee.
  const day = propose(ctx, { soort: "leerkracht_liever_niet", uitleg: "", leerkracht: "Maes", dag: "woensdag", gewicht: 99 }, "v2").proposal;
  assert.ok(day && day.kind === "wens");
  assert.equal(day.slots.length, 4);
  assert.equal(day.weight, 10);
  assert.equal(parseSchoolData(applyDataProposal(ctx.school, day)).ok, true);
});

test("voorstel: een klas liever geen les op een lesuur", () => {
  const p = propose(ctx, { soort: "klas_liever_niet", uitleg: "", klas: "1A", dag: "maandag", lesuren: [8] }, "k1").proposal;
  assert.ok(p && p.kind === "klas_wens");
  assert.equal(describeProposal(ctx.school, p), "Klas 1A heeft liever geen les op maandag lesuur 8.");
  const next = applyDataProposal(ctx.school, p);
  const klas = next.classes.find((c) => c.name === "1A")!;
  assert.deepEqual(klas.wishes, [{ slot: { day: 0, period: 7 }, weight: 3 }]);
  assert.equal(parseSchoolData(next).ok, true);
  assert.match(propose(ctx, { soort: "klas_liever_niet", uitleg: "", dag: "maandag" }, "k2").text, /ontbreekt: de klas/);
});

test("voorstel: een les nooit op bepaalde lesuren", () => {
  const p = propose(ctx, { soort: "les_niet_op", uitleg: "", vak: "Wiskunde", klas: "1A", lesuren: [6, 5] }, "n1").proposal;
  assert.ok(p && p.kind === "les_niet_op");
  assert.deepEqual(p.periods, [4, 5]);
  assert.match(describeProposal(ctx.school, p), /nooit op lesuur 5 en 6/);
  const next = applyDataProposal(ctx.school, p);
  assert.deepEqual(next.lessons.find((l) => l.id === p.lessonId)!.not_periods, [4, 5]);
  assert.equal(parseSchoolData(next).ok, true);
  const off = propose(ctx, { soort: "les_niet_op", uitleg: "", vak: "Wiskunde", klas: "1A", lesuren: [] }, "n2").proposal!;
  assert.equal(applyDataProposal(next, off).lessons.find((l) => l.id === p.lessonId)!.not_periods, undefined);
  assert.match(propose(ctx, { soort: "les_niet_op", uitleg: "", vak: "Wiskunde", klas: "1A", lesuren: [1, 2, 3, 4, 5, 6, 7, 8] }, "n3").text, /geen enkel lesuur/);
});

test("voorstel: een les nooit op bepaalde dagen", () => {
  const p = propose(ctx, { soort: "les_niet_op_dag", uitleg: "", vak: "Wiskunde", klas: "1A", dagen: ["woensdag", "maandag"] }, "d1").proposal;
  assert.ok(p && p.kind === "les_niet_op_dag");
  assert.deepEqual(p.days, [0, 2]);
  assert.match(describeProposal(ctx.school, p), /nooit op maandag en woensdag/);
  const next = applyDataProposal(ctx.school, p);
  assert.deepEqual(next.lessons.find((l) => l.id === p.lessonId)!.not_days, [0, 2]);
  assert.equal(parseSchoolData(next).ok, true);
  const off = propose(ctx, { soort: "les_niet_op_dag", uitleg: "", vak: "Wiskunde", klas: "1A", dagen: [] }, "d2").proposal!;
  assert.equal(applyDataProposal(next, off).lessons.find((l) => l.id === p.lessonId)!.not_days, undefined);
  assert.match(propose(ctx, { soort: "les_niet_op_dag", uitleg: "", vak: "Wiskunde", klas: "1A", dagen: ctx.school.grid.days }, "d3").text, /geen enkele dag/);
  assert.match(propose(ctx, { soort: "les_niet_op_dag", uitleg: "", vak: "Wiskunde", klas: "1A" }, "d4").text, /ontbreekt: de dagen/);
});

test("voorstel: een les op een aparte dag", () => {
  const p = propose(ctx, { soort: "les_aparte_dag", uitleg: "", vak: "Wiskunde", klas: "1A", groep: " sport " }, "g1").proposal;
  assert.ok(p && p.kind === "les_aparte_dag");
  assert.equal(p.group, "sport");
  assert.match(describeProposal(ctx.school, p), /aparte dag \(groep "sport"\)/);
  const next = applyDataProposal(ctx.school, p);
  assert.equal(next.lessons.find((l) => l.id === p.lessonId)!.day_group, "sport");
  assert.equal(parseSchoolData(next).ok, true);
  const off = propose({ ...ctx, school: next }, { soort: "les_aparte_dag", uitleg: "", vak: "Wiskunde", klas: "1A", groep: null }, "g2").proposal!;
  assert.equal(applyDataProposal(next, off).lessons.find((l) => l.id === p.lessonId)!.day_group, null);
  assert.match(propose({ ...ctx, school: next }, { soort: "les_aparte_dag", uitleg: "", vak: "Wiskunde", klas: "1A", groep: "sport" }, "g3").text, /staat al in de groep/);
  assert.match(propose(ctx, { soort: "les_aparte_dag", uitleg: "", vak: "Wiskunde", klas: "1A" }, "g4").text, /ontbreekt: de naam van de groep/);
});

test("voorstel: een klastitularis kiezen en weghalen", () => {
  const p = propose(ctx, { soort: "klas_titularis", uitleg: "", klas: "1A", leerkracht: "Mevr. Peeters" }, "t1").proposal;
  assert.ok(p && p.kind === "klas_titularis");
  assert.match(describeProposal(ctx.school, p), /Klas 1A: Mevr\. Peeters wordt klastitularis/);
  const next = applyDataProposal(ctx.school, p);
  const peeters = ctx.school.teachers.find((t) => t.name === "Mevr. Peeters")!;
  assert.equal(next.classes.find((c) => c.name === "1A")!.titular_id, peeters.id);
  assert.equal(parseSchoolData(next).ok, true);
  assert.match(propose({ ...ctx, school: next }, { soort: "klas_titularis", uitleg: "", klas: "1A", leerkracht: "Mevr. Peeters" }, "t2").text, /al zo/);
  const off = propose({ ...ctx, school: next }, { soort: "klas_titularis", uitleg: "", klas: "1A", leerkracht: null }, "t3").proposal!;
  assert.match(describeProposal(next, off), /geen klastitularis meer/);
  assert.equal(applyDataProposal(next, off).classes.find((c) => c.name === "1A")!.titular_id, null);
  assert.match(propose(ctx, { soort: "klas_titularis", uitleg: "", klas: "1A" }, "t4").text, /ontbreekt: de leerkracht/);
});

test("voorstel: busvervoer voor een klas", () => {
  const p = propose(ctx, { soort: "klas_busvervoer", uitleg: "", klas: "1A", aan: true }, "b1").proposal;
  assert.ok(p && p.kind === "klas_busvervoer");
  assert.match(describeProposal(ctx.school, p), /Klas 1A: komt met de bus/);
  const next = applyDataProposal(ctx.school, p);
  assert.equal(next.classes.find((c) => c.name === "1A")!.full_days, true);
  assert.equal(parseSchoolData(next).ok, true);
  assert.match(viewTimetable({ ...ctx, school: next }, { soort: "klas", naam: "1A" }), /Busvervoer: elke dag les/);
  assert.match(propose({ ...ctx, school: next }, { soort: "klas_busvervoer", uitleg: "", klas: "1A", aan: true }, "b2").text, /al zo/);
  const off = propose({ ...ctx, school: next }, { soort: "klas_busvervoer", uitleg: "", klas: "1A", aan: false }, "b3").proposal!;
  assert.equal(applyDataProposal(next, off).classes.find((c) => c.name === "1A")!.full_days, undefined);
  assert.match(propose(ctx, { soort: "klas_busvervoer", uitleg: "", klas: "1A" }, "b4").text, /ontbreekt: aan/);
});

test("voorstellen voor maxima en blokuren", () => {
  const max = propose(ctx, { soort: "leerkracht_max_per_dag", uitleg: "", leerkracht: "Janssens", aantal: 5 }, "v1").proposal;
  assert.ok(max);
  assert.equal(describeProposal(ctx.school, max), "Dhr. Janssens: maximaal 5 lesuren per dag.");
  assert.equal(applyDataProposal(ctx.school, max).teachers.find((t) => t.id === "janssens")!.max_periods_per_day, 5);

  const klas = propose(ctx, { soort: "klas_max_per_dag", uitleg: "", klas: "2B", aantal: null }, "v2").proposal;
  assert.ok(klas);
  assert.equal(describeProposal(ctx.school, klas), "Klas 2B: geen maximum meer.");

  const blok = propose(ctx, { soort: "les_blokuren", uitleg: "", vak: "Wiskunde", klas: "1A", aantal: 1 }, "v3").proposal;
  assert.ok(blok && blok.kind === "blokuren");
  assert.equal(applyDataProposal(ctx.school, blok).lessons.find((l) => l.id === blok.lessonId)!.double_periods, 1);

  assert.match(propose(ctx, { soort: "les_blokuren", uitleg: "", vak: "Muziek", klas: "1A", aantal: 3 }, "v4").text, /hoogstens 0 blokuren/);

  // Een blok van drie lesuren voor wiskunde (4 uur): één past, twee niet.
  const drie = propose(ctx, { soort: "les_blokuren", uitleg: "", vak: "Wiskunde", klas: "1A", aantal: 1, lesuren_per_blok: 3 }, "v4b").proposal;
  assert.ok(drie && drie.kind === "blokuren");
  assert.match(describeProposal(ctx.school, drie), /: 1 blok van 3 lesuren\.$/);
  const applied = applyDataProposal(ctx.school, drie).lessons.find((l) => l.id === drie.lessonId)!;
  assert.deepEqual([applied.double_periods, applied.block_size], [1, 3]);
  assert.match(propose(ctx, { soort: "les_blokuren", uitleg: "", vak: "Wiskunde", klas: "1A", aantal: 2, lesuren_per_blok: 3 }, "v4c").text, /hoogstens 1 blok van 3 lesuren/);
  assert.match(propose(ctx, { soort: "les_blokuren", uitleg: "", vak: "Wiskunde", klas: "1A", aantal: 1, lesuren_per_blok: 6 }, "v4d").text, /2, 3 of 4 lesuren/);
  assert.match(propose(ctx, { soort: "leerkracht_max_per_dag", uitleg: "", leerkracht: "Janssens", aantal: 40 }, "v5").text, /tussen 1 en/);
  assert.match(propose(ctx, { soort: "leerkracht_niet_beschikbaar", uitleg: "", dag: "maandag" }, "v6").text, /ontbreekt: de leerkracht/);
});

test("voorstellen voor deeltijds werken en eigen lokalen", () => {
  const days = propose(ctx, { soort: "leerkracht_max_dagen", uitleg: "Ze werkt halftijds.", leerkracht: "Wouters", aantal: 3 }, "v1").proposal;
  assert.ok(days);
  assert.equal(describeProposal(ctx.school, days), "Mevr. Wouters: les op hoogstens 3 dagen per week.");
  assert.equal(applyDataProposal(ctx.school, days).teachers.find((t) => t.id === "wouters")!.max_days_per_week, 3);
  assert.match(propose(ctx, { soort: "leerkracht_max_dagen", uitleg: "", leerkracht: "Wouters", aantal: 9 }, "v2").text, /tussen 1 en 5/);
  const run = propose(ctx, { soort: "leerkracht_max_na_elkaar", uitleg: "Na drie uur is ze moe.", leerkracht: "Wouters", aantal: 3 }, "v2b").proposal;
  assert.ok(run && run.kind === "leerkracht_max_na_elkaar");
  assert.match(describeProposal(ctx.school, run), /hoogstens 3 lesuren na elkaar\.$/);
  assert.equal(applyDataProposal(ctx.school, run).teachers.find((t) => t.id === "wouters")!.max_consecutive, 3);

  const own = propose(ctx, { soort: "leerkracht_eigen_lokaal", uitleg: "", leerkracht: "Peeters", lokaal: "a102" }, "v3").proposal;
  assert.ok(own);
  assert.equal(describeProposal(ctx.school, own), "Mevr. Peeters krijgt A102 als eigen lokaal.");
  const fixed = propose(ctx, { soort: "klas_vast_lokaal", uitleg: "", klas: "1A", lokaal: "A101" }, "v4").proposal;
  assert.ok(fixed);
  assert.equal(describeProposal(ctx.school, fixed), "Klas 1A krijgt A101 als vast lokaal.");
  const next = applyDataProposal(applyDataProposal(ctx.school, own), fixed);
  assert.equal(next.teachers.find((t) => t.id === "peeters")!.home_room_id, "a102");
  assert.equal(next.classes.find((c) => c.id === "1a")!.home_room_id, "a101");
  assert.equal(parseSchoolData(next).ok, true);

  const none = propose(ctx, { soort: "klas_vast_lokaal", uitleg: "", klas: "1A", lokaal: null }, "v5").proposal;
  assert.ok(none);
  assert.equal(describeProposal(ctx.school, none), "Klas 1A heeft geen vast lokaal meer.");
  assert.match(propose(ctx, { soort: "klas_vast_lokaal", uitleg: "", klas: "1A", lokaal: "Aula" }, "v6").text, /Er is geen lokaal "Aula"/);
});

test("een verplaatsing die een harde regel breekt, wordt niet voorgesteld", () => {
  const muziek = where("Muziek");
  const from = { vak: "Muziek", klas: "1A", dag: muziek.dag, lesuren: [muziek.lesuur] };
  const bad = propose(ctx, { soort: "les_verplaatsen", uitleg: "", ...from, naar_dag: "woensdag", naar_lesuur: 6 }, "v1");
  assert.equal(bad.proposal, undefined);
  assert.match(bad.text, /kan niet voorgesteld worden/i);

  // Neem een plek die het hulpmiddel zelf als mogelijk opgeeft.
  const first = findSlots(ctx, { vak: "Muziek", klas: "1A", van_dag: muziek.dag, van_lesuur: muziek.lesuur }).match(/\n(\w+) het (\d)\w+ uur: Kan/);
  assert.ok(first);
  const good = propose(ctx, { soort: "les_verplaatsen", uitleg: "Op vraag van de leerkracht.", ...from, naar_dag: first[1], naar_lesuur: Number(first[2]) }, "v2");
  assert.ok(good.proposal && good.proposal.kind === "verplaats");
  assert.equal(isDataProposal(good.proposal), false);
  assert.match(describeProposal(ctx.school, good.proposal), new RegExp(`^Muziek.* verplaatsen van ${escape(muziek.naam)} naar `));
  assert.match(good.text, /Gevolg: Kan/);
  assert.deepEqual(findConflicts(ctx.school, ctx.placements!), [], "het rooster zelf is niet gewijzigd");

  const lo = where("LO");
  const pin = propose(ctx, { soort: "les_vastzetten", uitleg: "", vak: "LO", klas: "1A", dag: lo.dag, lesuren: [lo.lesuur] }, "v3").proposal;
  assert.ok(pin && pin.kind === "zet_vast");
  assert.ok(describeProposal(ctx.school, pin).endsWith(`vastzetten op ${lo.naam}.`));
  assert.match(propose(noRoster, { soort: "les_vastzetten", uitleg: "", vak: "LO", klas: "1A", dag: lo.dag, lesuren: [lo.lesuur] }, "v4").text, /nog geen rooster/);
});

test("A- en B-weken: een voorstel zet een les in week A, en de assistent ziet de weken", () => {
  const first = propose(ctx, { soort: "les_week", uitleg: "Om de twee weken.", vak: "Muziek", klas: "1A", week: "A" }, "w1").proposal;
  assert.ok(first && first.kind === "les_week" && isDataProposal(first));
  assert.match(describeProposal(ctx.school, first), /^Muziek \(1A\): alleen in week A \(om de twee weken\)\.$/);
  const school = applyDataProposal(ctx.school, first);
  assert.equal(school.lessons.find((l) => l.id === first.lessonId)!.week, "A");
  assert.ok(parseSchoolData(school).ok);

  const ab: AssistantContext = { ...ctx, school };
  assert.match(overview(ab), /De school werkt met A- en B-weken: 1 lesopdrachten staan alleen in week A en 0 alleen in week B\./);
  assert.ok(!overview(ctx).includes("A- en B-weken"));
  assert.match(listLessons(ab, { klas: "1A" }), /Muziek \(1A\): .*alleen in week A \(om de twee weken\)/);

  // Al in die week: geen voorstel. Terug naar elke week kan wel.
  assert.match(propose(ab, { soort: "les_week", uitleg: "", vak: "Muziek", klas: "1A", week: "A" }, "w2").text, /staat al in week A/);
  const back = propose(ab, { soort: "les_week", uitleg: "", vak: "Muziek", klas: "1A", week: null }, "w3").proposal;
  assert.ok(back);
  assert.equal(describeProposal(school, back), "Muziek (1A): weer elke week.");
  assert.equal(applyDataProposal(school, back).lessons.find((l) => l.id === first.lessonId)!.week, null);
  assert.match(propose(ctx, { soort: "les_week", uitleg: "", vak: "Muziek", klas: "1A" }, "w4").text, /ontbreekt: de week/);
});

test("voormiddag of namiddag: een voorstel zet LO alleen in de namiddag", () => {
  const first = propose(ctx, { soort: "les_moment", uitleg: "LO liever na de middag.", vak: "LO", klas: "1A", moment: "enkel_namiddag" }, "m1").proposal;
  assert.ok(first && first.kind === "les_moment" && isDataProposal(first));
  assert.equal(describeProposal(ctx.school, first), "LO (1A): alleen in de namiddag.");
  const school = applyDataProposal(ctx.school, first);
  assert.equal(school.lessons.find((l) => l.id === first.lessonId)!.moment, "enkel_namiddag");
  assert.ok(parseSchoolData(school).ok);
  const after: AssistantContext = { ...ctx, school };
  assert.match(listLessons(after, { klas: "1A" }), /LO \(1A\): .*alleen in de namiddag/);
  assert.match(propose(after, { soort: "les_moment", uitleg: "", vak: "LO", klas: "1A", moment: "enkel_namiddag" }, "m2").text, /staat al alleen in de namiddag/);
  const back = propose(after, { soort: "les_moment", uitleg: "", vak: "LO", klas: "1A", moment: null }, "m3").proposal;
  assert.ok(back);
  assert.equal(describeProposal(school, back), "LO (1A): weer om het even wanneer op de dag.");
  assert.match(propose(ctx, { soort: "les_moment", uitleg: "", vak: "LO", klas: "1A" }, "m4").text, /ontbreekt: het moment/);
  assert.match(overview(ctx), /les_buiten_dagdeel 3/);
});

test("wat weegt het zwaarst: de assistent ziet de strafpunten en stelt een ander gewicht voor", () => {
  assert.match(overview(ctx), /Strafpunten per zachte regel: springuur_klas 10, klas_begint_later 8, springuur_leerkracht 3, .*Dat zijn de standaardwaarden/);
  assert.ok(!overview(ctx).includes("verplaatsing_campus"), "de demoschool heeft één campus");

  const first = propose(ctx, { soort: "regel_gewicht", uitleg: "Springuren voor leerkrachten wegen hier zwaar.", regel: "springuur_leerkracht", strafpunten: 10 }, "g1").proposal;
  assert.ok(first && first.kind === "gewicht" && isDataProposal(first));
  assert.equal(describeProposal(ctx.school, first), "Springuur voor een leerkracht kost voortaan 10 strafpunten in plaats van 3.");
  const school = applyDataProposal(ctx.school, first);
  assert.deepEqual(school.weights, { teacher_gap: 10 });
  assert.ok(parseSchoolData(school).ok);
  const own: AssistantContext = { ...ctx, school };
  assert.match(overview(own), /springuur_leerkracht 10 \(standaard 3\).*De school koos één gewicht zelf/);

  // Terug naar de standaard haalt de eigen keuze weg; op 0 telt de regel niet meer mee.
  const back = propose(own, { soort: "regel_gewicht", uitleg: "", regel: "springuur_leerkracht", strafpunten: 3 }, "g2").proposal;
  assert.ok(back);
  assert.equal(describeProposal(school, back), "Springuur voor een leerkracht kost voortaan 3 strafpunten (de standaard) in plaats van 10.");
  assert.equal(applyDataProposal(school, back).weights, undefined);
  const off = propose(ctx, { soort: "regel_gewicht", uitleg: "", regel: "vak_twee_keer_per_dag", strafpunten: 0 }, "g3").proposal;
  assert.ok(off);
  assert.equal(describeProposal(ctx.school, off), "Vak twee keer op een dag telt niet meer mee (nu 2 strafpunten).");

  // Wat niet kan, wordt uitgelegd in plaats van voorgesteld.
  assert.match(propose(ctx, { soort: "regel_gewicht", uitleg: "", regel: "springuur_klas", strafpunten: 10 }, "g4").text, /kost al 10 strafpunten/);
  assert.match(propose(ctx, { soort: "regel_gewicht", uitleg: "", regel: "springuur_klas", strafpunten: 500 }, "g5").text, /van 0 tot 100/);
  assert.match(propose(ctx, { soort: "regel_gewicht", uitleg: "", regel: "verplaatsing_campus", strafpunten: 9 }, "g6").text, /maar één campus/);
  assert.match(propose(ctx, { soort: "regel_gewicht", uitleg: "", strafpunten: 9 }, "g7").text, /ontbreekt: de regel/);
  assert.match(propose(ctx, { soort: "regel_gewicht", uitleg: "", regel: "springuur_klas" }, "g8").text, /ontbreekt: het aantal strafpunten/);
});

test("na een berekening zonder rooster staat in de stand van zaken wat er botst", () => {
  assert.equal(failedRun(ctx), null);
  const rules = [
    { code: "regel_beschikbaarheid", message: "Mevr. Peeters is niet beschikbaar op 12 lesuren", refs: ["peeters"], enough: true },
    { code: "regel_max_per_dag", message: "Wiskunde (1A): max. 1 uur per dag", refs: ["x"], enough: false },
    { code: "regel_vastgezet", message: "LO (1A) staat vast op maandag, lesuur 1", refs: ["y"], enough: null },
  ];
  const failed = { ...noRoster, lastIssues: [{ message: "Deze regels kunnen niet samen: ...", rules }] };
  const text = overview(failed);
  assert.match(text, /De laatste berekening vond geen rooster\.\nDeze regels kunnen niet samen:/);
  assert.match(text, /- Mevr\. Peeters is niet beschikbaar op 12 lesuren \(zonder deze ene regel is er wel een rooster\)/);
  assert.match(text, /- Wiskunde \(1A\): max\. 1 uur per dag \(alleen deze regel loslaten volstaat niet\)/);
  assert.match(text, /- LO \(1A\) staat vast op maandag, lesuur 1 \(niet nagekeken of alleen deze regel loslaten volstaat\)/);
  assert.match(text, /Versoepel een regel waar “loslaten volstaat” bij staat/);
  // Een melding zonder aparte regels komt er gewoon als zin in.
  assert.match(failedRun({ ...noRoster, lastIssues: [{ message: "Er bestaat geen rooster dat aan alle harde regels voldoet." }] })!, /geen rooster\.\nEr bestaat geen rooster dat aan alle harde regels voldoet\./);
});

test("voorstel: vrije halve dagen voor een leerkracht", () => {
  const half = propose(ctx, { soort: "leerkracht_vrije_halve_dagen", uitleg: "Ze wil een vrije namiddag.", leerkracht: "Wouters", aantal: 1 }, "h1").proposal;
  assert.ok(half && half.kind === "leerkracht_vrije_halve_dagen" && half.count === 1);
  assert.equal(describeProposal(ctx.school, half), "Mevr. Wouters: liefst 1 vrije halve dag per week.");
  assert.equal(applyDataProposal(ctx.school, half).teachers.find((t) => t.id === "wouters")!.free_half_days, 1);
  assert.equal(parseSchoolData(applyDataProposal(ctx.school, half)).ok, true);
  assert.match(propose(ctx, { soort: "leerkracht_vrije_halve_dagen", uitleg: "", leerkracht: "Wouters", aantal: 11 }, "h2").text, /tussen 1 en 10/);
});

test("de stand van zaken zegt waar de beschikbaarheid knelt", () => {
  const school = structuredClone(demo.school);
  const users = new Set(school.lessons.flatMap((l) => l.teacher_ids));
  const teaching = school.teachers.filter((t) => users.has(t.id));
  // Op maandag lesuur 2 kan niemand behalve één leerkracht.
  for (const t of teaching.slice(1)) t.unavailable = [...t.unavailable, { day: 0, period: 1 }];
  const text = overview({ ...ctx, school });
  assert.match(text, /Beschikbaarheid: de meeste leerkrachten kunnen niet op ma 2 \(/);
  assert.match(text, /Op [^.]*ma 2 \(1 leerkracht voor 4 klassen\)/);
  const free = structuredClone(demo.school);
  for (const t of free.teachers) t.unavailable = [];
  assert.doesNotMatch(overview({ ...ctx, school: free }), /Beschikbaarheid:/);
});
