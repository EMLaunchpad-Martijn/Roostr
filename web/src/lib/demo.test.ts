import assert from "node:assert/strict";
import { test } from "node:test";
import { demoBuso, demoSchool } from "./demo";
import { parseSchoolData } from "./school-schema";

for (const [label, school] of [["1ste graad", demoSchool], ["BuSO", demoBuso]] as const) {
  test(`de demoschool ${label} is geldig en past in een week`, () => {
    const { name: _name, ...data } = school;
    void _name;
    const parsed = parseSchoolData(data);
    assert.ok(parsed.ok, parsed.ok ? "" : parsed.error);
    const teachers = new Set(data.teachers.map((t) => t.id));
    const classes = new Set(data.classes.map((c) => c.id));
    const types = new Set(data.rooms.map((r) => r.type));
    for (const l of data.lessons) {
      assert.ok(l.teacher_ids.every((t) => teachers.has(t)), `${l.id}: onbekende leerkracht`);
      assert.ok(l.class_ids.every((c) => classes.has(c)), `${l.id}: onbekende klas`);
      assert.ok(types.has(l.room_type), `${l.id}: geen lokaal van type ${l.room_type}`);
    }
    const slots = data.grid.days.length * data.grid.periods.length - data.grid.closed.length;
    for (const c of data.classes) {
      // Lessen in dezelfde cluster staan tegelijk: die tellen één keer.
      const own = data.lessons.filter((l) => l.class_ids.includes(c.id));
      const clusters = new Map<string, number>();
      for (const l of own) if (l.cluster) clusters.set(l.cluster, Math.max(clusters.get(l.cluster) ?? 0, l.hours));
      const hours = own.filter((l) => !l.cluster).reduce((n, l) => n + l.hours, 0) + [...clusters.values()].reduce((a, b) => a + b, 0);
      assert.ok(hours <= slots - (c.unavailable?.length ?? 0), `${c.name}: ${hours} lesuren passen niet`);
    }
  });
}

test("de BuSO-demo heeft ateliers in blokken van vier, een opvoeder, therapeuten en stage", () => {
  assert.ok(demoBuso.lessons.some((l) => l.block_size === 4 && (l.double_periods ?? 0) > 0));
  assert.ok(demoBuso.teachers.some((t) => t.role === "begeleider"));
  assert.equal(demoBuso.teachers.filter((t) => t.role === "therapeut").length, 2);
  assert.ok(demoBuso.classes.some((c) => (c.unavailable?.length ?? 0) === 8), "een klas is een hele dag op stage");
  // "Een vak elke dag op hetzelfde lesuur" staat niet aan: daarmee rekent de rekendienst een minuut in plaats van seconden.
  assert.equal(demoBuso.weights?.lesson_same_period, undefined);
  assert.equal(demoBuso.weights?.titular_first, 3, "de dag begint liefst bij de klastitularis");
  for (const c of demoBuso.classes) {
    assert.ok(c.titular_id, `${c.name} heeft een klastitularis`);
    assert.ok(demoBuso.lessons.some((l) => l.class_ids.includes(c.id) && l.teacher_ids.includes(c.titular_id!)), `${c.name}: de titularis geeft er les`);
  }
});

test("de BuSO-demo begint met begeleidingen en stages die kloppen met de demogegevens", async () => {
  const { demoBuso, demoBusoPlans } = await import("./demo");
  const { cleanCarePlan } = await import("./care");
  const { cleanStagePlan, stageDates } = await import("./stages");
  const school = demoBuso as unknown as import("./school-schema").SchoolData;
  const plans = demoBusoPlans("2026-12-18");
  const care = cleanCarePlan(school, plans.care);
  assert.ok(care.ok && care.value.items.length === 4, JSON.stringify(care));
  assert.equal(care.value.away?.length, 1, "één leerling die niet altijd op school is");
  const ij = care.value.items.find((i) => i.label === "I.J.")!;
  assert.ok(ij.pair && ij.from === "2026-12-31" && ij.until === "2027-02-18", "twee lesuren na elkaar, voor een tijd");
  const { awayAt } = await import("./care");
  const cd = care.value.items.find((i) => i.label === "C.D.")!;
  assert.ok(awayAt(care.value, cd, { day: 0, period: 1 }), "C.D. is op maandagvoormiddag niet op school");
  assert.equal(awayAt(care.value, cd, { day: 1, period: 1 }), undefined);
  const stages = cleanStagePlan(school, plans.stages);
  assert.ok(stages.ok && stages.value.placements.length === 2, JSON.stringify(stages));
  // Op donderdag, over twee weken, acht weken lang (de kerstvakantie van de demo telt niet mee).
  const [first] = plans.stages.placements;
  assert.equal(first.start, "2026-12-31");
  assert.equal(first.end, "2027-02-18");
  assert.ok(stageDates(school, first).length > 0);
  assert.equal(new Date(`${first.start}T00:00:00Z`).getUTCDay(), 4);
  assert.equal(demoBusoPlans("2027-01-04").stages.placements[0].start, "2027-01-21", "vanaf een maandag");
});
