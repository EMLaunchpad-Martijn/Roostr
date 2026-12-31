import { z } from "zod";
import { blockLabel, blockSize } from "./blocks";
import { checkSitePlan, dropMissingRooms, sitePlanSchema, type SitePlan } from "./site-plan";
import type { School } from "./types";
import { maxWeight, weightRules, type WeightKey } from "./weights";

export type SchoolData = Omit<School, "name">;

// Bovengrenzen: ruim genoeg voor een grote school, klein genoeg om misbruik te stoppen.
const id = z.string().min(1).max(64);
const name = z.string().trim().min(1, "Een naam mag niet leeg zijn.").max(80);
const campus = z.string().trim().max(40);
const slot = z.object({ day: z.number().int().min(0).max(6), period: z.number().int().min(0).max(15) });

// Een echte kalenderdag: 2027-02-30 bestaat niet.
const isoDay = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, "Dit is geen geldige datum.");

export const schoolDataSchema = z.object({
  grid: z.object({
    days: z.array(name).min(1).max(7),
    periods: z.array(z.string().trim().min(1).max(20)).min(1).max(16),
    closed: z.array(slot).max(112),
    breaks_after: z.array(z.number().int().min(0).max(15)).max(16).optional(),
    lunch_after: z.number().int().min(0).max(15).optional(),
    lunch_window: z.array(z.number().int().min(0).max(15)).max(16).optional(),
    a_week_start: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullish(),
    holidays: z
      .array(
        z
          .object({
            name: z.string().trim().max(80),
            start: isoDay,
            end: isoDay,
            part: z.enum(["voormiddag", "namiddag"]).nullish(),
            class_ids: z.array(id).max(200).nullish(),
            weekdays: z.array(z.number().int().min(0).max(6)).max(7).nullish(),
          })
          .refine((h) => h.start <= h.end, "Een vrije periode eindigt niet vóór ze begint."),
      )
      .max(100)
      .optional(),
    ab_skip_holidays: z.boolean().optional(),
    campus_switch_in_break: z.boolean().optional(),
  }),
  teachers: z
    .array(
      z.object({
        id,
        name,
        unavailable: z.array(slot).max(112),
        wishes: z.array(z.object({ slot, weight: z.number().int().min(1).max(10) })).max(112),
        max_periods_per_day: z.number().int().min(1).max(16).nullish(),
        max_days_per_week: z.number().int().min(1).max(7).nullish(),
        max_consecutive: z.number().int().min(1).max(16).nullish(),
        min_periods_per_day: z.number().int().min(1).max(16).nullish(),
        free_half_days: z.number().int().min(1).max(10).nullish(),
        home_room_id: id.nullish(),
        target_hours: z.number().int().min(1).max(60).nullish(),
        role: z.enum(["leerkracht", "begeleider", "therapeut"]).nullish(),
        // De afkorting of roostercode (bv. PEE), voor de export naar Untis en schoolplatformen.
        code: z.string().trim().max(20).nullish(),
      }),
    )
    .max(400),
  classes: z
    .array(
      z.object({
        id,
        name,
        size: z.number().int().min(0).max(500),
        max_periods_per_day: z.number().int().min(1).max(16).nullish(),
        titular_id: id.nullish(),
        full_days: z.boolean().optional(),
        home_room_id: id.nullish(),
        campus: campus.nullish(),
        // Lesuren waarop de klas niet op school is (stage, zwemmen elders).
        unavailable: z.array(slot).max(112).optional(),
        // Lesuren waarop de klas liever geen les heeft (zachte regel).
        wishes: z.array(z.object({ slot, weight: z.number().int().min(1).max(10) })).max(112).optional(),
      }),
    )
    .max(300),
  rooms: z
    .array(
      z.object({
        id,
        name,
        type: z.string().trim().min(1).max(30),
        capacity: z.number().int().min(0).max(2000),
        campus: campus.nullish(),
        // Lesuren waarop het lokaal elke week niet beschikbaar is (bv. de sporthal van de gemeente).
        unavailable: z.array(slot).max(112).optional(),
      }),
    )
    .max(400),
  lessons: z
    .array(
      z.object({
        id,
        subject: name,
        // Leeg: de leerkracht is nog niet gekozen (of de plaats is vacant). De les krijgt wel een plaats.
        teacher_ids: z.array(id).max(6),
        class_ids: z.array(id).min(1, "Een lesopdracht heeft een klas nodig.").max(20),
        hours: z.number().int().min(1).max(40),
        room_type: z.string().trim().min(1).max(30),
        room_ids: z.array(id).max(50).nullish(),
        size: z.number().int().min(0).max(2000).nullish(),
        max_per_day: z.number().int().min(1).max(16).nullish(),
        double_periods: z.number().int().min(0).max(20).optional(),
        block_size: z.number().int().min(2).max(4).optional(),
        blocks_same_day: z.boolean().optional(),
        cluster: z.string().trim().max(40).nullish(),
        week: z.enum(["A", "B"]).nullish(),
        moment: z.enum(["voormiddag", "namiddag", "enkel_voormiddag", "enkel_namiddag"]).nullish(),
        // Lesuren (op elke dag) waarop de les nooit staat.
        not_periods: z.array(z.number().int().min(0).max(15)).max(16).optional(),
        // Dagen waarop de les nooit staat.
        not_days: z.array(z.number().int().min(0).max(6)).max(7).optional(),
        // Lessen van een klas met dezelfde naam staan nooit op dezelfde dag.
        day_group: z.string().trim().max(40).nullish(),
      }),
    )
    .max(6000),
  // Strafpunten per zachte regel; wat ontbreekt, krijgt de standaard.
  weights: z
    .object(Object.fromEntries(weightRules.map((rule) => [rule.key, z.number().int().min(0).max(maxWeight)])) as Record<WeightKey, z.ZodNumber>)
    .partial()
    .nullish(),
  site: sitePlanSchema.nullish(),
});

export type ParseResult = { ok: true; data: SchoolData } | { ok: false; error: string };

const sectionLabels: Record<string, string> = {
  grid: "Dagindeling",
  teachers: "Leerkrachten",
  classes: "Klassen",
  rooms: "Lokalen",
  lessons: "Lesopdrachten",
  weights: "Voorkeuren",
  site: "Plattegrond",
};

/** Controleert vorm én verwijzingen. De foutmelding is bedoeld voor de gebruiker. */
export function parseSchoolData(input: unknown): ParseResult {
  const parsed = schoolDataSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const [section, index] = issue.path;
    const where = sectionLabels[String(section)] ?? "Gegevens";
    const row = typeof index === "number" ? `, rij ${index + 1}` : "";
    const known = /[.!]$/.test(issue.message) && !/^(Invalid|Too|Expected)/.test(issue.message);
    return { ok: false, error: `${where}${row}: ${known ? issue.message : "een waarde ontbreekt of klopt niet."}` };
  }
  const data = parsed.data as SchoolData;
  if (data.site) {
    // Een verwijderd lokaal verdwijnt ook van de plattegrond; de plaats blijft staan.
    data.site = dropMissingRooms(data.site as SitePlan, data.rooms);
    const problem = checkSitePlan(data.site, data.rooms);
    if (problem) return { ok: false, error: `Plattegrond: ${problem}` };
  }

  for (const [label, list] of [
    ["leerkracht", data.teachers],
    ["klas", data.classes],
    ["lokaal", data.rooms],
    ["lesopdracht", data.lessons],
  ] as const) {
    const seen = new Set<string>();
    for (const item of list) {
      if (seen.has(item.id)) return { ok: false, error: `Er zijn twee keer dezelfde ${label} (id ${item.id}).` };
      seen.add(item.id);
    }
  }
  const teacherIds = new Set(data.teachers.map((t) => t.id));
  const classIds = new Set(data.classes.map((c) => c.id));
  const roomIds = new Set(data.rooms.map((r) => r.id));
  for (const lesson of data.lessons) {
    if (lesson.teacher_ids.some((t) => !teacherIds.has(t))) {
      return { ok: false, error: `Lesopdracht ${lesson.subject} verwijst naar een leerkracht die niet bestaat.` };
    }
    if (lesson.class_ids.some((c) => !classIds.has(c))) {
      return { ok: false, error: `Lesopdracht ${lesson.subject} verwijst naar een klas die niet bestaat.` };
    }
    if (lesson.room_ids?.some((r) => !roomIds.has(r))) {
      return { ok: false, error: `Lesopdracht ${lesson.subject} verwijst naar een lokaal dat niet bestaat.` };
    }
  }
  for (const h of data.grid.holidays ?? []) {
    if (h.class_ids?.some((c) => !classIds.has(c))) {
      return { ok: false, error: `De vrije periode ${h.name || h.start} verwijst naar een klas die niet bestaat.` };
    }
  }
  for (const c of data.classes) {
    if (c.titular_id && !teacherIds.has(c.titular_id)) {
      return { ok: false, error: `${c.name} heeft een klastitularis die niet bestaat.` };
    }
  }
  for (const owner of [...data.teachers, ...data.classes]) {
    if (owner.home_room_id && !roomIds.has(owner.home_room_id)) {
      return { ok: false, error: `${owner.name} verwijst naar een lokaal dat niet bestaat.` };
    }
  }
  for (const lesson of data.lessons) {
    const blocks = lesson.double_periods ?? 0;
    if (blocks * blockSize(lesson) > lesson.hours) {
      return { ok: false, error: `${lesson.subject} heeft ${lesson.hours} uur per week; daar passen geen ${blockLabel(blocks, blockSize(lesson))} in.` };
    }
  }
  const nDays = data.grid.days.length;
  const nPeriods = data.grid.periods.length;
  const inGrid = (s: { day: number; period: number }) => s.day < nDays && s.period < nPeriods;
  const slots = [
    ...data.grid.closed,
    ...data.teachers.flatMap((t) => [...t.unavailable, ...t.wishes.map((w) => w.slot)]),
    ...data.classes.flatMap((c) => [...(c.unavailable ?? []), ...(c.wishes ?? []).map((w) => w.slot)]),
    ...data.rooms.flatMap((r) => r.unavailable ?? []),
  ];
  if (!slots.every(inGrid)) return { ok: false, error: "Een lesuur valt buiten de dagindeling." };
  if (data.lessons.some((l) => (l.not_periods ?? []).some((p) => p >= nPeriods))) {
    return { ok: false, error: "Een lesuur bij \"Niet op\" valt buiten de dagindeling." };
  }
  if (data.lessons.some((l) => (l.not_days ?? []).some((d) => d >= nDays))) {
    return { ok: false, error: "Een dag bij \"Niet op\" valt buiten de dagindeling." };
  }
  return { ok: true, data };
}
