import assert from "node:assert/strict";
import { test } from "node:test";
import { teacherChanges, movedHours } from "./compare";
import { publishedMail } from "./mail-templates";
import type { SchoolData } from "./school-schema";
import type { Placement } from "./types";

const data = {
  grid: { days: ["Maandag", "Dinsdag"], periods: ["8:25", "9:15", "10:20"], closed: [] },
  teachers: [
    { id: "an", name: "An", unavailable: [], wishes: [] },
    { id: "bert", name: "Bert", unavailable: [], wishes: [] },
  ],
  classes: [{ id: "1a", name: "1A", size: 8, unavailable: [] }],
  rooms: [
    { id: "r1", name: "A101", capacity: 20, type: "klas" },
    { id: "r2", name: "A102", capacity: 20, type: "klas" },
  ],
  lessons: [
    { id: "wisk", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 2, room_type: "klas" },
    { id: "frans", subject: "Frans", teacher_ids: ["an"], class_ids: ["1a"], hours: 1, room_type: "klas" },
    { id: "lo", subject: "LO", teacher_ids: ["bert"], class_ids: ["1a"], hours: 1, room_type: "klas" },
  ],
} as unknown as SchoolData;

const p = (lesson_id: string, day: number, period: number, room_id = "r1"): Placement => ({ lesson_id, day, period, room_id });

test("wat er voor één leerkracht verandert: verschoven, ander lokaal, en niets van collega's", () => {
  const before = [p("wisk", 0, 0), p("wisk", 0, 1), p("frans", 1, 0), p("lo", 1, 2)];
  const after = [p("wisk", 0, 0), p("wisk", 1, 1), p("frans", 1, 0, "r2"), p("lo", 0, 2)];
  assert.deepEqual(
    teacherChanges(data, before, after, "an").map((c) => c.text),
    ["Wiskunde (1A): niet meer maandag het 2de uur, wel dinsdag het 2de uur", "Frans (1A), dinsdag het 1ste uur: in A102 in plaats van A101"],
  );
  assert.deepEqual(teacherChanges(data, before, before, "an"), []);
  assert.deepEqual(teacherChanges(data, [], [p("frans", 0, 2)], "an").map((c) => c.text), ["Frans (1A): erbij maandag het 3de uur"]);
  assert.deepEqual(teacherChanges(data, [p("frans", 0, 2)], [], "an").map((c) => c.text), ["Frans (1A): valt weg maandag het 3de uur"]);
});

test("de mail bij het publiceren noemt de eigen wijzigingen, of zegt dat er niets verandert", () => {
  const url = "https://roostr.example/scholen/x";
  const generic = publishedMail({ name: "An", schoolName: "Sint-Jozef", url });
  assert.ok(!generic.text.includes("verandert"));
  assert.match(publishedMail({ name: "An", schoolName: "Sint-Jozef", url, changes: [] }).text, /Voor jou verandert er niets tegenover het vorige rooster\./);
  const one = publishedMail({ name: "An", schoolName: "Sint-Jozef", url, changes: ["Frans (1A): erbij maandag het 3de uur"] });
  assert.match(one.text, /Dit verandert er voor jou:\n- Frans \(1A\): erbij maandag het 3de uur\n/);
  assert.ok(one.html.includes("- Frans (1A): erbij maandag het 3de uur"));
  const many = publishedMail({ name: "An", schoolName: "Sint-Jozef", url, changes: Array.from({ length: 14 }, (_, i) => `Wijziging ${i + 1}`) });
  assert.match(many.text, /\(14 wijzigingen\)/);
  assert.ok(many.text.includes("- Wijziging 12") && !many.text.includes("- Wijziging 13"));
  assert.match(many.text, /En nog 2 wijzigingen: je ziet ze allemaal in Roostr\./);
});

test("de mail bij een roosterwissel noemt de datum", () => {
  const mail = publishedMail({ name: "An", schoolName: "Sint-Jozef", url: "https://roostr.example/scholen/x", changes: ["Frans (1A): erbij maandag het 3de uur"], from: "maandag 22 februari 2027" });
  assert.equal(mail.subject, "Vanaf maandag 22 februari 2027 geldt een nieuw rooster in Sint-Jozef");
  assert.match(mail.text, /Vanaf maandag 22 februari 2027 geldt een nieuw lessenrooster in Sint-Jozef\. Tot dan blijft het huidige rooster gelden\./);
  assert.match(mail.text, /Dit verandert er voor jou:/);
});

test("verschoven lesuren: alleen wat op een ander moment staat, per lesopdracht", () => {
  const before = [
    { lesson_id: "a", day: 0, period: 0, room_id: "r1" },
    { lesson_id: "a", day: 1, period: 2, room_id: "r1" },
    { lesson_id: "b", day: 0, period: 1, room_id: "r2" },
  ];
  const after = [
    { lesson_id: "a", day: 0, period: 0, room_id: "r2" }, // ander lokaal, zelfde moment: niet verschoven
    { lesson_id: "a", day: 3, period: 2, room_id: "r1" },
    { lesson_id: "b", day: 1, period: 2, room_id: "r2" }, // waar a stond: wel verschoven voor b
  ];
  assert.deepEqual([...movedHours(before, after)].sort(), ["a@3-2", "b@1-2"]);
  assert.equal(movedHours(after, after).size, 0);
});
