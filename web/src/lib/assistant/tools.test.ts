import assert from "node:assert/strict";
import { test } from "node:test";
import cases from "../fixtures/solver-parity.json";
import { findConflicts } from "../schedule-check";
import { parseSchoolData, type SchoolData } from "../school-schema";
import type { Placement } from "../types";
import { applyDataProposal, describeProposal, isDataProposal } from "./proposals";
import { checkMoveTool, findSlots, listLessons, overview, propose, quality, viewTimetable, type AssistantContext } from "./tools";

const demo = (cases as unknown as { school: SchoolData; placements: Placement[] }[])[0];
const ctx: AssistantContext = { schoolName: "Demoschool", school: demo.school, placements: demo.placements, pins: [] };
const noRoster: AssistantContext = { ...ctx, placements: null };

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
  assert.match(klas, /Maandag: 1 LO \(Dhr\. Willems, Sporthal\); 2 LO/);
  assert.match(klas, /3 Latijn \(Mevr\. Mertens, A103\) \/ STEM/, "clusterlessen staan samen");
  assert.match(klas, /Woensdag: .*4 [^;]+$/m, "gesloten lesuren staan er niet bij");

  const leerkracht = viewTimetable(ctx, { soort: "leerkracht", naam: "peeters" });
  assert.match(leerkracht, /^Rooster van Mevr\. Peeters/);
  assert.match(leerkracht, /Liever geen les: ma 8, di 8, do 8, vr 8\./);
  assert.match(leerkracht, /\d vrij/);

  assert.match(viewTimetable(ctx, { soort: "lokaal", naam: "sporthal" }), /Maandag: 1 LO \(Dhr\. Willems, 1A\)/);
  assert.match(viewTimetable(noRoster, { soort: "klas", naam: "1A" }), /nog geen rooster/);
});

test("onbekende en dubbelzinnige namen geven uitleg in plaats van een gok", () => {
  assert.match(viewTimetable(ctx, { soort: "klas", naam: "3C" }), /Er is geen klas "3C"\. Bestaande namen: 1A, 1B, 2A, 2B\./);
  assert.match(viewTimetable(ctx, { soort: "leerkracht", naam: "m" }), /past bij meerdere/);
  assert.match(checkMoveTool(ctx, { vak: "Wiskunde", klas: "1A", van_dag: "zaterdag", van_lesuur: 1, naar_dag: "maandag", naar_lesuur: 1 }), /geen lesdag/);
  assert.match(checkMoveTool(ctx, { vak: "Wiskunde", klas: "1A", van_dag: "maandag", van_lesuur: 1, naar_dag: "dinsdag", naar_lesuur: 1 }), /staat niet op maandag het 1ste uur\. Die les staat op: /);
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
  // Muziek van 1A staat donderdag het 5de uur; de klas heeft maandag het 1ste uur LO.
  const blocked = checkMoveTool(ctx, { vak: "Muziek", klas: "1A", van_dag: "donderdag", van_lesuur: 5, naar_dag: "woensdag", naar_lesuur: 6 });
  assert.match(blocked, /Kan niet\./);
  const slots = findSlots(ctx, { vak: "Muziek", klas: "1A", van_dag: "do", van_lesuur: 5 });
  assert.match(slots, /staat nu op donderdag het 5de uur/);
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
  assert.match(propose(ctx, { soort: "leerkracht_max_per_dag", uitleg: "", leerkracht: "Janssens", aantal: 40 }, "v5").text, /tussen 1 en/);
  assert.match(propose(ctx, { soort: "leerkracht_niet_beschikbaar", uitleg: "", dag: "maandag" }, "v6").text, /ontbreekt: de leerkracht/);
});

test("een verplaatsing die een harde regel breekt, wordt niet voorgesteld", () => {
  const bad = propose(ctx, { soort: "les_verplaatsen", uitleg: "", vak: "Muziek", klas: "1A", dag: "donderdag", lesuren: [5], naar_dag: "woensdag", naar_lesuur: 6 }, "v1");
  assert.equal(bad.proposal, undefined);
  assert.match(bad.text, /kan niet voorgesteld worden/i);

  // Neem een plek die het hulpmiddel zelf als mogelijk opgeeft.
  const first = findSlots(ctx, { vak: "Muziek", klas: "1A", van_dag: "donderdag", van_lesuur: 5 }).match(/\n(\w+) het (\d)\w+ uur: Kan/);
  assert.ok(first);
  const good = propose(ctx, { soort: "les_verplaatsen", uitleg: "Op vraag van de leerkracht.", vak: "Muziek", klas: "1A", dag: "donderdag", lesuren: [5], naar_dag: first[1], naar_lesuur: Number(first[2]) }, "v2");
  assert.ok(good.proposal && good.proposal.kind === "verplaats");
  assert.equal(isDataProposal(good.proposal), false);
  assert.match(describeProposal(ctx.school, good.proposal), /^Muziek.* verplaatsen van donderdag het 5de uur naar /);
  assert.match(good.text, /Gevolg: Kan/);
  assert.deepEqual(findConflicts(ctx.school, ctx.placements!), [], "het rooster zelf is niet gewijzigd");

  const pin = propose(ctx, { soort: "les_vastzetten", uitleg: "", vak: "LO", klas: "1A", dag: "maandag", lesuren: [1] }, "v3").proposal;
  assert.ok(pin && pin.kind === "zet_vast");
  assert.match(describeProposal(ctx.school, pin), /vastzetten op maandag het 1ste uur\.$/);
  assert.match(propose(noRoster, { soort: "les_vastzetten", uitleg: "", vak: "LO", klas: "1A", dag: "maandag", lesuren: [1] }, "v4").text, /nog geen rooster/);
});
