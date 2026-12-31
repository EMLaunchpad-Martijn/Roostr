// Opvang bij springuren van klassen: een klas met een leeg lesuur tussen twee lessen (of, met busvervoer, een
// leeg lesuur tussen het eerste en het laatste lesuur) mag niet alleen blijven. Roostr zoekt die springuren in
// het gepubliceerde rooster en kiest er eerlijk een collega voor die dan op school is en geen les heeft.
import type { SchoolData } from "./school-schema";
import type { Placement, Teacher } from "./types";
import { inWeek, weeksOf, type Week } from "./weeks";

/** Een springuur van een klas, elke week of alleen in week A of B. */
export type ClassGap = { day: number; period: number; classId: string; week: Week | null };

/** Wie de klas op dat springuur opvangt. */
export type GapCover = ClassGap & { teacherId: string };

type Data = Pick<SchoolData, "grid" | "classes" | "lessons" | "teachers">;

export const sameGap = (a: ClassGap, b: ClassGap) => a.day === b.day && a.period === b.period && a.classId === b.classId && (a.week ?? null) === (b.week ?? null);
export const gapKey = (g: ClassGap) => `${g.classId}@${g.day}-${g.period}${g.week ? `-${g.week}` : ""}`;

/** Lesuren (per dag) waarop een klas in deze week les heeft. */
function classBusy(data: Data, placements: Placement[], classId: string, week: Week | null): Set<string> {
  const lessons = new Map(data.lessons.map((l) => [l.id, l]));
  const out = new Set<string>();
  for (const p of placements) {
    const lesson = lessons.get(p.lesson_id);
    if (lesson && lesson.class_ids.includes(classId) && inWeek(lesson, week)) out.add(`${p.day}-${p.period}`);
  }
  return out;
}

/**
 * De springuren van elke klas: lesuren zonder les tussen de eerste en de laatste les van de dag. Lesuren waarop de
 * klas niet op school is (stage) of de school dicht is, tellen niet. Met A- en B-weken komt een springuur dat in
 * beide weken valt één keer terug (week null), anders met de week erbij.
 */
export function classGaps(data: Data, placements: Placement[]): ClassGap[] {
  const out: ClassGap[] = [];
  const closed = new Set(data.grid.closed.map((s) => `${s.day}-${s.period}`));
  const weeks = weeksOf(data);
  for (const cls of data.classes) {
    const away = new Set((cls.unavailable ?? []).map((s) => `${s.day}-${s.period}`));
    const perWeek = weeks.map((week) => {
      const busy = classBusy(data, placements, cls.id, week);
      const gaps = new Set<string>();
      data.grid.days.forEach((_, day) => {
        const taken = data.grid.periods.map((_, p) => p).filter((p) => busy.has(`${day}-${p}`));
        if (taken.length < 2) return;
        for (let p = taken[0] + 1; p < taken[taken.length - 1]; p++) {
          const key = `${day}-${p}`;
          if (!busy.has(key) && !closed.has(key) && !away.has(key)) gaps.add(key);
        }
      });
      return gaps;
    });
    const all = new Set(perWeek.flatMap((g) => [...g]));
    for (const key of all) {
      const [day, period] = key.split("-").map(Number);
      const inAll = perWeek.every((g) => g.has(key));
      if (inAll) out.push({ day, period, classId: cls.id, week: null });
      else perWeek.forEach((g, i) => g.has(key) && out.push({ day, period, classId: cls.id, week: weeks[i] }));
    }
  }
  return out.sort((a, b) => a.day - b.day || a.period - b.period || a.classId.localeCompare(b.classId) || (a.week ?? "").localeCompare(b.week ?? ""));
}

/** De lesuren die een leerkracht in deze week op een dag geeft. */
function teacherPeriods(data: Data, placements: Placement[], teacherId: string, day: number, week: Week | null): number[] {
  const lessons = new Map(data.lessons.map((l) => [l.id, l]));
  return placements
    .filter((p) => p.day === day && lessons.get(p.lesson_id)?.teacher_ids.includes(teacherId) && inWeek(lessons.get(p.lesson_id)!, week))
    .map((p) => p.period);
}

const overlaps = (a: ClassGap, b: ClassGap) => a.day === b.day && a.period === b.period && (!a.week || !b.week || a.week === b.week);

export type CoverCandidate = { teacher: Teacher; score: number; reasons: string[]; count: number };

/**
 * Wie kan de klas op dit springuur opvangen: die dag op school (met les), op dat lesuur geen les, beschikbaar en
 * niet al bij een andere klas. Bovenaan wie de klas zelf les geeft, wie vlak ervoor of erna lesgeeft, een
 * begeleider, en wie nog weinig opvang heeft. Therapeuten zonder lessen komen niet in de lijst.
 */
export function coverCandidates(data: Data, placements: Placement[], covers: GapCover[], gap: ClassGap): CoverCandidate[] {
  const ofClass = new Set(data.lessons.filter((l) => l.class_ids.includes(gap.classId)).flatMap((l) => l.teacher_ids));
  const counts = coverCounts(covers);
  const busyElsewhere = new Set(covers.filter((c) => overlaps(c, gap) && c.classId !== gap.classId).map((c) => c.teacherId));
  const out: CoverCandidate[] = [];
  for (const teacher of data.teachers) {
    const mine = teacherPeriods(data, placements, teacher.id, gap.day, gap.week);
    if (mine.length === 0 || mine.includes(gap.period) || busyElsewhere.has(teacher.id)) continue;
    if (teacher.unavailable.some((s) => s.day === gap.day && s.period === gap.period)) continue;
    const reasons: string[] = [];
    let score = 0;
    if (ofClass.has(teacher.id)) {
      score += 3;
      reasons.push("geeft de klas les");
    }
    if (teacher.role === "begeleider") {
      score += 1;
      reasons.push("begeleider");
    }
    if (mine.includes(gap.period - 1) || mine.includes(gap.period + 1)) {
      score += 2;
      reasons.push(mine.includes(gap.period - 1) ? "geeft les net ervoor" : "geeft les net erna");
    } else if (!(mine.some((p) => p < gap.period) && mine.some((p) => p > gap.period))) {
      score -= 2;
      reasons.push(gap.period < Math.min(...mine) ? "begint later" : "is al klaar");
    }
    const count = counts.get(teacher.id) ?? 0;
    score -= count;
    reasons.push(count === 1 ? "1 keer opvang" : `${count} keer opvang`);
    out.push({ teacher, score, reasons, count });
  }
  return out.sort((a, b) => b.score - a.score || a.count - b.count || a.teacher.name.localeCompare(b.teacher.name, "nl"));
}

/** Hoe vaak iedereen in de week opvang heeft (een springuur in één week telt half). */
export function coverCounts(covers: GapCover[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const c of covers) out.set(c.teacherId, (out.get(c.teacherId) ?? 0) + (c.week ? 0.5 : 1));
  return out;
}

/** Zet wie een springuur opvangt; zonder leerkracht verdwijnt de opvang. */
export function setCover(covers: GapCover[], gap: ClassGap, teacherId: string | null): GapCover[] {
  const rest = covers.filter((c) => !sameGap(c, gap));
  return teacherId ? [...rest, { day: gap.day, period: gap.period, classId: gap.classId, week: gap.week, teacherId }] : rest;
}

/** Alleen opvang voor springuren die er nog zijn (na een nieuw rooster vallen de andere weg). */
export function currentCovers(data: Data, placements: Placement[], covers: GapCover[]): GapCover[] {
  const gaps = classGaps(data, placements);
  const teachers = new Set(data.teachers.map((t) => t.id));
  return covers.filter((c) => teachers.has(c.teacherId) && gaps.some((g) => sameGap(g, c)));
}

/** Vult elk springuur zonder opvang met de beste kandidaat; eerst de springuren met de minste kandidaten. */
export function distributeCovers(data: Data, placements: Placement[], covers: GapCover[]): GapCover[] {
  let next = currentCovers(data, placements, covers);
  const open = classGaps(data, placements).filter((g) => !next.some((c) => sameGap(c, g)));
  const order = open
    .map((gap) => ({ gap, options: coverCandidates(data, placements, next, gap).length }))
    .sort((a, b) => a.options - b.options || a.gap.day - b.gap.day || a.gap.period - b.gap.period);
  for (const { gap } of order) {
    const best = coverCandidates(data, placements, next, gap)[0];
    if (best) next = setCover(next, gap, best.teacher.id);
  }
  return next;
}

/** Wat niet klopt bij een opvang: de leerkracht heeft dan les, is niet op school of staat bij twee klassen. */
export function coverIssue(data: Data, placements: Placement[], covers: GapCover[], cover: GapCover): string | null {
  const name = data.teachers.find((t) => t.id === cover.teacherId)?.name ?? "Iemand";
  const mine = teacherPeriods(data, placements, cover.teacherId, cover.day, cover.week);
  if (mine.includes(cover.period)) return `${name} heeft dan zelf les.`;
  if (mine.length === 0) return `${name} heeft die dag geen les.`;
  if (covers.some((c) => c !== cover && c.teacherId === cover.teacherId && overlaps(c, cover) && c.classId !== cover.classId)) return `${name} vangt dan ook een andere klas op.`;
  return null;
}

/** De opvang van één leerkracht, in de volgorde van de week. */
export function coversOf(covers: GapCover[], teacherId: string): GapCover[] {
  return covers.filter((c) => c.teacherId === teacherId).sort((a, b) => a.day - b.day || a.period - b.period);
}

/** Leest de opvang uit wat de browser stuurt: alleen bestaande klassen, leerkrachten en lesuren. */
export function cleanCovers(data: Data, input: unknown): GapCover[] | { error: string } {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input)) return { error: "De opvang kon niet gelezen worden." };
  if (input.length > 500) return { error: "Te veel springuren met opvang." };
  const teachers = new Set(data.teachers.map((t) => t.id));
  const classes = new Set(data.classes.map((c) => c.id));
  const out: GapCover[] = [];
  for (const item of input) {
    const c = (item ?? {}) as Record<string, unknown>;
    const day = c.day;
    const period = c.period;
    if (typeof day !== "number" || typeof period !== "number" || !Number.isInteger(day) || !Number.isInteger(period)) continue;
    if (day < 0 || day >= data.grid.days.length || period < 0 || period >= data.grid.periods.length) continue;
    if (typeof c.classId !== "string" || !classes.has(c.classId)) continue;
    if (typeof c.teacherId !== "string") continue;
    if (!teachers.has(c.teacherId)) return { error: "Een opvang verwijst naar een leerkracht die niet meer bestaat." };
    const week: Week | null = c.week === "A" || c.week === "B" ? c.week : null;
    const gap = { day, period, classId: c.classId, week };
    if (out.some((x) => sameGap(x, gap))) continue;
    out.push({ ...gap, teacherId: c.teacherId });
  }
  return out;
}
