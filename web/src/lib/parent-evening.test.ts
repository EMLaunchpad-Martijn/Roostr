import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cleanParentEvening,
  emptyParentEvening,
  eveningIssues,
  eveningLabel,
  eveningSlots,
  eveningTotals,
  familyCost,
  familySchedule,
  meetingTime,
  onlyTeacher,
  parseFamilies,
  planEvening,
  pruneParentEvening,
  teacherSchedule,
  teachersOfClass,
  type ParentEvening,
} from "./parent-evening";
import type { SchoolData } from "./school-schema";
import type { Teacher } from "./types";

const teacher = (id: string, name: string): Teacher => ({ id, name, unavailable: [], wishes: [] });
const lesson = (id: string, teachers: string[], classes: string[]) => ({ id, subject: id, teacher_ids: teachers, class_ids: classes, hours: 2, room_type: "klas" });

function school(): SchoolData {
  return {
    grid: { days: ["Maandag"], periods: ["8.25"], closed: [] },
    teachers: [teacher("an", "Mevr. Peeters"), teacher("bert", "Dhr. Janssens"), teacher("chris", "Mevr. Claes")],
    classes: [
      { id: "1a", name: "1A", size: 10 },
      { id: "1b", name: "1B", size: 10 },
    ],
    rooms: [],
    lessons: [lesson("wis", ["an"], ["1a"]), lesson("fr", ["bert", "an"], ["1b"]), lesson("ned", ["chris"], ["1a", "1b"])],
  } as SchoolData;
}

const evening = (over: Partial<ParentEvening> = {}): ParentEvening => ({
  ...emptyParentEvening(),
  date: "2026-12-17",
  start: "17:00",
  end: "18:00",
  minutes: 10,
  families: [
    { id: "f1", label: "Lotte V.", classId: "1a", teacherIds: ["an", "chris"], prefer: null },
    { id: "f2", label: "Sem D.", classId: "1b", teacherIds: ["an", "bert", "chris"], prefer: null },
    { id: "f3", label: "Noor B.", classId: "1a", teacherIds: ["an"], prefer: "laat" },
  ],
  ...over,
});

test("tijden van de avond", () => {
  assert.equal(eveningSlots({ start: "17:00", end: "20:00", minutes: 10 }), 18);
  assert.equal(eveningSlots({ start: "17:00", end: "17:25", minutes: 10 }), 2);
  assert.deepEqual(meetingTime({ start: "17:00", minutes: 15 }, 3), { start: "17:45", end: "18:00" });
  assert.equal(eveningLabel({ date: "2026-12-17", start: "17:00", end: "20:00" }), "donderdag 17 december 2026, 17.00 tot 20.00 uur");
  assert.deepEqual(teachersOfClass(school(), "1b"), ["bert", "chris", "an"], "op naam: Dhr. Janssens, Mevr. Claes, Mevr. Peeters");
});

test("wachten en voorkeur kosten iets", () => {
  assert.equal(familyCost(null, [0, 1, 2], 6), 0);
  assert.equal(familyCost(null, [0, 3], 6), 2, "twee plaatsen wachten");
  assert.equal(familyCost("vroeg", [4], 6), 4, "vroeg = eerste helft (0-2); plaats 4 ligt er 2 naast");
  assert.equal(familyCost("laat", [0], 6), 6);
  assert.equal(familyCost("laat", [5], 6), 0);
});

test("de gesprekken verdelen: niemand twee keer tegelijk, gezinnen wachten niet", () => {
  const s = school();
  const e = evening();
  const result = planEvening(s, e);
  assert.deepEqual(result.unplaced, []);
  assert.equal(result.meetings.length, 6);
  const done = { ...e, meetings: result.meetings };
  assert.deepEqual(eveningIssues(s, done), []);
  assert.equal(eveningTotals(done).waiting, 0);
  assert.equal(eveningTotals(done).notPreferred, 0);
  // Noor wil laat komen: haar gesprek ligt in de tweede helft (vanaf 17.30).
  const noor = familySchedule(done, "f3");
  assert.ok(noor.meetings[0].start >= "17:30", noor.meetings[0].start);
  // Sem heeft drie gesprekken na elkaar.
  const sem = familySchedule(done, "f2");
  assert.equal(sem.meetings.length, 3);
  assert.equal(sem.waiting, 0);
  assert.equal(teacherSchedule(done, "an").length, 3);
});

test("te kort: wat niet past, staat bij de problemen", () => {
  const s = school();
  const e = evening({ end: "17:20" });
  const result = planEvening(s, e);
  assert.ok(result.unplaced.length > 0);
  const issues = eveningIssues(s, { ...e, meetings: result.meetings });
  assert.match(issues.at(-1)!.text, /^Nog geen plaats voor /);
});

test("problemen: twee gesprekken tegelijk en na het einde", () => {
  const s = school();
  const e = evening({
    meetings: [
      { familyId: "f1", teacherId: "an", index: 0 },
      { familyId: "f2", teacherId: "an", index: 0 },
      { familyId: "f2", teacherId: "bert", index: 0 },
      { familyId: "f3", teacherId: "an", index: 9 },
    ],
  });
  const texts = eveningIssues(s, e).map((i) => i.text);
  assert.ok(texts.includes("Mevr. Peeters heeft om 17.00 uur twee gesprekken (Lotte V. en Sem D.)"), texts.join("\n"));
  assert.ok(texts.includes("Sem D. heeft om 17.00 uur twee gesprekken tegelijk."));
  assert.ok(texts.includes("Het gesprek van Noor B. met Mevr. Peeters valt na het einde van de avond."));
});

test("strookjes plakken uit Excel", () => {
  const s = school();
  const { families, problems } = parseFamilies(
    s,
    ["Leerling\tKlas\tLeerkrachten\tVoorkeur", "Lotte V.\t1A\tPeeters, Mevr. Claes\tvroeg", "Sem D.\t1b\tJanssens en Peeters\t", "Jan\t3C\tMeneer X\t"].join("\n"),
  );
  assert.deepEqual(families[0], { label: "Lotte V.", classId: "1a", teacherIds: ["an", "chris"], prefer: "vroeg" });
  assert.deepEqual(families[1], { label: "Sem D.", classId: "1b", teacherIds: ["bert", "an"], prefer: null });
  assert.deepEqual(problems, ['Rij 4: klas "3C" bestaat niet.', 'Rij 4: leerkracht "Meneer X" bestaat niet.']);
  assert.equal(parseFamilies(s, "Lotte;1A;Peeters").families[0].teacherIds[0], "an", "ook met puntkomma's");
});

test("bewaren: alleen geldige gezinnen, leerkrachten en gesprekken", () => {
  const s = school();
  const ok = cleanParentEvening(s, {
    ...evening(),
    name: "",
    families: [{ id: "f1", label: "Lotte V.", classId: "9z", teacherIds: ["an", "zz", "an"], prefer: null }],
    meetings: [
      { familyId: "f1", teacherId: "an", index: 0 },
      { familyId: "f1", teacherId: "an", index: 1 },
      { familyId: "f1", teacherId: "bert", index: 2 },
      { familyId: "f9", teacherId: "an", index: 3 },
    ],
  });
  assert.ok(ok.ok);
  assert.equal(ok.value.name, "Oudercontact");
  assert.deepEqual(ok.value.families[0], { id: "f1", label: "Lotte V.", classId: null, teacherIds: ["an"], prefer: null });
  assert.deepEqual(ok.value.meetings, [{ familyId: "f1", teacherId: "an", index: 0 }]);
  assert.deepEqual(cleanParentEvening(s, { ...evening(), start: "19:00", end: "18:00" }), { ok: false, error: "De avond eindigt niet vóór ze begint." });
  assert.equal(cleanParentEvening(s, { ...evening(), families: [{ id: "x", label: " ", classId: null, teacherIds: [], prefer: null }] }).ok, false);
  const pruned = pruneParentEvening({ ...s, teachers: s.teachers.filter((t) => t.id !== "an") }, { ...evening(), meetings: [{ familyId: "f1", teacherId: "an", index: 0 }] });
  assert.deepEqual(pruned.meetings, []);
  assert.deepEqual(pruned.families[0].teacherIds, ["chris"]);
});

test("een drukke avond: 120 gezinnen, 20 leerkrachten, niemand dubbel", () => {
  const teachers = Array.from({ length: 20 }, (_, i) => teacher(`t${i}`, `Leerkracht ${String(i).padStart(2, "0")}`));
  const s = { grid: { days: ["Maandag"], periods: ["8.25"], closed: [] }, teachers, classes: [], rooms: [], lessons: [] } as unknown as SchoolData;
  const families = Array.from({ length: 120 }, (_, i) => ({
    id: `f${i}`,
    label: `Kind ${i}`,
    classId: null,
    teacherIds: [`t${i % 20}`, `t${(i * 7 + 3) % 20}`, `t${(i * 3 + 11) % 20}`],
    prefer: (i % 5 === 0 ? "vroeg" : i % 5 === 1 ? "laat" : null) as "vroeg" | "laat" | null,
  }));
  const e: ParentEvening = { ...emptyParentEvening(), date: "2026-12-17", start: "16:30", end: "20:30", minutes: 10, families };
  const result = planEvening(s, e);
  assert.deepEqual(result.unplaced, []);
  const done = { ...e, meetings: result.meetings };
  assert.deepEqual(eveningIssues(s, done), []);
  const totals = eveningTotals(done);
  assert.ok(totals.waiting <= 60, `samen ${totals.waiting} keer wachten`);
  assert.ok(totals.notPreferred <= 6, `${totals.notPreferred} gezinnen kregen hun voorkeur niet`);
});

test("een leerkracht ziet alleen de eigen gesprekken", () => {
  const e = { ...evening(), meetings: planEvening(school(), evening()).meetings };
  const bert = onlyTeacher(e, "bert");
  assert.deepEqual(bert.families.map((f) => [f.label, f.teacherIds]), [["Sem D.", ["bert"]]]);
  assert.ok(bert.meetings.length === 1 && bert.meetings[0].teacherId === "bert");
  assert.deepEqual(onlyTeacher(e, null).families, []);
});

test("het oudercontact van een leerkracht in de agenda: één afspraak met de lijst", async () => {
  const { parentEveningIcs } = await import("./ical");
  const s = school();
  const e = evening({ meetings: [{ familyId: "f1", teacherId: "an", index: 1 }, { familyId: "f3", teacherId: "an", index: 4 }] });
  const result = parentEveningIcs(s, e, "an", new Date(2026, 11, 1));
  assert.ok(result.ok);
  assert.equal(result.events, 1);
  assert.ok(result.ics.includes("DTSTART;TZID=Europe/Brussels:20261217T171000"));
  assert.ok(result.ics.includes("DTEND;TZID=Europe/Brussels:20261217T175000"));
  assert.ok(result.ics.replace(/\r\n /g, "").includes("DESCRIPTION:17.10 Lotte V. (1A)\\n17.40 Noor B. (1A)"), result.ics);
  const undated = parentEveningIcs(s, { ...e, date: "" }, "an");
  assert.ok(undated.ok && undated.events === 0);
});
