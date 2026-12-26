import assert from "node:assert/strict";
import { test } from "node:test";
import demo from "../data/demo-school.json";
import { BACKUP_FORMAT, BACKUP_VERSION, backupFileName, backupSummary, readBackup, type Backup } from "./backup";
import { cleanPins, cleanPlacements, cleanScheduleInput, cleanScore } from "./schedule-clean";
import { parseSchoolData } from "./school-schema";

const data = (() => {
  const { name: _name, ...rest } = structuredClone(demo);
  void _name;
  const parsed = parseSchoolData(rest);
  assert.ok(parsed.ok);
  return parsed.data;
})();

function sample(): Backup {
  const lesson = data.lessons[0];
  const room = data.rooms[0];
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: "2026-12-18T10:00:00.000Z",
    school: { name: "Sint-Jozefscollege" },
    users: [
      { id: "u1", email: "Ria@Example.com", name: "Ria" },
      { id: "u2", email: "an@example.com", name: "An" },
    ],
    members: [
      { userId: "u1", role: "beheerder" },
      { userId: "u2", role: "leerkracht" },
    ],
    teacherLinks: [{ userId: "u2", teacherId: data.teachers[0].id }],
    data: { data: structuredClone(data), version: 7, requireApproval: true, wishFrom: "2026-05-01", wishUntil: "2026-05-31" },
    schedules: [
      {
        id: "s1",
        name: "Versie 1",
        status: "gepubliceerd",
        placements: [{ lesson_id: lesson.id, day: 0, period: 0, room_id: room.id }],
        pins: [],
        score: { penalty: 12, class_gaps: 0, class_late_starts: 0, teacher_gaps: 1, spread: 0, wishes_broken: 0, room_misses: 0 },
        dataVersion: 7,
        createdAt: "2026-12-01T09:00:00.000Z",
        createdBy: "u1",
        approvedAt: null,
        approvedBy: null,
        validFrom: null,
      },
    ],
    comments: [{ scheduleId: "s1", userId: "u1", kind: "opmerking", body: "Ziet er goed uit", about: null, createdAt: "2026-12-01T10:00:00.000Z" }],
    wishes: [],
    days: [],
    duty: null,
    care: null,
    stages: {
      placements: [{ id: "p1", label: "L.V.", classId: data.classes[0].id, place: "Bakkerij Smet", town: "Brugge", start: "2027-02-01", end: "2027-02-26", weekdays: [1], mentorId: data.teachers[0].id, visits: 2, length: 2 }],
      visits: [{ id: "v1", placementId: "p1", date: "2027-02-02", from: 2, to: 3, teacherId: data.teachers[0].id }],
    },
    meetings: null,
    council: null,
    parentEvening: null,
    exams: null,
    activities: null,
    pictos: null,
    testLimits: { perDay: 2, perWeek: 5, freePeriods: [] },
    logo: null,
    hiddenPages: ["stages", "examens"],
    twoFactor: "beheer",
    bookings: [{ date: "2027-01-12", roomId: room.id, period: 2, userId: "u2", note: "Toets", createdAt: "2026-12-10T08:00:00.000Z" }],
    swaps: [],
    tests: [{ date: "2027-01-13", period: 1, classIds: [data.classes[0].id], subject: "Wiskunde", kind: "toets", title: "Breuken", teacherId: null, createdBy: "u2", createdAt: "2026-12-10T08:00:00.000Z" }],
  };
}

test("een back-up leest zichzelf terug in, zonder iets te verliezen", () => {
  const original = sample();
  const read = readBackup(JSON.stringify(original));
  assert.ok(read.ok, read.ok ? "" : read.error);
  assert.deepEqual(read.dropped, []);
  // E-mailadressen in kleine letters, verder dezelfde inhoud.
  assert.equal(read.backup.users[0].email, "ria@example.com");
  assert.deepEqual({ ...read.backup, users: original.users }, original);
  // Een oudere back-up zonder de onderdelen van de bovenbalk: alles staat erin.
  const { hiddenPages: _hidden, twoFactor: _twoFactor, ...older } = original;
  const olderRead = readBackup(JSON.stringify(older));
  assert.ok(olderRead.ok && olderRead.backup.hiddenPages.length === 0 && _hidden.length === 2);
  assert.ok(olderRead.ok && olderRead.backup.twoFactor === "geen" && _twoFactor === "beheer");
  assert.equal(backupSummary(read.backup), `${data.classes.length} klassen, ${data.teachers.length} leerkrachten, 1 roosterversie en 2 leden van het team`);
});

test("geen back-up, een andere versie of kapotte gegevens: niets terugzetten", () => {
  assert.equal(readBackup("niet eens json").ok, false);
  assert.equal(readBackup(JSON.stringify({ format: "iets anders" })).ok, false);
  assert.match((readBackup(JSON.stringify({ ...sample(), version: 99 })) as { error: string }).error, /andere versie/);
  const broken = sample();
  (broken.data.data as unknown as { teachers: unknown }).teachers = "geen lijst";
  assert.match((readBackup(JSON.stringify(broken)) as { error: string }).error, /roostergegevens/);
});

test("wat niet klopt, valt weg en wordt genoemd", () => {
  const b = sample() as unknown as Record<string, unknown> & Backup;
  b.schedules.push({ ...b.schedules[0], id: "s2", placements: [{ lesson_id: "x", day: 99, period: 0, room_id: "r" }] });
  b.schedules.push({ ...b.schedules[0], id: "s3" });
  (b as Record<string, unknown>).duty = { posts: "kapot" };
  b.comments.push({ ...b.comments[0], scheduleId: "bestaat-niet" });
  b.bookings.push({ ...b.bookings[0], roomId: "geen-lokaal" });
  b.members.push({ userId: "onbekend", role: "beheerder" }, { userId: "u2", role: "baas" as never });
  b.schedules[0].createdBy = "onbekend";
  const read = readBackup(JSON.stringify(b));
  assert.ok(read.ok, read.ok ? "" : read.error);
  assert.deepEqual(read.dropped, ["1 roosterversie die niet klopte"]);
  assert.deepEqual(
    read.backup.schedules.map((s) => [s.id, s.status]),
    [
      ["s1", "gepubliceerd"],
      ["s3", "concept"],
    ],
    "hoogstens één gepubliceerde versie",
  );
  assert.equal(read.backup.schedules[0].createdBy, null, "een onbekende gebruiker wordt niemand");
  assert.equal(read.backup.comments.length, 1);
  assert.equal(read.backup.bookings.length, 1);
  assert.deepEqual(read.backup.members.map((m) => m.userId), ["u1", "u2"]);
  // Een plan dat niet klopt: weg, maar de rest blijft.
  const withDuty = sample() as unknown as Record<string, unknown>;
  withDuty.duty = "kapot";
  withDuty.logo = { mime: "image/png", base64: "bm9n" };
  const second = readBackup(JSON.stringify(withDuty));
  assert.ok(second.ok);
  assert.deepEqual(second.dropped, ["de toezichten", "het logo"]);
  assert.equal(second.backup.duty, null);
  assert.equal(second.backup.schedules.length, 1);
});

test("bestandsnaam van een back-up", () => {
  assert.equal(backupFileName("Sint-Jozefscollege Koksijde", "2026-12-18"), "roostr-back-up-sint-jozefscollege-koksijde-2026-12-18.json");
  assert.equal(backupFileName("École Ü", "2026-12-18"), "roostr-back-up-ecole-u-2026-12-18.json");
  assert.equal(backupFileName("!!!", "2026-12-18"), "roostr-back-up-school-2026-12-18.json");
});

test("een bewaard rooster wordt nagekeken", () => {
  assert.ok(cleanPlacements([{ lesson_id: "l", day: 0, period: 7, room_id: "" }]).ok, "een les zonder lokaal mag");
  assert.equal(cleanPlacements([{ lesson_id: "l", day: -1, period: 0, room_id: "r" }]).ok, false);
  assert.equal(cleanPlacements([{ lesson_id: "l", day: 0, period: 0 }]).ok, false);
  assert.equal(cleanPlacements("geen lijst").ok, false);
  assert.equal(cleanPlacements(Array.from({ length: 5001 }, () => ({ lesson_id: "l", day: 0, period: 0, room_id: "r" }))).ok, false);
  const extra = cleanPlacements([{ lesson_id: "l", day: 1, period: 2, room_id: "r", kwaad: "<script>" }]);
  assert.ok(extra.ok);
  assert.deepEqual(extra.value, [{ lesson_id: "l", day: 1, period: 2, room_id: "r" }]);
  assert.deepEqual(cleanPins(undefined), { ok: true, value: [] });
  assert.equal(cleanPins([{ lesson_id: "l", slot: { day: 0 } }]).ok, false);
  assert.deepEqual(cleanScore({ penalty: 3, spread: 1, raar: "x", __proto__x: 1 }), { penalty: 3, spread: 1 });
  assert.equal(cleanScore({ spread: 1 }), null);
  assert.equal(cleanScore(null), null);
  assert.ok(cleanScheduleInput({ placements: [], pins: [], score: null }).ok);
});

test("herinnering aan een back-up", async () => {
  const { backupAgeText, backupDue, reminderDays } = await import("./backup");
  assert.equal(reminderDays(undefined), null);
  assert.equal(reminderDays("0"), null);
  assert.equal(reminderDays("7"), 7);
  assert.equal(reminderDays("zeven"), null);
  const now = new Date("2026-12-18T13:00:00Z");
  assert.equal(backupDue(null, now, null), false, "zonder instelling nooit");
  assert.equal(backupDue(null, now, 7), true, "nog nooit een back-up");
  assert.equal(backupDue(new Date("2026-12-12T13:00:00Z"), now, 7), false);
  assert.equal(backupDue(new Date("2026-12-11T13:00:00Z"), now, 7), true);
  assert.equal(backupAgeText(null, now), "Nog geen back-up gedownload.");
  assert.equal(backupAgeText(new Date("2026-12-18T08:05:00Z"), now), "Laatste back-up: vandaag om 09.05.");
  assert.equal(backupAgeText(new Date("2026-12-17T22:30:00Z"), now), "Laatste back-up: gisteren om 23.30.");
  assert.equal(backupAgeText(new Date("2026-12-15T10:00:00Z"), now), "Laatste back-up: 3 dagen geleden (15 december).");
});
