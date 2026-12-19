// De hulpmiddelen van de AI-assistent: zuivere functies over de schoolgegevens en
// het rooster op het scherm. Ze geven tekst terug die het model leest. Niets hier
// wijzigt iets; `wijziging_voorstellen` legt alleen een voorstel klaar.
import { availabilityOverview, tightSlots, type SlotAvailability } from "../availability-overview";
import { lunchPeriods, lunchText } from "../lunch";
import { momentLabel } from "../moments";
import { blockLabel, blockSize, maxBlocks } from "../blocks";
import { campusesOf, usesCampuses } from "../campuses";
import { classesOf, describePeriod, holidaysOf, scopeLabel } from "../holidays";
import { busiestWeekHours, usesWeeks } from "../weeks";
import {
  checkAllMoves,
  checkMove,
  findConflicts,
  lessonLabel,
  qualityReport,
  slotName,
  type MoveCheck,
  notDaysText,
  notPeriodsText,
} from "../schedule-check";
import type { SchoolData } from "../school-schema";
import { clashAdvice } from "../clash";
import type { Issue, Lesson, LessonMoment, Pin, Placement, Slot } from "../types";
import { defaultWeights, maxWeight, ownWeights, weightRules, weightsOf, type WeightKey } from "../weights";
import { describeProposal, type Proposal } from "./proposals";


export type AssistantContext = {
  schoolName: string;
  school: SchoolData;
  placements: Placement[] | null;
  pins: Pin[];
  // Wat de rekendienst meldde toen de laatste berekening geen rooster vond, of niets.
  lastIssues?: Pick<Issue, "message" | "rules">[] | null;
};

export type ToolError = { error: string };
const fail = (error: string): ToolError => ({ error });
const isError = (v: unknown): v is ToolError => typeof v === "object" && v !== null && "error" in v;

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(mevr|dhr|mevrouw|meneer|juf|meester|klas|lokaal)\b\.?/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Zoekt een naam: eerst exact, dan als begin, dan als deel. Meerdere of geen treffers geven een uitleg terug. */
function findByName<T extends { name: string }>(list: T[], query: string, what: string): T | ToolError {
  const q = norm(query);
  if (!q) return fail(`Geef de naam van ${what}.`);
  const exact = list.filter((x) => norm(x.name) === q);
  const starts = list.filter((x) => norm(x.name).startsWith(q));
  const part = list.filter((x) => norm(x.name).includes(q));
  const hits = exact.length ? exact : starts.length ? starts : part;
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) return fail(`"${query}" past bij meerdere: ${hits.map((h) => h.name).join(", ")}. Welke bedoel je?`);
  return fail(`Er is geen ${what} "${query}". Bestaande namen: ${list.map((x) => x.name).join(", ") || "geen"}.`);
}

function findDay(school: SchoolData, query: string | number): number | ToolError {
  const { days } = school.grid;
  if (typeof query === "number") return query >= 1 && query <= days.length ? query - 1 : fail(`Dag ${query} bestaat niet.`);
  const q = norm(query);
  const hits = days.map((d, i) => [norm(d), i] as const).filter(([d]) => q.length >= 2 && (d === q || d.startsWith(q)));
  return hits.length === 1 ? hits[0][1] : fail(`"${query}" is geen lesdag. De lesdagen zijn: ${days.join(", ")}.`);
}

function findPeriod(school: SchoolData, n: number): number | ToolError {
  return Number.isInteger(n) && n >= 1 && n <= school.grid.periods.length
    ? n - 1
    : fail(`Lesuur ${n} bestaat niet. Er zijn ${school.grid.periods.length} lesuren per dag.`);
}

function findLesson(school: SchoolData, subject: string, className: string, teacherName?: string): Lesson | ToolError {
  const cls = findByName(school.classes, className, "klas");
  if (isError(cls)) return cls;
  const q = norm(subject);
  let hits = school.lessons.filter((l) => l.class_ids.includes(cls.id) && norm(l.subject) === q);
  if (hits.length === 0) hits = school.lessons.filter((l) => l.class_ids.includes(cls.id) && norm(l.subject).includes(q));
  if (teacherName && hits.length > 1) {
    const t = findByName(school.teachers, teacherName, "leerkracht");
    if (isError(t)) return t;
    hits = hits.filter((l) => l.teacher_ids.includes(t.id));
  }
  if (hits.length === 1) return hits[0];
  const all = school.lessons.filter((l) => l.class_ids.includes(cls.id));
  if (hits.length === 0) {
    return fail(`Klas ${cls.name} heeft geen les "${subject}". Vakken van ${cls.name}: ${[...new Set(all.map((l) => l.subject))].join(", ")}.`);
  }
  const teachers = hits.map((l) => l.teacher_ids.map((id) => school.teachers.find((t) => t.id === id)?.name ?? id).join("+"));
  return fail(`Klas ${cls.name} heeft meerdere lessen ${subject} (${teachers.join("; ")}). Geef ook de leerkracht.`);
}

const NO_ROSTER = "Er is nog geen rooster op het scherm. De roostermaker moet eerst op 'Rooster maken' klikken.";

/** De stand van de school in een notendop; gaat bij elke vraag mee als context. */
/** De strafpunten per zachte regel, met wat de school zelf koos. */
function weightLine(school: SchoolData): string {
  const current = weightsOf(school);
  const names = Object.entries(ruleKeys) as [RuleName, WeightKey][];
  const list = names
    .filter(([, key]) => key !== "campus_trip" || usesCampuses(school))
    .map(([name, key]) => `${name} ${current[key]}${current[key] === defaultWeights[key] ? "" : ` (standaard ${defaultWeights[key]})`}`)
    .join(", ");
  const own = ownWeights(school).length;
  return `Strafpunten per zachte regel: ${list}. ${
    own > 0 ? `De school koos ${own === 1 ? "één gewicht" : `${own} gewichten`} zelf (Gegevens, Voorkeuren).` : "Dat zijn de standaardwaarden; de school kan ze aanpassen bij Gegevens, Voorkeuren."
  }`;
}

/**
 * De laatste berekening vond geen rooster: welke regels niet samen kunnen, en per regel of
 * het lukt als alleen die losgelaten wordt. Null als er niets te melden is.
 */
export function failedRun(ctx: AssistantContext): string | null {
  const issues = ctx.lastIssues ?? [];
  if (issues.length === 0) return null;
  const lines = ["De laatste berekening vond geen rooster."];
  for (const issue of issues.slice(0, 10)) {
    const rules = issue.rules ?? [];
    if (rules.length === 0) {
      lines.push(issue.message);
      continue;
    }
    lines.push(rules.length === 1 ? "Deze regel maakt een rooster onmogelijk:" : "Deze regels kunnen niet samen:");
    for (const rule of rules.slice(0, 30)) {
      const verdict =
        rule.enough === true
          ? "zonder deze ene regel is er wel een rooster"
          : rule.enough === false
            ? "alleen deze regel loslaten volstaat niet"
            : "niet nagekeken of alleen deze regel loslaten volstaat";
      lines.push(`- ${rule.message} (${verdict})`);
    }
    lines.push(clashAdvice(rules));
  }
  return lines.join("\n");
}

export function overview(ctx: AssistantContext): string {
  const { school, placements } = ctx;
  // Met A- en B-weken: de uren van de drukste week.
  const teacherHours = (id: string) => busiestWeekHours(school.lessons.filter((l) => l.teacher_ids.includes(id)));
  const campuses = campusesOf(school);
  const closed = school.grid.closed.length
    ? `Geen les op: ${school.grid.closed.map((s) => `${school.grid.days[s.day]?.slice(0, 2).toLowerCase()} ${s.period + 1}`).join(", ")}.`
    : "";
  const lines = [
    `School: ${ctx.schoolName}.`,
    `Lesdagen: ${school.grid.days.join(", ")}. ${school.grid.periods.length} lesuren per dag (beginuren: ${school.grid.periods.join(", ")})${
      school.grid.lunch_after != null ? `, middagpauze na lesuur ${school.grid.lunch_after + 1}` : ""
    }${
      lunchPeriods(school.grid).length > 0
        ? `, verspringende middagpauze in ${lunchText(lunchPeriods(school.grid))} (elke klas en leerkracht houdt er elke dag een vrij)`
        : ""
    }. ${closed}`,
    `Klassen (${school.classes.length}): ${school.classes.map((c) => c.name).join(", ")}.`,
    `Leerkrachten (${school.teachers.length}): ${school.teachers.map((t) => `${t.name} (${teacherHours(t.id)} u)`).join(", ")}.`,
    `Lokalen (${school.rooms.length}): ${school.rooms.map((r) => `${r.name} (${r.type}${campuses.length > 0 && r.campus ? `, campus ${r.campus}` : ""})`).join(", ")}.`,
    ...(campuses.length > 1
      ? [
          `De school heeft ${campuses.length} campussen (${campuses.join(", ")}). Klassen met een campus: ${
            school.classes.filter((c) => c.campus).map((c) => `${c.name} op ${c.campus}`).join(", ") || "geen"
          }. Harde regel: een leerkracht of klas heeft geen twee lesuren direct na elkaar op een andere campus; wisselen kan in de middagpauze${
            school.grid.campus_switch_in_break ? ", in een korte pauze" : ""
          } of in een vrij lesuur. Elke extra campus op één dag voor een leerkracht kost ${weightsOf(school).campus_trip} strafpunten.`,
        ]
      : []),
    weightLine(school),
    `Lesopdrachten: ${school.lessons.length}, samen ${school.lessons.reduce((s, l) => s + l.hours, 0)} lesuren${usesWeeks(school) ? "" : " per week"}.`,
    ...(usesWeeks(school)
      ? [
          `De school werkt met A- en B-weken: ${school.lessons.filter((l) => l.week === "A").length} lesopdrachten staan alleen in week A en ${school.lessons.filter((l) => l.week === "B").length} alleen in week B. De uren per leerkracht zijn die van de drukste week; springuren en wensen in het kwaliteitsrapport zijn geteld over de twee weken samen.`,
        ]
      : []),
  ];
  const availability = availabilityLine(school);
  if (availability) lines.push(availability);
  const holidays = holidaysOf(school.grid);
  if (holidays.length > 0) {
    lines.push(
      `Vakanties en vrije dagen (geen les, de agenda slaat ze over): ${holidays.map((h) => `${h.name || "vrij"} ${describePeriod(h)}${classesOf(h) ? ` (alleen voor ${scopeLabel(h, school.classes)})` : ""}`).join("; ")}.${
        usesWeeks(school)
          ? school.grid.ab_skip_holidays
            ? " Weken zonder lesdag tellen niet mee in de afwisseling van week A en B."
            : " De weken A en B wisselen elke kalenderweek af, ook tijdens een vakantie."
          : ""
      }`,
    );
  }
  const failed = failedRun(ctx);
  if (failed) lines.push(failed);
  if (!placements) lines.push("Rooster: er staat nog geen rooster op het scherm.");
  else {
    const { score } = qualityReport(school, placements);
    const conflicts = findConflicts(school, placements);
    lines.push(
      `Rooster op het scherm: ${score.penalty} strafpunten (springuren klassen ${score.class_gaps}, klas begint later ${score.class_late_starts}, springuren leerkrachten ${score.teacher_gaps}${(score.many_gaps ?? 0) > 0 ? ` (waarvan ${score.many_gaps} boven de vier per week voor één leerkracht)` : ""}, dagen met één lesuur voor een leerkracht ${score.single_days ?? 0}${(score.free_half_days_missing ?? 0) > 0 ? `, vrije halve dagen die leerkrachten niet krijgen ${score.free_half_days_missing}` : ""}, wensen niet gehaald ${score.wishes_broken}, vak twee keer op een dag ${score.spread}, derde lesuur van een vak op een dag ${score.spread_heavy ?? 0}, vak op twee dagen na elkaar ${score.next_days ?? 0}, lesuren niet in het eigen lokaal ${score.room_misses}${
        usesCampuses(school) ? `, verplaatsingen van leerkrachten tussen campussen ${score.campus_trips ?? 0}` : ""
      }${(score.moment_misses ?? 0) > 0 ? `, lesuren niet in het gekozen deel van de dag ${score.moment_misses}` : ""}${(score.period_changes ?? 0) > 0 ? `, extra lesuren waarop een vak staat (een vak liefst elke dag op hetzelfde lesuur) ${score.period_changes}` : ""}${(score.titular_misses ?? 0) > 0 ? `, dagen die niet bij de klastitularis beginnen ${score.titular_misses}` : ""}). Vastgezette lessen: ${ctx.pins.length}.`,
      conflicts.length ? `Overtreden harde regels (${conflicts.length}): ${conflicts.slice(0, 5).map((c) => c.message).join(" ")}` : "Geen overtreden harde regels.",
    );
  }
  return lines.join("\n");
}

/** Waar de beschikbaarheid knelt: lesuren met te weinig leerkrachten en de lesuren waarop de meesten niet kunnen. */
function availabilityLine(school: SchoolData): string | null {
  const grid = availabilityOverview(school);
  const cells = grid.flat();
  const slot = (c: SlotAvailability) => `${school.grid.days[c.slot.day]?.slice(0, 2).toLowerCase()} ${c.slot.period + 1}`;
  const busiest = cells
    .filter((c) => c.notAvailable.length > 0)
    .sort((a, b) => b.notAvailable.length - a.notAvailable.length || a.slot.day - b.slot.day || a.slot.period - b.slot.period)
    .slice(0, 5);
  if (busiest.length === 0) return null;
  const tight = tightSlots(grid);
  return `Beschikbaarheid: de meeste leerkrachten kunnen niet op ${busiest
    .map((c) => `${slot(c)} (${c.notAvailable.map((p) => p.name).join(", ")})`)
    .join("; ")}.${
    tight.length > 0
      ? ` Op ${tight.map((c) => `${slot(c)} (${c.available} ${c.available === 1 ? "leerkracht" : "leerkrachten"} voor ${c.classes} klassen)`).join(", ")} kunnen minder leerkrachten dan er klassen op school zijn: dat kan alleen als klassen er samen les hebben, een les er geen leerkracht heeft of een klas er een vrij uur krijgt.`
      : ""
  }`;
}

type Kind = "klas" | "leerkracht" | "lokaal";

function entityOf(school: SchoolData, kind: Kind, name: string) {
  if (kind === "klas") return findByName(school.classes, name, "klas");
  if (kind === "leerkracht") return findByName(school.teachers, name, "leerkracht");
  return findByName(school.rooms, name, "lokaal");
}

export function viewTimetable(ctx: AssistantContext, input: { soort: Kind; naam: string }): string {
  const { school, placements } = ctx;
  if (!placements) return NO_ROSTER;
  const entity = entityOf(school, input.soort, input.naam);
  if (isError(entity)) return entity.error;
  const lessons = new Map(school.lessons.map((l) => [l.id, l]));
  const name = (list: { id: string; name: string }[], id: string) => list.find((x) => x.id === id)?.name ?? id;
  const mine = placements.filter((p) => {
    const l = lessons.get(p.lesson_id);
    if (!l) return false;
    if (input.soort === "klas") return l.class_ids.includes(entity.id);
    if (input.soort === "leerkracht") return l.teacher_ids.includes(entity.id);
    return p.room_id === entity.id;
  });
  const pinned = new Set(ctx.pins.map((p) => `${p.lesson_id}@${p.slot.day}-${p.slot.period}`));
  const lines = school.grid.days.map((day, d) => {
    const cells = school.grid.periods.map((_, p) => {
      if (school.grid.closed.some((s) => s.day === d && s.period === p)) return null;
      const here = mine.filter((x) => x.day === d && x.period === p);
      if (here.length === 0) return `${p + 1} vrij`;
      return `${p + 1} ${here
        .map((x) => {
          const l = lessons.get(x.lesson_id)!;
          const who =
            input.soort === "leerkracht"
              ? l.class_ids.map((c) => name(school.classes, c)).join("+")
              : l.teacher_ids.map((t) => name(school.teachers, t)).join("+");
          const extra = input.soort === "lokaal" ? l.class_ids.map((c) => name(school.classes, c)).join("+") : name(school.rooms, x.room_id);
          return `${l.subject} (${who}, ${extra}${pinned.has(`${x.lesson_id}@${d}-${p}`) ? ", vastgezet" : ""})`;
        })
        .join(" / ")}`;
    });
    return `${day}: ${cells.filter(Boolean).join("; ") || "geen les"}`;
  });
  const extra =
    input.soort === "leerkracht"
      ? (() => {
          const t = school.teachers.find((x) => x.id === entity.id)!;
          const slots = (list: Slot[]) => list.map((s) => `${school.grid.days[s.day]?.slice(0, 2).toLowerCase()} ${s.period + 1}`).join(", ");
          return `\nNiet beschikbaar: ${slots(t.unavailable) || "nooit"}. Liever geen les: ${slots(t.wishes.map((w) => w.slot)) || "geen wensen"}. Max. lesuren per dag: ${t.max_periods_per_day ?? "geen"}. Max. dagen per week: ${t.max_days_per_week ?? "geen"}. Max. lesuren na elkaar: ${t.max_consecutive ?? "geen"}. Min. lesuren op een lesdag: ${t.min_periods_per_day ?? "geen"}. Vrije halve dagen gevraagd: ${t.free_half_days ?? "geen"}. Eigen lokaal: ${school.rooms.find((r) => r.id === t.home_room_id)?.name ?? "geen"}.`;
        })()
      : input.soort === "klas"
        ? (() => {
            const c = school.classes.find((x) => x.id === entity.id)!;
            const slots = (list: Slot[]) => list.map((s) => `${school.grid.days[s.day]?.slice(0, 2).toLowerCase()} ${s.period + 1}`).join(", ");
            return `\nNiet op school: ${slots(c.unavailable ?? []) || "nooit"}. Liever geen les: ${slots((c.wishes ?? []).map((w) => w.slot)) || "geen wensen"}. Max. lesuren per dag: ${c.max_periods_per_day ?? "geen"}. Klastitularis: ${school.teachers.find((t) => t.id === c.titular_id)?.name ?? "geen"}.${c.full_days ? " Busvervoer: elke dag les van het eerste tot het laatste lesuur." : ""}`;
          })()
        : "";
  return `Rooster van ${entity.name} (lesuur, vak, wie, waar):\n${lines.join("\n")}${extra}`;
}

export function listLessons(ctx: AssistantContext, input: { klas?: string; leerkracht?: string }): string {
  const { school } = ctx;
  let lessons = school.lessons;
  if (input.klas) {
    const c = findByName(school.classes, input.klas, "klas");
    if (isError(c)) return c.error;
    lessons = lessons.filter((l) => l.class_ids.includes(c.id));
  }
  if (input.leerkracht) {
    const t = findByName(school.teachers, input.leerkracht, "leerkracht");
    if (isError(t)) return t.error;
    lessons = lessons.filter((l) => l.teacher_ids.includes(t.id));
  }
  if (lessons.length === 0) return "Geen lesopdrachten gevonden.";
  const shown = lessons.slice(0, 80);
  const lines = shown.map((l) => {
    const teachers = l.teacher_ids.map((id) => school.teachers.find((t) => t.id === id)?.name ?? id).join("+");
    const rules = [
      l.double_periods ? blockLabel(l.double_periods, blockSize(l)) : null,
      l.max_per_day ? `max. ${l.max_per_day} per dag` : null,
      l.cluster ? `cluster ${l.cluster}` : null,
      l.week ? `alleen in week ${l.week} (om de twee weken)` : null,
      momentLabel(l) || null,
      l.not_periods?.length ? `nooit op ${notPeriodsText(l.not_periods)}` : null,
      l.not_days?.length ? `nooit op ${notDaysText(school.grid, l.not_days)}` : null,
      l.day_group ? `aparte dag "${l.day_group}" (nooit op dezelfde dag als andere lessen van de klas met die naam)` : null,
    ].filter(Boolean);
    return `${lessonLabel(school, l)}: ${l.hours} u per week, ${teachers}, lokaal van soort ${l.room_type}${rules.length ? `, ${rules.join(", ")}` : ""}`;
  });
  return lines.join("\n") + (lessons.length > shown.length ? `\n(en nog ${lessons.length - shown.length} andere; vraag per klas of leerkracht)` : "");
}

export function quality(ctx: AssistantContext): string {
  if (!ctx.placements) return NO_ROSTER;
  const report = qualityReport(ctx.school, ctx.placements);
  const teachers = report.teachers.map(
    (t) => `${t.name}: ${t.hours} lesuren op ${t.days} dagen, ${t.gaps} springuren, ${t.singleDays} dagen met één lesuur${t.halfDaysWanted ? `, vrije halve dagen niet gekregen ${t.halfDaysMissing} van ${t.halfDaysWanted}` : ""}, langste dag ${t.longestDay} u, wensen niet gehaald ${t.wishesBroken} van ${t.wishes}${report.homeRooms ? `, niet in eigen lokaal ${t.roomMisses}` : ""}`,
  );
  const classes = report.classes.map(
    (c) => `${c.name}: ${c.hours} lesuren, ${c.gaps} springuren, begint ${c.lateStarts} lesuren later, langste dag ${c.longestDay} u, vak twee keer op een dag ${c.repeats}, derde lesuur van een vak op een dag ${c.triples}, vak op twee dagen na elkaar ${c.nextDays}${report.homeRooms ? `, niet in vast lokaal ${c.roomMisses}` : ""}${report.moments ? `, niet in het gekozen deel van de dag ${c.momentMisses}` : ""}${c.wishes ? `, wensen niet gehaald ${c.wishesBroken} van ${c.wishes}` : ""}${report.samePeriod ? `, vak op een ander lesuur ${c.periodChanges}` : ""}${report.titular ? `, dagen niet bij de klastitularis ${c.titularMisses}` : ""}`,
  );
  const rooms = report.rooms.map((r) => `${r.name}: ${r.used} van ${r.open} lesuren bezet`);
  return `Leerkrachten:\n${teachers.join("\n")}\n\nKlassen:\n${classes.join("\n")}\n\nLokalen:\n${rooms.join("\n")}`;
}

type MoveInput = { vak: string; klas: string; leerkracht?: string; van_dag: string; van_lesuur: number };

function findPlacement(ctx: AssistantContext, input: MoveInput): { lesson: Lesson; source: Placement } | ToolError {
  if (!ctx.placements) return fail(NO_ROSTER);
  const lesson = findLesson(ctx.school, input.vak, input.klas, input.leerkracht);
  if (isError(lesson)) return lesson;
  const day = findDay(ctx.school, input.van_dag);
  if (isError(day)) return day;
  const period = findPeriod(ctx.school, input.van_lesuur);
  if (isError(period)) return period;
  const source = ctx.placements.find((p) => p.lesson_id === lesson.id && p.day === day && p.period === period);
  if (source) return { lesson, source };
  const where = ctx.placements
    .filter((p) => p.lesson_id === lesson.id)
    .map((p) => slotName(ctx.school.grid, p.day, p.period))
    .join(", ");
  return fail(`${lessonLabel(ctx.school, lesson)} staat niet op ${slotName(ctx.school.grid, day, period)}. Die les staat op: ${where || "nergens"}.`);
}

const pinnedKeys = (ctx: AssistantContext) => new Set(ctx.pins.map((p) => `${p.lesson_id}@${p.slot.day}-${p.slot.period}`));

function verdict(check: MoveCheck): string {
  const lead = check.kind === "kan_niet" ? "Kan niet" : check.kind === "minder" ? `Kan, maar het rooster wordt minder goed (${check.delta} strafpunten erbij)` : "Kan";
  return `${lead}.${check.reasons.length ? ` ${check.reasons.slice(0, 4).join(" ")}` : ""}`;
}

export function checkMoveTool(ctx: AssistantContext, input: MoveInput & { naar_dag: string; naar_lesuur: number }): string {
  const found = findPlacement(ctx, input);
  if (isError(found)) return found.error;
  const day = findDay(ctx.school, input.naar_dag);
  if (isError(day)) return day.error;
  const period = findPeriod(ctx.school, input.naar_lesuur);
  if (isError(period)) return period.error;
  if (day === found.source.day && period === found.source.period) return "De les staat daar al.";
  const check = checkMove(ctx.school, ctx.placements!, found.source, { day, period }, pinnedKeys(ctx), undefined, true);
  return `${lessonLabel(ctx.school, found.lesson)} naar ${slotName(ctx.school.grid, day, period)}: ${verdict(check)}`;
}

export function findSlots(ctx: AssistantContext, input: MoveInput): string {
  const found = findPlacement(ctx, input);
  if (isError(found)) return found.error;
  const checks = [...checkAllMoves(ctx.school, ctx.placements!, found.source, pinnedKeys(ctx), true)].map(([key, check]) => {
    const [day, period] = key.split("-").map(Number);
    return { day, period, check };
  });
  const open = checks.filter((c) => c.check.kind !== "kan_niet").sort((a, b) => a.check.delta - b.check.delta);
  const blocked = checks.filter((c) => c.check.kind === "kan_niet" && c.check.reasons[0] !== "Op dat lesuur is er geen les.");
  const lines = open.slice(0, 12).map((c) => `${slotName(ctx.school.grid, c.day, c.period)}: ${verdict(c.check)}`);
  const why = blocked.slice(0, 4).map((c) => `${slotName(ctx.school.grid, c.day, c.period)}: ${c.check.reasons[0]}`);
  return [
    `${lessonLabel(ctx.school, found.lesson)} staat nu op ${slotName(ctx.school.grid, found.source.day, found.source.period)}.`,
    open.length ? `Mogelijke lesuren, de beste eerst (${open.length} in totaal):\n${lines.join("\n")}` : "Er is geen enkel lesuur waar deze les naartoe kan.",
    blocked.length ? `Op ${blocked.length} andere lesuren kan het niet, bijvoorbeeld:\n${why.join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** De namen waarmee het model een zachte regel aanduidt. */
export const ruleKeys = {
  springuur_klas: "class_gap",
  klas_begint_later: "class_late_start",
  springuur_leerkracht: "teacher_gap",
  veel_springuren_leerkracht: "teacher_many_gaps",
  leerkracht_een_lesuur: "teacher_single_day",
  vrije_halve_dag: "teacher_free_half_day",
  vak_twee_keer_per_dag: "spread",
  vak_drie_keer_per_dag: "spread_heavy",
  vak_dagen_na_elkaar: "lesson_next_day",
  wens_leerkracht: "wish",
  eigen_lokaal: "home_room",
  verplaatsing_campus: "campus_trip",
  les_buiten_dagdeel: "lesson_moment",
  vak_ander_lesuur: "lesson_same_period",
  dag_niet_bij_titularis: "titular_first",
} as const satisfies Record<string, WeightKey>;
export type RuleName = keyof typeof ruleKeys;

export type ProposalInput = {
  soort:
    | "leerkracht_niet_beschikbaar"
    | "leerkracht_weer_beschikbaar"
    | "leerkracht_liever_niet"
    | "leerkracht_max_per_dag"
    | "leerkracht_max_dagen"
    | "leerkracht_max_na_elkaar"
    | "leerkracht_vrije_halve_dagen"
    | "leerkracht_eigen_lokaal"
    | "klas_vast_lokaal"
    | "klas_max_per_dag"
    | "klas_liever_niet"
    | "les_blokuren"
    | "les_max_per_dag"
    | "les_week"
    | "les_moment"
    | "les_niet_op"
    | "les_niet_op_dag"
    | "les_aparte_dag"
    | "klas_titularis"
    | "klas_busvervoer"
    | "regel_gewicht"
    | "les_verplaatsen"
    | "les_vastzetten";
  uitleg: string;
  regel?: RuleName;
  strafpunten?: number;
  leerkracht?: string | null;
  klas?: string;
  vak?: string;
  lokaal?: string | null;
  dag?: string;
  dagen?: string[];
  groep?: string | null;
  lesuren?: number[];
  gewicht?: number;
  aantal?: number | null;
  lesuren_per_blok?: number;
  week?: "A" | "B" | null;
  moment?: LessonMoment | null;
  naar_dag?: string;
  naar_lesuur?: number;
  aan?: boolean;
};

/** Legt een voorstel klaar. Geeft de tekst voor het model terug en, als het lukt, het voorstel zelf. */
export function propose(ctx: AssistantContext, input: ProposalInput, id: string): { text: string; proposal?: Proposal } {
  const { school } = ctx;
  const base = { id, reason: input.uitleg.slice(0, 300) };
  const done = (proposal: Proposal) => ({
    text: `Voorstel klaargezet voor de roostermaker: "${describeProposal(school, proposal)}" Het is nog niet toegepast; de roostermaker beslist.`,
    proposal,
  });
  const need = (what: string) => ({ text: `Voor dit voorstel ontbreekt: ${what}.` });

  const slotsOf = (): Slot[] | ToolError => {
    if (!input.dag) return fail("Geef de dag.");
    const day = findDay(school, input.dag);
    if (isError(day)) return day;
    const periods = input.lesuren?.length ? input.lesuren : school.grid.periods.map((_, i) => i + 1);
    const out: Slot[] = [];
    for (const n of periods) {
      const period = findPeriod(school, n);
      if (isError(period)) return period;
      if (!school.grid.closed.some((s) => s.day === day && s.period === period)) out.push({ day, period });
    }
    return out.length ? out : fail("Op die lesuren is er sowieso geen les.");
  };

  switch (input.soort) {
    case "leerkracht_niet_beschikbaar":
    case "leerkracht_weer_beschikbaar":
    case "leerkracht_liever_niet": {
      if (!input.leerkracht) return need("de leerkracht");
      const t = findByName(school.teachers, input.leerkracht, "leerkracht");
      if (isError(t)) return { text: t.error };
      const slots = slotsOf();
      if (isError(slots)) return { text: slots.error };
      if (input.soort === "leerkracht_liever_niet") {
        return done({ ...base, kind: "wens", teacherId: t.id, slots, weight: Math.min(10, Math.max(1, Math.round(input.gewicht ?? 3))) });
      }
      return done({ ...base, kind: input.soort === "leerkracht_niet_beschikbaar" ? "niet_beschikbaar" : "weer_beschikbaar", teacherId: t.id, slots });
    }
    case "leerkracht_max_per_dag": {
      if (!input.leerkracht) return need("de leerkracht");
      const t = findByName(school.teachers, input.leerkracht, "leerkracht");
      if (isError(t)) return { text: t.error };
      if (input.aantal === undefined) return need("het aantal (of null om het maximum weg te halen)");
      if (input.aantal !== null && (input.aantal < 1 || input.aantal > school.grid.periods.length)) return { text: "Het maximum moet tussen 1 en het aantal lesuren per dag liggen." };
      return done({ ...base, kind: "leerkracht_max_per_dag", teacherId: t.id, max: input.aantal });
    }
    case "leerkracht_max_dagen": {
      if (!input.leerkracht) return need("de leerkracht");
      const t = findByName(school.teachers, input.leerkracht, "leerkracht");
      if (isError(t)) return { text: t.error };
      if (input.aantal === undefined) return need("het aantal dagen (of null om het maximum weg te halen)");
      if (input.aantal !== null && (input.aantal < 1 || input.aantal > school.grid.days.length)) return { text: `Het aantal dagen moet tussen 1 en ${school.grid.days.length} liggen.` };
      return done({ ...base, kind: "leerkracht_max_dagen", teacherId: t.id, max: input.aantal });
    }
    case "leerkracht_max_na_elkaar": {
      if (!input.leerkracht) return need("de leerkracht");
      const t = findByName(school.teachers, input.leerkracht, "leerkracht");
      if (isError(t)) return { text: t.error };
      if (input.aantal === undefined) return need("het aantal lesuren (of null om het maximum weg te halen)");
      if (input.aantal !== null && (input.aantal < 1 || input.aantal > school.grid.periods.length)) return { text: "Het maximum moet tussen 1 en het aantal lesuren per dag liggen." };
      return done({ ...base, kind: "leerkracht_max_na_elkaar", teacherId: t.id, max: input.aantal });
    }
    case "leerkracht_vrije_halve_dagen": {
      if (!input.leerkracht) return need("de leerkracht");
      const t = findByName(school.teachers, input.leerkracht, "leerkracht");
      if (isError(t)) return { text: t.error };
      if (input.aantal === undefined) return need("het aantal halve dagen (of null om het weg te halen)");
      if (input.aantal !== null && (input.aantal < 1 || input.aantal > 10)) return { text: "Het aantal vrije halve dagen moet tussen 1 en 10 liggen." };
      return done({ ...base, kind: "leerkracht_vrije_halve_dagen", teacherId: t.id, count: input.aantal });
    }
    case "leerkracht_eigen_lokaal":
    case "klas_vast_lokaal": {
      const isTeacher = input.soort === "leerkracht_eigen_lokaal";
      const name = isTeacher ? input.leerkracht : input.klas;
      if (!name) return need(isTeacher ? "de leerkracht" : "de klas");
      const owner = isTeacher ? findByName(school.teachers, name, "leerkracht") : findByName(school.classes, name, "klas");
      if (isError(owner)) return { text: owner.error };
      if (input.lokaal === undefined) return need("het lokaal (of null om het weg te halen)");
      let roomId: string | null = null;
      if (input.lokaal !== null) {
        const room = findByName(school.rooms, input.lokaal, "lokaal");
        if (isError(room)) return { text: room.error };
        roomId = room.id;
      }
      return done({ ...base, kind: "eigen_lokaal", owner: isTeacher ? "teacher" : "class", ownerId: owner.id, roomId });
    }
    case "klas_liever_niet": {
      if (!input.klas) return need("de klas");
      const c = findByName(school.classes, input.klas, "klas");
      if (isError(c)) return { text: c.error };
      const slots = slotsOf();
      if (isError(slots)) return { text: slots.error };
      return done({ ...base, kind: "klas_wens", classId: c.id, slots, weight: Math.min(10, Math.max(1, Math.round(input.gewicht ?? 3))) });
    }
    case "klas_max_per_dag": {
      if (!input.klas) return need("de klas");
      const c = findByName(school.classes, input.klas, "klas");
      if (isError(c)) return { text: c.error };
      if (input.aantal === undefined) return need("het aantal (of null om het maximum weg te halen)");
      if (input.aantal !== null && (input.aantal < 1 || input.aantal > school.grid.periods.length)) return { text: "Het maximum moet tussen 1 en het aantal lesuren per dag liggen." };
      return done({ ...base, kind: "klas_max_per_dag", classId: c.id, max: input.aantal });
    }
    case "les_blokuren":
    case "les_max_per_dag": {
      if (!input.vak || !input.klas) return need("het vak en de klas");
      const l = findLesson(school, input.vak, input.klas, input.leerkracht ?? undefined);
      if (isError(l)) return { text: l.error };
      if (input.aantal === undefined) return need("het aantal");
      if (input.soort === "les_blokuren") {
        const count = input.aantal ?? 0;
        const size = input.lesuren_per_blok ?? blockSize(l);
        if (size < 2 || size > 4) return { text: "Een blok telt 2, 3 of 4 lesuren." };
        if (count < 0 || count * size > l.hours) {
          return { text: `${lessonLabel(school, l)} heeft ${l.hours} uur per week; daar passen hoogstens ${blockLabel(maxBlocks(l.hours, size), size)} in.` };
        }
        return done({ ...base, kind: "blokuren", lessonId: l.id, count, size });
      }
      if (input.aantal !== null && input.aantal < 1) return { text: "Het maximum per dag is minstens 1." };
      return done({ ...base, kind: "les_max_per_dag", lessonId: l.id, max: input.aantal });
    }
    case "les_week": {
      if (!input.vak || !input.klas) return need("het vak en de klas");
      const l = findLesson(school, input.vak, input.klas, input.leerkracht ?? undefined);
      if (isError(l)) return { text: l.error };
      if (input.week === undefined) return need("de week: A, B of null voor elke week");
      if ((l.week ?? null) === input.week) return { text: `${lessonLabel(school, l)} staat al ${input.week ? `in week ${input.week}` : "elke week"}.` };
      return done({ ...base, kind: "les_week", lessonId: l.id, week: input.week });
    }
    case "les_niet_op": {
      if (!input.vak || !input.klas) return need("het vak en de klas");
      const l = findLesson(school, input.vak, input.klas, input.leerkracht ?? undefined);
      if (isError(l)) return { text: l.error };
      if (input.lesuren === undefined) return need("de lesuren (een lege lijst haalt de regel weg)");
      const periods: number[] = [];
      for (const n of input.lesuren) {
        const period = findPeriod(school, n);
        if (isError(period)) return { text: period.error };
        if (!periods.includes(period)) periods.push(period);
      }
      periods.sort((a, b) => a - b);
      if (periods.length >= school.grid.periods.length) return { text: "Dan blijft er geen enkel lesuur over voor deze les." };
      const free = school.grid.periods.length - periods.length;
      if (free * school.grid.days.length < l.hours) return { text: `${lessonLabel(school, l)} heeft ${l.hours} uur nodig; zonder die lesuren past ze niet meer in de week.` };
      return done({ ...base, kind: "les_niet_op", lessonId: l.id, periods });
    }
    case "les_niet_op_dag": {
      if (!input.vak || !input.klas) return need("het vak en de klas");
      const l = findLesson(school, input.vak, input.klas, input.leerkracht ?? undefined);
      if (isError(l)) return { text: l.error };
      if (input.dagen === undefined) return need("de dagen (een lege lijst haalt de regel weg)");
      const days: number[] = [];
      for (const name of input.dagen) {
        const day = findDay(school, name);
        if (isError(day)) return { text: day.error };
        if (!days.includes(day)) days.push(day);
      }
      days.sort((a, b) => a - b);
      if (days.length >= school.grid.days.length) return { text: "Dan blijft er geen enkele dag over voor deze les." };
      const open = school.grid.days.length - days.length;
      if (open * school.grid.periods.length < l.hours) return { text: `${lessonLabel(school, l)} heeft ${l.hours} uur nodig; zonder die dagen past ze niet meer in de week.` };
      return done({ ...base, kind: "les_niet_op_dag", lessonId: l.id, days });
    }
    case "klas_titularis": {
      if (!input.klas) return need("de klas");
      const c = findByName(school.classes, input.klas, "klas");
      if (isError(c)) return { text: c.error };
      if (input.leerkracht === undefined) return need("de leerkracht (of null om de klastitularis weg te halen)");
      let teacherId: string | null = null;
      if (input.leerkracht !== null) {
        const t = findByName(school.teachers, input.leerkracht, "leerkracht");
        if (isError(t)) return { text: t.error };
        teacherId = t.id;
      }
      if ((c.titular_id ?? null) === teacherId) return { text: `Dat is al zo voor klas ${c.name}.` };
      return done({ ...base, kind: "klas_titularis", classId: c.id, teacherId });
    }
    case "klas_busvervoer": {
      if (!input.klas) return need("de klas");
      const c = findByName(school.classes, input.klas, "klas");
      if (isError(c)) return { text: c.error };
      if (input.aan === undefined) return need("aan (true) of uit (false)");
      if ((c.full_days ?? false) === input.aan) return { text: `Dat is al zo voor klas ${c.name}.` };
      return done({ ...base, kind: "klas_busvervoer", classId: c.id, on: input.aan });
    }
    case "les_aparte_dag": {
      if (!input.vak || !input.klas) return need("het vak en de klas");
      const l = findLesson(school, input.vak, input.klas, input.leerkracht ?? undefined);
      if (isError(l)) return { text: l.error };
      if (input.groep === undefined) return need("de naam van de groep (null haalt de les uit de groep)");
      const group = input.groep?.trim().slice(0, 40) || null;
      if ((l.day_group ?? null) === group) return { text: `${lessonLabel(school, l)} staat al ${group ? `in de groep "${group}"` : "in geen enkele groep"}.` };
      return done({ ...base, kind: "les_aparte_dag", lessonId: l.id, group });
    }
    case "les_moment": {
      if (!input.vak || !input.klas) return need("het vak en de klas");
      const l = findLesson(school, input.vak, input.klas, input.leerkracht ?? undefined);
      if (isError(l)) return { text: l.error };
      if (input.moment === undefined) return need("het moment: voormiddag, namiddag, enkel_voormiddag, enkel_namiddag of null");
      if ((l.moment ?? null) === input.moment) return { text: `${lessonLabel(school, l)} staat al ${input.moment ? momentLabel(l) : "om het even wanneer op de dag"}.` };
      return done({ ...base, kind: "les_moment", lessonId: l.id, moment: input.moment });
    }
    case "regel_gewicht": {
      if (!input.regel) return need(`de regel: ${Object.keys(ruleKeys).join(", ")}`);
      const rule = ruleKeys[input.regel];
      if (!rule) return { text: `Die regel bestaat niet. Kies uit: ${Object.keys(ruleKeys).join(", ")}.` };
      if (input.strafpunten === undefined) return need("het aantal strafpunten (0 = telt niet mee)");
      if (!Number.isInteger(input.strafpunten) || input.strafpunten < 0 || input.strafpunten > maxWeight) {
        return { text: `Strafpunten zijn een geheel getal van 0 tot ${maxWeight}.` };
      }
      const name = weightRules.find((r) => r.key === rule)!.name;
      if (rule === "campus_trip" && !usesCampuses(school)) return { text: "Deze school heeft maar één campus; die regel speelt hier niet." };
      if (weightsOf(school)[rule] === input.strafpunten) return { text: `${name} kost al ${input.strafpunten} strafpunten.` };
      return done({ ...base, kind: "gewicht", rule, value: input.strafpunten });
    }
    case "les_verplaatsen":
    case "les_vastzetten": {
      if (!input.vak || !input.klas || !input.dag || !input.lesuren?.length) return need("het vak, de klas, en de dag en het lesuur waar de les nu staat");
      const found = findPlacement(ctx, { vak: input.vak, klas: input.klas, leerkracht: input.leerkracht ?? undefined, van_dag: input.dag, van_lesuur: input.lesuren[0] });
      if (isError(found)) return { text: found.error };
      if (input.soort === "les_vastzetten") return done({ ...base, kind: "zet_vast", placement: found.source });
      if (!input.naar_dag || !input.naar_lesuur) return need("de dag en het lesuur waar de les naartoe moet");
      const day = findDay(school, input.naar_dag);
      if (isError(day)) return { text: day.error };
      const period = findPeriod(school, input.naar_lesuur);
      if (isError(period)) return { text: period.error };
      const check = checkMove(school, ctx.placements!, found.source, { day, period }, pinnedKeys(ctx), undefined, true);
      // Een verplaatsing die een harde regel breekt, wordt niet voorgesteld.
      if (check.kind === "kan_niet") return { text: `Dit kan niet voorgesteld worden. ${verdict(check)}` };
      const result = done({ ...base, kind: "verplaats", source: found.source, to: { day, period } });
      return { ...result, text: `${result.text} Gevolg: ${verdict(check)}` };
    }
  }
}
