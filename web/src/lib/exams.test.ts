import assert from "node:assert/strict";
import { test } from "node:test";
import { examSheets } from "./daily-sheets";
import {
  canSupervise,
  classExams,
  cleanExamPlan,
  examDutyIssues,
  examRoomIssues,
  examRoomOf,
  examSeats,
  emptyExamPlan,
  examIssues,
  examStreaks,
  examsFromLessons,
  momentLabel,
  momentsBetween,
  planExamDuties,
  planExamRooms,
  planExams,
  pruneExamPlan,
  sortedMoments,
  teacherExamDuties,
  teacherExams,
  type ExamPlan,
} from "./exams";
import type { SchoolData } from "./school-schema";
import type { Teacher } from "./types";

const teacher = (id: string, name: string): Teacher => ({ id, name, unavailable: [], wishes: [] });
const lesson = (id: string, subject: string, teachers: string[], classes: string[], hours: number) => ({ id, subject, teacher_ids: teachers, class_ids: classes, hours, room_type: "klas" });

function school(): SchoolData {
  return {
    grid: {
      days: ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag"],
      periods: ["8.25"],
      closed: [],
      holidays: [{ name: "Pinkstermaandag", start: "2027-05-17", end: "2027-05-17" }],
    },
    teachers: [teacher("an", "An"), teacher("bert", "Bert")],
    classes: [
      { id: "1a", name: "1A", size: 10 },
      { id: "1b", name: "1B", size: 10 },
      { id: "2a", name: "2A", size: 10 },
    ],
    rooms: [],
    lessons: [
      lesson("w1a", "Wiskunde", ["an"], ["1a"], 5),
      lesson("w1b", "Wiskunde", ["an"], ["1b"], 5),
      lesson("n1a", "Nederlands", ["bert"], ["1a"], 4),
      lesson("n1b", "nederlands ", ["bert"], ["1b"], 4),
      lesson("lo", "LO", ["bert"], ["1a", "1b"], 2),
      lesson("w2a", "Wiskunde", ["an"], ["2a"], 4),
      lesson("f2a", "Frans", ["bert"], ["2a"], 3),
      lesson("g2a", "Geschiedenis", ["bert"], ["2a"], 1),
    ],
  } as SchoolData;
}

let n = 0;
const id = () => `x${++n}`;

test("momenten: elke lesdag een voormiddag, zonder weekend en vakantie", () => {
  const moments = momentsBetween(school(), "2027-05-14", "2027-05-19", false, id);
  assert.deepEqual(moments.map((m) => m.date), ["2027-05-14", "2027-05-18", "2027-05-19"], "vrijdag, (weekend, pinkstermaandag), dinsdag, woensdag");
  const both = momentsBetween(school(), "2027-05-18", "2027-05-18", true, id);
  assert.deepEqual(both.map((m) => m.part), ["voormiddag", "namiddag"]);
  assert.equal(momentLabel(both[1]), "dinsdag 18 mei 2027, namiddag");
  assert.deepEqual(momentsBetween(school(), "2027-05-20", "2027-05-18", false, id), []);
});

test("examens uit de lessentabel: genoeg lesuren, parallelle klassen samen", () => {
  const together = examsFromLessons(school(), { minHours: 3, together: true }, id);
  assert.deepEqual(
    together.map((e) => [e.subject, e.classIds, e.hours]).sort(),
    [
      ["Frans", ["2a"], 3],
      ["Nederlands", ["1a", "1b"], 4],
      ["Wiskunde", ["1a", "1b"], 5],
      ["Wiskunde", ["2a"], 4],
    ],
    "LO (2 uur) en geschiedenis (1 uur) krijgen geen examen; 'nederlands ' is hetzelfde vak",
  );
  const apart = examsFromLessons(school(), { minHours: 3, together: false }, id);
  assert.equal(apart.length, 6);
  assert.equal(examsFromLessons(school(), { minHours: 1, together: true, classIds: ["2a"] }, id).length, 3);
});

const plan = (over: Partial<ExamPlan> = {}): ExamPlan => {
  const s = school();
  return {
    ...emptyExamPlan(),
    moments: momentsBetween(s, "2027-06-14", "2027-06-23", false, id),
    exams: examsFromLessons(s, { minHours: 3, together: true }, id),
    ...over,
  };
};

test("verdelen: nooit twee tegelijk, niet na elkaar als het kan", () => {
  const s = school();
  const p = plan();
  const result = planExams(s, p);
  assert.deepEqual(result.unplaced, []);
  const done = { ...p, slots: result.slots };
  assert.deepEqual(examIssues(s, done), []);
  assert.equal(examStreaks(s, done), 0, "acht lesdagen voor twee examens per klas: nooit twee dagen na elkaar");
  assert.equal(classExams(done, "1a").length, 2);
  assert.deepEqual(classExams(done, "1a").map((x) => x.exam.subject).sort(), ["Nederlands", "Wiskunde"]);
  assert.deepEqual(teacherExams(s, done, "an").map((x) => x.exam.subject), ["Wiskunde", "Wiskunde"].slice(0, teacherExams(s, done, "an").length));
  assert.equal(teacherExams(s, done, "an").length, 2);
});

test("te weinig momenten: wat niet past, wordt genoemd; twee per dag kan als de school het toelaat", () => {
  const s = school();
  const short = plan({ moments: momentsBetween(s, "2027-06-14", "2027-06-14", false, id) });
  const result = planExams(s, short);
  assert.ok(result.unplaced.length > 0);
  assert.match(examIssues(s, { ...short, slots: result.slots }).at(-1)!.text, /^Nog geen moment voor /);
  const twice = plan({ perDay: 2, moments: momentsBetween(s, "2027-06-14", "2027-06-14", true, id) });
  const both = planExams(s, twice);
  assert.deepEqual(both.unplaced, []);
  assert.deepEqual(examIssues(s, { ...twice, slots: both.slots }), []);
});

test("problemen: twee examens tegelijk en te veel op een dag", () => {
  const s = school();
  const moments = momentsBetween(s, "2027-06-14", "2027-06-14", true, id);
  const p = plan({ moments });
  const [wis, ned] = [p.exams.find((e) => e.subject === "Wiskunde" && e.classIds.includes("1a"))!, p.exams.find((e) => e.subject === "Nederlands")!];
  const texts = examIssues(s, {
    ...p,
    slots: [
      { examId: wis.id, momentId: moments[0].id },
      { examId: ned.id, momentId: moments[0].id },
    ],
  }).map((i) => i.text);
  assert.ok(texts.includes("1A heeft maandag 14 juni 2027, voormiddag twee examens: Wiskunde en Nederlands."), texts.join("\n"));
  assert.ok(texts.includes("1A heeft op maandag 14 juni 2027 2 examens, er mogen er 1."));
});

test("bewaren: geldige momenten, klassen en examens", () => {
  const s = school();
  const p = plan();
  const ok = cleanExamPlan(s, { ...p, name: "", exams: [...p.exams, { id: "weg", subject: "Latijn", classIds: ["9z"], hours: 4 }], slots: [{ examId: "weg", momentId: p.moments[0].id }] });
  assert.ok(ok.ok);
  assert.equal(ok.value.name, "Examens");
  assert.equal(ok.value.exams.length, p.exams.length, "een examen zonder bestaande klas valt weg");
  assert.deepEqual(ok.value.slots, []);
  assert.equal(cleanExamPlan(s, { ...p, moments: [p.moments[0], { ...p.moments[0], id: "ander" }] }).ok, false, "hetzelfde moment twee keer");
  assert.equal(cleanExamPlan(s, { ...p, perDay: 3 }).ok, false);
  assert.equal(pruneExamPlan({ ...s, classes: s.classes.filter((c) => c.id !== "2a") }, p).exams.some((e) => e.classIds.includes("2a")), false);
  assert.deepEqual(sortedMoments({ moments: [{ id: "b", date: "2027-06-14", part: "namiddag" }, { id: "a", date: "2027-06-14", part: "voormiddag" }] }).map((m) => m.id), ["a", "b"]);
});

test("een grote school: 24 klassen met elk 8 examens in twee weken", () => {
  const classes = Array.from({ length: 24 }, (_, i) => ({ id: `k${i}`, name: `${Math.floor(i / 4) + 1}${"ABCD"[i % 4]}`, size: 20 }));
  const subjects = ["Wiskunde", "Nederlands", "Frans", "Engels", "Geschiedenis", "Aardrijkskunde", "Biologie", "Fysica"];
  const lessons = classes.flatMap((c) => subjects.map((sub, j) => lesson(`${c.id}-${j}`, sub, ["an"], [c.id], j < 4 ? 4 : 2)));
  const s = { ...school(), classes, lessons, grid: { ...school().grid, holidays: [] } } as SchoolData;
  const p: ExamPlan = { ...emptyExamPlan(), moments: momentsBetween(s, "2027-06-07", "2027-06-18", false, id), exams: examsFromLessons(s, { minHours: 2, together: true }, id) };
  assert.equal(p.exams.length, 6 * 8, "per leerjaar één examen per vak");
  const result = planExams(s, p);
  assert.deepEqual(result.unplaced, []);
  const done = { ...p, slots: result.slots };
  assert.deepEqual(examIssues(s, done), []);
  // Acht examens op tien lesdagen: vier op vijf dagen na elkaar geeft per week minstens twee keer twee
  // dagen na elkaar. 24 klassen x 2 weken x 2 = 96 is het minimum.
  assert.ok(examStreaks(s, done) <= 24 * 4, `${examStreaks(s, done)} keer twee dagen na elkaar`);
});

test("de demoschool: zes examens op negen dagen geeft maar één keer twee dagen na elkaar", async () => {
  const demo = (await import("../data/demo-school.json")).default as unknown as SchoolData;
  const p: ExamPlan = {
    ...emptyExamPlan(),
    moments: momentsBetween(demo, "2027-06-14", "2027-06-24", false, id),
    exams: [...examsFromLessons(demo, { minHours: 3, together: true }, id), { id: "p", subject: "Projectwerk", classIds: [demo.classes[0].id], hours: 0 }],
  };
  const result = planExams(demo, p);
  assert.deepEqual(result.unplaced, []);
  assert.equal(examStreaks(demo, { ...p, slots: result.slots }), 1, "alleen de klas met zes examens kan het niet vermijden");
});

test("toezichten tijdens de examens: eerlijk verdeeld, nooit twee klassen tegelijk", () => {
  const s = school();
  // Carla werkt deeltijds en is op maandag niet op school; Dirk is begeleider en doet niet mee.
  s.teachers.push(
    { ...teacher("carla", "Carla"), unavailable: [{ day: 0, period: 0 }] },
    { ...teacher("dirk", "Dirk"), role: "begeleider" },
  );
  const p = plan();
  const done = { ...p, slots: planExams(s, p).slots };
  const seats = examSeats(done);
  assert.equal(seats.length, 6, "1A en 1B samen twee keer, 2A twee keer");
  const { duties, open } = planExamDuties(s, done);
  assert.deepEqual(open, []);
  assert.equal(duties.length, 6);
  const withDuties = { ...done, duties };
  assert.deepEqual(examDutyIssues(s, withDuties), []);
  const counts = ["an", "bert", "carla"].map((t) => teacherExamDuties(withDuties, t).length);
  assert.deepEqual(counts, [2, 2, 2], "elk evenveel");
  assert.equal(teacherExamDuties(withDuties, "dirk").length, 0, "begeleiders niet");
  const monday = done.moments.find((m) => m.date === "2027-06-14")!;
  assert.equal(canSupervise(s, "carla", monday), false);
  assert.equal(canSupervise(s, "carla", { ...monday, date: "2027-06-15" }), true);
  assert.ok(!duties.some((d) => d.teacherId === "carla" && d.momentId === monday.id));
  // Een toezicht met de hand vastzetten blijft staan.
  const first = seats[0];
  const kept = planExamDuties(s, done, [{ momentId: first.momentId, classId: first.classId, teacherId: "bert" }]);
  assert.equal(kept.duties.find((d) => d.momentId === first.momentId && d.classId === first.classId)?.teacherId, "bert");
  // Problemen: twee klassen tegelijk, of op een dag dat iemand er niet is.
  const both = seats.filter((x) => x.momentId === first.momentId);
  const texts = examDutyIssues(s, { ...done, duties: both.map((x) => ({ momentId: x.momentId, classId: x.classId, teacherId: "carla" })) });
  assert.ok(texts.some((t) => t.startsWith("Carla houdt ") && t.includes(" toezicht bij ")) || both.length === 1, texts.join("\n"));
  // Bewaren: een toezicht bij een klas zonder examen op dat moment valt weg.
  const clean = cleanExamPlan(s, { ...withDuties, duties: [...duties, { momentId: first.momentId, classId: "zz", teacherId: "an" }] });
  assert.ok(clean.ok);
  assert.equal(clean.value.duties?.length, 6);
  // In Excel: een blad met elk toezicht.
  const sheets = examSheets(s, withDuties);
  assert.deepEqual(sheets.map((x) => x.name), ["Examenrooster", "Lijst", "Toezichten en lokalen"]);
  assert.equal(sheets[2].rows.length, 7);
  assert.equal(examSheets(s, done).length, 2, "zonder toezichten geen blad");
});

test("lokalen tijdens de examens: eigen lokaal, anders een gewoon klaslokaal waar de klas in past", () => {
  const s = school();
  s.rooms = [
    { id: "r1", name: "R1", type: "klas", capacity: 28 },
    { id: "r2", name: "R2", type: "klas", capacity: 28 },
    { id: "lab", name: "Labo", type: "labo", capacity: 28 },
    { id: "hal", name: "Sporthal", type: "sport", capacity: 60 },
  ];
  s.lessons = s.lessons.map((l) => ({ ...l, room_type: "klas" }));
  s.classes = s.classes.map((c) => (c.id === "2a" ? { ...c, home_room_id: "r2" } : c));
  const p = plan();
  const done = { ...p, slots: planExams(s, p).slots };
  const { rooms, open } = planExamRooms(s, done);
  assert.deepEqual(open, []);
  assert.equal(rooms.length, examSeats(done).length);
  // 2A zit altijd in haar eigen lokaal R2; niemand anders zit daar als 2A examen heeft.
  for (const r of rooms.filter((r) => r.classId === "2a")) assert.equal(r.roomId, "r2");
  // Nooit twee klassen tegelijk in één lokaal, en eerst de gewone klaslokalen.
  const keys = rooms.map((r) => `${r.roomId}#${r.momentId}`);
  assert.equal(new Set(keys).size, keys.length);
  const withRooms = { ...done, rooms };
  assert.deepEqual(examRoomIssues(s, withRooms), []);
  // 1A en 1B (elk 10) samen in R1 kan; met 20 leerlingen elk niet meer.
  const both = examSeats(done).filter((x) => x.classId !== "2a" && x.momentId === examSeats(done).find((y) => y.classId === "1a")!.momentId);
  assert.equal(both.length, 2);
  const shared = { ...done, rooms: both.map((x) => ({ momentId: x.momentId, classId: x.classId, roomId: "r1" })) };
  assert.deepEqual(examRoomIssues(s, shared), []);
  s.classes = s.classes.map((c) => ({ ...c, size: 20 }));
  assert.match(examRoomIssues(s, shared)[0], /^R1 is .* te klein voor 1A en 1B \(40 leerlingen, plaats voor 28\)\.$/);
  // Een lokaal met de hand gekozen blijft staan; een lokaal dat niet bestaat valt weg bij bewaren.
  const kept = planExamRooms(s, done, [{ momentId: both[0].momentId, classId: both[0].classId, roomId: "hal" }]);
  assert.equal(examRoomOf({ rooms: kept.rooms }, both[0].momentId, both[0].classId), "hal");
  const clean = cleanExamPlan(s, { ...withRooms, rooms: [...rooms, { momentId: both[0].momentId, classId: "2a", roomId: "weg" }] });
  assert.ok(clean.ok);
  assert.equal(clean.value.rooms?.length, rooms.length);
});
