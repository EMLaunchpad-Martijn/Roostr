// Begeleiding van leerlingen: een therapeut of begeleider haalt een leerling een lesuur uit de klas,
// bijvoorbeeld voor kine, logopedie of extra zorg. Roostr zoekt uren waarop de begeleider vrij is,
// de klas les heeft en die les niet een vak is dat de leerling niet mag missen.
// Een leerling staat hier alleen met initialen of een code: geen naam en geen diagnose.
import { teacherHours } from "./lesson-table";
import type { SchoolData } from "./school-schema";
import type { Lesson, Placement } from "./types";
import { longDate } from "./holidays";
import { studentKey } from "./students";

export type CareItem = {
  id: string;
  staffId: string;
  // Initialen of een code, nooit een volledige naam. Bij een groepje: de initialen of een naam voor de groep.
  label: string;
  // De klas van de leerling; bij een groepje de klassen waaruit de leerlingen komen.
  classIds: string[];
  // Hoeveel keer per week (telkens één lesuur, of twee lesuren na elkaar met `pair`).
  sessions: number;
  // Vakken die de leerling niet mag missen (zoals ze in de lesopdrachten staan).
  avoid: string[];
  // Het lokaal waar de begeleiding doorgaat (bv. het kinelokaal); leeg = geen vast lokaal.
  roomId?: string;
  // Begeleiding in de klas, tijdens de les: de leerling mist niets (dan geen lokaal en geen vakken om te vermijden).
  inClass?: boolean;
  // Telkens twee lesuren na elkaar (bv. zwemmen of hippotherapie): elk uur staat als een eigen CareSlot, twee na elkaar.
  pair?: boolean;
  // Een begeleiding die maar een tijd loopt (bv. kine van februari tot juni): eerste en laatste dag (JJJJ-MM-DD).
  from?: string;
  until?: string;
};

/** Loopt deze begeleiding op deze datum (JJJJ-MM-DD)? Zonder van of tot: het hele schooljaar. */
export const activeOn = (item: Pick<CareItem, "from" | "until">, date: string) => (!item.from || item.from <= date) && (!item.until || date <= item.until);

/** Lopen twee begeleidingen ooit tegelijk? Alleen dan kunnen ze botsen op hetzelfde uur. */
export const overlapping = (a: Pick<CareItem, "from" | "until">, b: Pick<CareItem, "from" | "until">) =>
  (!a.from || !b.until || a.from <= b.until) && (!b.from || !a.until || b.from <= a.until);

/** Het plan met alleen de begeleidingen die op deze datum lopen (en hun uren). */
export function carePlanOn(plan: CarePlan, date: string): CarePlan {
  if (!plan.items.some((i) => i.from || i.until)) return plan;
  const items = plan.items.filter((i) => activeOn(i, date));
  const ids = new Set(items.map((i) => i.id));
  return { ...plan, items, slots: plan.slots.filter((s) => ids.has(s.itemId)) };
}

/** Het plan zonder begeleidingen die voor deze datum al voorbij zijn (voor het weekrooster en de agenda). */
export function carePlanFrom(plan: CarePlan, date: string): CarePlan {
  if (!plan.items.some((i) => i.until)) return plan;
  const items = plan.items.filter((i) => !i.until || i.until >= date);
  const ids = new Set(items.map((i) => i.id));
  return { ...plan, items, slots: plan.slots.filter((s) => ids.has(s.itemId)) };
}

/** "van maandag 1 februari 2027 tot en met woensdag 30 juni 2027", "vanaf …", "tot en met …", of leeg. */
export function careWhen(item: Pick<CareItem, "from" | "until">): string {
  if (item.from && item.until) return `van ${longDate(item.from)} tot en met ${longDate(item.until)}`;
  if (item.from) return `vanaf ${longDate(item.from)}`;
  if (item.until) return `tot en met ${longDate(item.until)}`;
  return "";
}

/** Hoeveel lesuren per week een begeleiding vraagt: het aantal keer, maal twee bij twee lesuren na elkaar. */
export const careHours = (item: Pick<CareItem, "sessions" | "pair">) => item.sessions * (item.pair ? 2 : 1);

/** "2 keer per week", "1 keer per week, telkens 2 lesuren na elkaar". */
export function sessionsText(item: Pick<CareItem, "sessions" | "pair">): string {
  return `${item.sessions} keer per week${item.pair ? ", telkens 2 lesuren na elkaar" : ""}`;
}

/** Volgen twee lesuren elkaar op (zonder middagpauze ertussen)? Een gewone pauze mag. */
export function periodsFollow(grid: Pick<SchoolData["grid"], "periods" | "lunch_after">, period: number): boolean {
  return period >= 0 && period + 1 < grid.periods.length && grid.lunch_after !== period;
}

/**
 * Uren van een begeleiding met twee lesuren na elkaar die geen partner hebben: per dag de reeksen uren na elkaar,
 * en bij een oneven reeks het laatste uur.
 */
function unpaired(data: Pick<SchoolData, "grid">, plan: CarePlan): Set<CareSlot> {
  const out = new Set<CareSlot>();
  for (const item of plan.items) {
    if (!item.pair) continue;
    const mine = plan.slots.filter((s) => s.itemId === item.id).sort((a, b) => a.day - b.day || a.period - b.period);
    let run: CareSlot[] = [];
    const close = () => {
      if (run.length % 2 === 1) out.add(run[run.length - 1]);
      run = [];
    };
    for (const slot of mine) {
      const last = run[run.length - 1];
      if (last && !(last.day === slot.day && last.period + 1 === slot.period && periodsFollow(data.grid, last.period))) close();
      run.push(slot);
    }
    close();
  }
  return out;
}

export type CareSlot = { itemId: string; day: number; period: number };

/**
 * Een leerling die op vaste lesuren niet op school is (bv. deeltijds, later beginnen of vroeger naar huis met de
 * taxi). Alleen initialen of een code en de uren, nooit een reden.
 */
export type StudentAway = { id: string; label: string; classId: string; slots: { day: number; period: number }[] };

export type CarePlan = { items: CareItem[]; slots: CareSlot[]; away?: StudentAway[] };

export const MAX_AWAY = 300;
export const MAX_AWAY_SLOTS = 60;

/** Is deze leerling (initialen in een van deze klassen) op dit lesuur elke week niet op school? */
export function awayAt(plan: Pick<CarePlan, "away">, student: Pick<CareItem, "label" | "classIds">, slot: { day: number; period: number }): StudentAway | undefined {
  return (plan.away ?? []).find((a) => sameStudent({ label: a.label, classIds: [a.classId] }, student) && a.slots.some((s) => sameSlot(s, slot)));
}

export const emptyCarePlan = (): CarePlan => ({ items: [], slots: [] });

export const MAX_ITEMS = 300;
export const MAX_SESSIONS = 10;
export const LABEL_MAX = 40;
export const MAX_CLASSES = 10;

type Clean<T> = { ok: true; value: T } | { ok: false; error: string };

// Bij twee lesuren na elkaar is `period` het eerste uur en `pair` true: het uur erna hoort erbij.
export type CareOption = { day: number; period: number; subjects: string[]; score: number; reasons: string[]; pair?: true };

const norm = (s: string) => s.trim().toLowerCase();
const sameSlot = (a: { day: number; period: number }, b: { day: number; period: number }) => a.day === b.day && a.period === b.period;
// Dezelfde leerling: dezelfde initialen in dezelfde klas (bv. kine en logo voor dezelfde leerling).
export const sameStudent = (a: Pick<CareItem, "label" | "classIds">, b: Pick<CareItem, "label" | "classIds">) => studentKey(a.label) === studentKey(b.label) && a.classIds.some((c) => b.classIds.includes(c));

/** Alles wat in het rooster op een lesuur gebeurt, per les, met de vakken van een klas en de bezetting van leerkrachten. */
function weekIndex(data: Pick<SchoolData, "lessons">, placements: Placement[]) {
  const lessons = new Map(data.lessons.map((l) => [l.id, l]));
  const classAt = new Map<string, Lesson[]>();
  const staffAt = new Set<string>();
  const staffDays = new Map<string, Set<number>>();
  const roomAt = new Set<string>();
  for (const p of placements) {
    const lesson = lessons.get(p.lesson_id);
    if (!lesson) continue;
    if (p.room_id) roomAt.add(`${p.room_id}@${p.day}@${p.period}`);
    for (const c of lesson.class_ids) {
      const key = `${c}@${p.day}@${p.period}`;
      const list = classAt.get(key) ?? [];
      if (!list.includes(lesson)) list.push(lesson);
      classAt.set(key, list);
    }
    for (const t of lesson.teacher_ids) {
      staffAt.add(`${t}@${p.day}@${p.period}`);
      staffDays.set(t, (staffDays.get(t) ?? new Set()).add(p.day));
    }
  }
  return { classAt, staffAt, staffDays, roomAt };
}

type Index = ReturnType<typeof weekIndex>;

/**
 * Waarom een uur niet kan voor deze begeleiding, of null als het kan. `others` zijn de andere
 * ingeplande uren (zonder dit uur zelf).
 */
function blocked(
  data: SchoolData,
  index: Index,
  plan: CarePlan,
  item: CareItem,
  slot: { day: number; period: number },
  others: CareSlot[],
  items: Map<string, CareItem> = new Map(plan.items.map((i) => [i.id, i])),
): string | null {
  const { day, period } = slot;
  if (day < 0 || day >= data.grid.days.length || period < 0 || period >= data.grid.periods.length) return "Dat lesuur bestaat niet.";
  if (data.grid.closed.some((s) => sameSlot(s, slot))) return "De school is dan dicht.";
  if (item.classIds.length === 0) return "De klas bestaat niet meer.";
  const avoid = new Set(item.inClass ? [] : item.avoid.map(norm));
  for (const classId of item.classIds) {
    const klas = data.classes.find((c) => c.id === classId);
    if (!klas) return "De klas bestaat niet meer.";
    if (klas.unavailable?.some((s) => sameSlot(s, slot))) return `${klas.name} is dan niet op school.`;
    const lessons = index.classAt.get(`${classId}@${day}@${period}`) ?? [];
    if (lessons.length === 0) return `${klas.name} heeft dan geen les.`;
    const missed = lessons.find((l) => avoid.has(norm(l.subject)));
    if (missed) return item.classIds.length > 1 ? `${klas.name} mist dan ${missed.subject}.` : `De leerling mist dan ${missed.subject}.`;
  }
  const gone = awayAt(plan, item, slot);
  if (gone) return item.classIds.length > 1 ? `${gone.label} is dan niet op school.` : "De leerling is dan niet op school.";
  const staff = data.teachers.find((t) => t.id === item.staffId);
  if (!staff) return "De begeleider bestaat niet meer.";
  if (index.staffAt.has(`${staff.id}@${day}@${period}`)) return `${staff.name} geeft dan zelf les.`;
  if (staff.unavailable.some((s) => sameSlot(s, slot))) return `${staff.name} is dan niet beschikbaar.`;
  const room = item.roomId && !item.inClass ? data.rooms.find((r) => r.id === item.roomId) : undefined;
  if (item.roomId && !item.inClass && !room) return "Het lokaal bestaat niet meer.";
  if (room?.unavailable?.some((s) => sameSlot(s, slot))) return `${room.name} is dan niet beschikbaar.`;
  if (room && index.roomAt.has(`${room.id}@${day}@${period}`)) return `${room.name} is dan bezet door een les.`;
  for (const o of others) {
    if (!sameSlot(o, slot)) continue;
    const other = items.get(o.itemId);
    if (!other) continue;
    if (other.id === item.id) return "Dit uur staat er al.";
    if (!overlapping(other, item)) continue;
    if (other.staffId === item.staffId) return `${other.label} heeft dan al begeleiding bij ${staff.name}.`;
    if (sameStudent(other, item)) return `${item.label} heeft dan al andere begeleiding.`;
    if (room && other.roomId === room.id) return `In ${room.name} heeft ${other.label} dan al begeleiding.`;
  }
  return null;
}

const othersThan = (plan: CarePlan, slot: CareSlot) => plan.slots.filter((s) => s !== slot);

/**
 * Per begeleiding de weekdagen waarop de leerling er niet is (bv. op stage): daar stelt Roostr geen uur
 * voor. Een uur dat er al staat, blijft staan (een stage duurt vaak maar enkele weken).
 */
export type CareAway = Map<string, Set<number>>;

/** De uren die nog kunnen voor deze begeleiding, de beste eerst. */
export function careOptions(data: SchoolData, placements: Placement[], plan: CarePlan, itemId: string, away?: CareAway): CareOption[] {
  const item = plan.items.find((i) => i.id === itemId);
  if (!item) return [];
  const index = weekIndex(data, placements);
  return optionsWith(data, index, plan, item, away);
}

/** De keuzes voor meerdere begeleidingen tegelijk (het rooster één keer doorlopen): per id. */
export function careOptionsFor(data: SchoolData, placements: Placement[], plan: CarePlan, itemIds: string[], away?: CareAway): Map<string, CareOption[]> {
  const index = weekIndex(data, placements);
  const out = new Map<string, CareOption[]>();
  for (const id of itemIds) {
    const item = plan.items.find((i) => i.id === id);
    if (item) out.set(id, optionsWith(data, index, plan, item, away));
  }
  return out;
}

function optionsWith(data: SchoolData, index: Index, plan: CarePlan, item: CareItem, away?: CareAway): CareOption[] {
  const staff = data.teachers.find((t) => t.id === item.staffId);
  const mine = plan.slots.filter((s) => s.itemId === item.id);
  const items = new Map(plan.items.map((i) => [i.id, i]));
  const staffSlots = plan.slots.filter((s) => { const other = items.get(s.itemId); return other?.staffId === item.staffId && overlapping(other, item); });
  const missedBefore = new Map<string, number>();
  const lessonsAt = (day: number, period: number) => item.classIds.flatMap((c) => index.classAt.get(`${c}@${day}@${period}`) ?? []);
  // Wat dezelfde leerling al mist, ook bij een andere begeleider (bv. kine en logo), behalve begeleiding in de klas.
  const sameKid = new Set(plan.items.filter((i) => !i.inClass && sameStudent(i, item) && overlapping(i, item)).map((i) => i.id));
  for (const s of plan.slots.filter((x) => sameKid.has(x.itemId))) {
    for (const l of lessonsAt(s.day, s.period)) missedBefore.set(norm(l.subject), (missedBefore.get(norm(l.subject)) ?? 0) + 1);
  }
  // Hoeveel lesuren per week de klas van een vak heeft (één keer per vak).
  const hoursOf = new Map<string, number>();
  const subjectHours = (subject: string) => {
    const key = norm(subject);
    if (!hoursOf.has(key))
      hoursOf.set(key, Math.max(0, ...item.classIds.map((c) => data.lessons.filter((l) => norm(l.subject) === key && l.class_ids.includes(c)).reduce((n, l) => n + l.hours * (l.week ? 0.5 : 1), 0))));
    return hoursOf.get(key)!;
  };
  // De ingeplande uren per lesuur: blocked() kijkt alleen naar uren op hetzelfde lesuur.
  const atSlot = new Map<string, CareSlot[]>();
  for (const s of plan.slots) atSlot.set(`${s.day}-${s.period}`, [...(atSlot.get(`${s.day}-${s.period}`) ?? []), s]);
  const othersAt = (day: number, period: number) => atSlot.get(`${day}-${period}`) ?? [];
  const out: CareOption[] = [];
  data.grid.days.forEach((_, day) => {
    data.grid.periods.forEach((_, period) => {
      const slot = { day, period };
      if (away?.get(item.id)?.has(day)) return;
      if (blocked(data, index, plan, item, slot, othersAt(day, period), items)) return;
      // Twee lesuren na elkaar: het uur erna moet ook kunnen (zonder middagpauze ertussen).
      if (item.pair && (!periodsFollow(data.grid, period) || blocked(data, index, plan, item, { day, period: period + 1 }, [...othersAt(day, period + 1), { itemId: item.id, day, period }], items))) return;
      const lessons = item.pair ? [...new Set([...lessonsAt(day, period), ...lessonsAt(day, period + 1)])] : lessonsAt(day, period);
      const reasons: string[] = [];
      let score = 0;
      if (mine.some((s) => s.day === day)) {
        score -= 4;
        reasons.push("al begeleiding die dag");
      }
      const atSchool = (index.staffDays.get(item.staffId)?.has(day) ?? false) || staffSlots.some((s) => s.day === day);
      if (atSchool) {
        score += 2;
        reasons.push("begeleider is die dag op school");
      }
      const adjacent = [period - 1, period + (item.pair ? 2 : 1)].some(
        (p) => index.staffAt.has(`${item.staffId}@${day}@${p}`) || staffSlots.some((s) => s.day === day && s.period === p),
      );
      if (adjacent) {
        score += 1;
        reasons.push("sluit aan");
      }
      const repeats = item.inClass ? 0 : Math.max(0, ...lessons.map((l) => missedBefore.get(norm(l.subject)) ?? 0));
      if (repeats > 0) {
        score -= 2 * repeats;
        reasons.push("mist dat vak al");
      }
      // De leerling zou dan de helft of meer van een vak missen: liever niet.
      // Bij twee lesuren na elkaar telt een vak dat in beide uren valt, twee keer.
      const hereCount = (subject: string) => (item.pair ? [period, period + 1] : [period]).filter((p) => lessonsAt(day, p).some((l) => norm(l.subject) === norm(subject))).length;
      const half = !item.inClass && lessons.some((l) => {
        const total = subjectHours(l.subject);
        return total > 0 && ((missedBefore.get(norm(l.subject)) ?? 0) + hereCount(l.subject)) * 2 >= total;
      });
      if (half) {
        score -= 3;
        reasons.push("mist dan de helft van dat vak");
      }
      if (staff?.wishes.some((w) => sameSlot(w.slot, slot))) {
        score -= 2;
        reasons.push("begeleider liever niet");
      }
      out.push({ day, period, subjects: [...new Set(lessons.map((l) => l.subject))], score, reasons, ...(item.pair ? { pair: true as const } : {}) });
    });
  });
  return out.sort((a, b) => b.score - a.score || a.day - b.day || a.period - b.period);
}

/** Wat er mis is met het plan: uren die niet meer kunnen, en begeleidingen met te weinig uren. */
export function careIssues(data: SchoolData, placements: Placement[], plan: CarePlan) {
  const index = weekIndex(data, placements);
  const items = new Map(plan.items.map((i) => [i.id, i]));
  const slots = new Map<CareSlot, string>();
  for (const slot of plan.slots) {
    const item = items.get(slot.itemId);
    if (!item) continue;
    const why = blocked(data, index, plan, item, slot, othersThan(plan, slot), items);
    if (why) slots.set(slot, why);
  }
  for (const slot of unpaired(data, plan)) if (!slots.has(slot)) slots.set(slot, "Twee lesuren na elkaar: het andere lesuur ontbreekt.");
  const short = new Map<string, number>();
  for (const item of plan.items) {
    const have = plan.slots.filter((s) => s.itemId === item.id && !slots.has(s)).length;
    if (have < careHours(item)) short.set(item.id, careHours(item) - have);
  }
  return { slots, short };
}

/**
 * Vult elke begeleiding aan tot haar aantal uren per week: eerst de begeleidingen met de minste
 * mogelijkheden. Uren die al staan en nog kunnen, blijven staan; uren die niet meer kunnen, vallen weg.
 */
export function planCare(data: SchoolData, placements: Placement[], plan: CarePlan, away?: CareAway): CarePlan {
  const index = weekIndex(data, placements);
  const { slots: bad } = careIssues(data, placements, plan);
  let next: CarePlan = { ...plan, slots: plan.slots.filter((s) => !bad.has(s) && plan.items.some((i) => i.id === s.itemId)) };
  // Te veel uren voor een begeleiding (na het verlagen van het aantal): de laatste vallen weg.
  next = {
    ...next,
    slots: next.slots.filter((s, i, all) => {
      const item = plan.items.find((x) => x.id === s.itemId)!;
      return all.slice(0, i + 1).filter((x) => x.itemId === s.itemId).length <= careHours(item);
    }),
  };
  // Een uur van twee na elkaar zonder partner valt ook weg; Roostr zoekt dan twee nieuwe uren.
  const alone = unpaired(data, next);
  next = { ...next, slots: next.slots.filter((s) => !alone.has(s)) };
  const missing = () => plan.items.filter((i) => next.slots.filter((s) => s.itemId === i.id).length < careHours(i));
  // De keuzes van een begeleiding veranderen alleen door een nieuw uur van dezelfde begeleider, dezelfde leerling of
  // in hetzelfde lokaal (zie blocked en de score): de andere keuzes blijven bewaard tussen twee stappen.
  const cache = new Map<string, CareOption[]>();
  const related = (a: CareItem, b: CareItem) =>
    a.id === b.id || a.staffId === b.staffId || sameStudent(a, b) || (!!a.roomId && !a.inClass && a.roomId === b.roomId);
  for (let guard = 0; guard < MAX_ITEMS * MAX_SESSIONS; guard++) {
    const open = missing()
      .map((item) => {
        if (!cache.has(item.id)) cache.set(item.id, optionsWith(data, index, next, item, away));
        return { item, options: cache.get(item.id)! };
      })
      .filter((x) => x.options.length > 0)
      .sort((a, b) => a.options.length - b.options.length || a.item.label.localeCompare(b.item.label, "nl"));
    if (open.length === 0) break;
    const { item, options } = open[0];
    const [best] = options;
    const added = best.pair ? [best.period, best.period + 1] : [best.period];
    next = { ...next, slots: [...next.slots, ...added.map((period) => ({ itemId: item.id, day: best.day, period }))] };
    for (const other of plan.items) if (related(other, item)) cache.delete(other.id);
  }
  return next;
}

export type CareLoad = { planned: number; asked: number; teaching: number; target: number | null };

/**
 * Hoe vol de week van een begeleider is: ingeplande en gevraagde uren begeleiding, eigen lesuren
 * (in de drukste week bij A- en B-weken) en de opdracht als die ingevuld is.
 */
export function careLoad(data: Pick<SchoolData, "lessons" | "teachers">, plan: CarePlan, staffId: string): CareLoad {
  const items = plan.items.filter((i) => i.staffId === staffId);
  const ids = new Set(items.map((i) => i.id));
  return {
    planned: plan.slots.filter((s) => ids.has(s.itemId)).length,
    asked: items.reduce((n, i) => n + careHours(i), 0),
    teaching: teacherHours(data).get(staffId) ?? 0,
    target: data.teachers.find((t) => t.id === staffId)?.target_hours ?? null,
  };
}

/** "5 van 6 uren begeleiding ingepland en 2 lesuren les: samen 7, de opdracht is 12." */
export function careLoadText(load: CareLoad): string {
  const care = `${load.planned} van ${load.asked} ${load.asked === 1 ? "uur" : "uren"} begeleiding ingepland`;
  const lessons = load.teaching > 0 ? ` en ${load.teaching} ${load.teaching === 1 ? "lesuur" : "lesuren"} les` : "";
  const total = load.planned + load.teaching;
  if (load.target === null) return `${care}${lessons}.`;
  const verdict = total > load.target ? `, ${total - load.target} meer dan de opdracht van ${load.target}` : total < load.target ? `, de opdracht is ${load.target}` : `, precies de opdracht`;
  return `${care}${lessons}: samen ${total}${verdict}.`;
}

/** Een lokaal dat elke week op een lesuur bezet is door begeleiding: zonder leerling, voor reserveren en het deurbordje. */
export type CareRoomSlot = { roomId: string; day: number; period: number; staffId: string; from?: string; until?: string };

/** De uren waarop een lokaal bezet is door begeleiding. Alleen lokaal, uur en begeleider, nooit de leerling. */
export function careRoomSlots(plan: CarePlan): CareRoomSlot[] {
  const items = new Map(plan.items.map((i) => [i.id, i]));
  return plan.slots.flatMap((s) => {
    const item = items.get(s.itemId);
    return item?.roomId && !item.inClass
      ? [{ roomId: item.roomId, day: s.day, period: s.period, staffId: item.staffId, ...(item.from ? { from: item.from } : {}), ...(item.until ? { until: item.until } : {}) }]
      : [];
  });
}

/** De begeleidingen van één personeelslid, per dag en lesuur. */
export function careOf(plan: CarePlan, staffId: string): { item: CareItem; slot: CareSlot }[] {
  const items = new Map(plan.items.filter((i) => i.staffId === staffId).map((i) => [i.id, i]));
  return plan.slots
    .filter((s) => items.has(s.itemId))
    .map((slot) => ({ item: items.get(slot.itemId)!, slot }))
    .sort((a, b) => a.slot.day - b.slot.day || a.slot.period - b.slot.period);
}

/** Alleen wat één personeelslid zelf aanbelangt: voor wie de begeleiding niet plant. */
export function onlyStaff(plan: CarePlan, staffId: string | null): CarePlan {
  if (!staffId) return emptyCarePlan();
  const items = plan.items.filter((i) => i.staffId === staffId);
  const away = (plan.away ?? []).filter((a) => items.some((i) => sameStudent({ label: a.label, classIds: [a.classId] }, i)));
  return { items, slots: plan.slots.filter((s) => items.some((i) => i.id === s.itemId)), ...(away.length > 0 ? { away } : {}) };
}

/** De klassen waarvan dit personeelslid klastitularis is (bij Gegevens, Klassen). */
export function titularClassIds(data: Pick<SchoolData, "classes">, teacherId: string | null): string[] {
  return teacherId ? data.classes.filter((c) => c.titular_id === teacherId).map((c) => c.id) : [];
}

/**
 * Alleen de leerlingen uit deze klassen, met hun uren en wanneer ze niet op school zijn: voor de klastitularis.
 * Een groepje telt mee als een van zijn klassen erbij is.
 */
export function onlyClasses(plan: CarePlan, classIds: string[]): CarePlan {
  const set = new Set(classIds);
  const items = plan.items.filter((i) => i.classIds.some((c) => set.has(c)));
  const ids = new Set(items.map((i) => i.id));
  const away = (plan.away ?? []).filter((a) => set.has(a.classId));
  return { items, slots: plan.slots.filter((s) => ids.has(s.itemId)), ...(away.length > 0 ? { away } : {}) };
}

/** De vakken die deze klassen volgens de lesopdrachten hebben, alfabetisch. */
export function subjectsOfClasses(data: Pick<SchoolData, "lessons">, classIds: string[]): string[] {
  const seen = new Map<string, string>();
  for (const l of data.lessons) if (l.class_ids.some((c) => classIds.includes(c)) && !seen.has(norm(l.subject))) seen.set(norm(l.subject), l.subject.trim());
  return [...seen.values()].sort((a, b) => a.localeCompare(b, "nl"));
}

/** Leest wat de browser stuurt; verwijzingen naar personeel of klassen die niet bestaan, worden geweigerd. */
export function cleanCarePlan(data: SchoolData, input: unknown): Clean<CarePlan> {
  if (!input || typeof input !== "object") return { ok: false, error: "De begeleiding kon niet gelezen worden." };
  const raw = input as Record<string, unknown>;
  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const rawSlots = Array.isArray(raw.slots) ? raw.slots : [];
  if (rawItems.length > MAX_ITEMS) return { ok: false, error: `Hoogstens ${MAX_ITEMS} begeleidingen.` };
  const staff = new Set(data.teachers.map((t) => t.id));
  const classes = new Set(data.classes.map((c) => c.id));
  const rooms = new Set(data.rooms.map((r) => r.id));
  const items: CareItem[] = [];
  for (const entry of rawItems) {
    const i = (entry ?? {}) as Record<string, unknown>;
    const id = typeof i.id === "string" ? i.id.trim() : "";
    const label = typeof i.label === "string" ? i.label.trim() : "";
    if (!id || id.length > 64 || items.some((x) => x.id === id)) return { ok: false, error: "Een begeleiding heeft geen geldige sleutel." };
    if (!label || label.length > LABEL_MAX) return { ok: false, error: `Geef elke leerling initialen of een code van hoogstens ${LABEL_MAX} tekens.` };
    if (typeof i.staffId !== "string" || !staff.has(i.staffId)) return { ok: false, error: `De begeleider van ${label} bestaat niet meer.` };
    const classIds = classIdsOf(i);
    if (classIds.length === 0 || classIds.length > MAX_CLASSES || classIds.some((c) => !classes.has(c))) return { ok: false, error: `De klas van ${label} bestaat niet meer.` };
    const sessions = typeof i.sessions === "number" && Number.isInteger(i.sessions) ? i.sessions : 0;
    if (sessions < 1 || sessions > MAX_SESSIONS) return { ok: false, error: `${label}: 1 tot ${MAX_SESSIONS} keer per week.` };
    const inClass = i.inClass === true;
    const avoid = inClass ? [] : [...new Set((Array.isArray(i.avoid) ? i.avoid : []).filter((s): s is string => typeof s === "string").map((s) => s.trim()).filter(Boolean))].slice(0, 40);
    // Een lokaal dat niet (meer) bestaat, valt stil weg: de begeleiding heeft dan geen vast lokaal. In de klas: geen lokaal.
    const roomId = !inClass && typeof i.roomId === "string" && rooms.has(i.roomId) ? i.roomId : undefined;
    const pair = i.pair === true;
    const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
    const from = day(i.from);
    const until = day(i.until);
    if (from && until && from > until) return { ok: false, error: `${label}: de begeleiding begint na de laatste dag.` };
    items.push({
      id,
      staffId: i.staffId,
      label,
      classIds,
      sessions,
      avoid,
      ...(roomId ? { roomId } : {}),
      ...(inClass ? { inClass } : {}),
      ...(pair ? { pair } : {}),
      ...(from ? { from } : {}),
      ...(until ? { until } : {}),
    });
  }
  const slots: CareSlot[] = [];
  for (const entry of rawSlots) {
    const s = (entry ?? {}) as Record<string, unknown>;
    const item = items.find((i) => i.id === s.itemId);
    const day = typeof s.day === "number" && Number.isInteger(s.day) ? s.day : -1;
    const period = typeof s.period === "number" && Number.isInteger(s.period) ? s.period : -1;
    if (!item || day < 0 || day >= data.grid.days.length || period < 0 || period >= data.grid.periods.length) continue;
    if (slots.some((x) => x.itemId === item.id && x.day === day && x.period === period)) continue;
    if (slots.filter((x) => x.itemId === item.id).length >= careHours(item)) continue;
    slots.push({ itemId: item.id, day, period });
  }
  const rawAway = Array.isArray(raw.away) ? raw.away : [];
  if (rawAway.length > MAX_AWAY) return { ok: false, error: `Hoogstens ${MAX_AWAY} leerlingen die niet altijd op school zijn.` };
  const away: StudentAway[] = [];
  for (const entry of rawAway) {
    const a = (entry ?? {}) as Record<string, unknown>;
    const id = typeof a.id === "string" ? a.id.trim() : "";
    const label = typeof a.label === "string" ? a.label.trim() : "";
    if (!id || id.length > 64 || away.some((x) => x.id === id)) return { ok: false, error: "Een leerling die niet altijd op school is, heeft geen geldige sleutel." };
    if (!label || label.length > LABEL_MAX) return { ok: false, error: `Geef elke leerling initialen of een code van hoogstens ${LABEL_MAX} tekens.` };
    if (typeof a.classId !== "string" || !classes.has(a.classId)) return { ok: false, error: `De klas van ${label} bestaat niet meer.` };
    const awaySlots: { day: number; period: number }[] = [];
    for (const s of Array.isArray(a.slots) ? a.slots : []) {
      const r = (s ?? {}) as Record<string, unknown>;
      const day = typeof r.day === "number" && Number.isInteger(r.day) ? r.day : -1;
      const period = typeof r.period === "number" && Number.isInteger(r.period) ? r.period : -1;
      if (day < 0 || day >= data.grid.days.length || period < 0 || period >= data.grid.periods.length) continue;
      if (awaySlots.some((x) => x.day === day && x.period === period) || awaySlots.length >= MAX_AWAY_SLOTS) continue;
      awaySlots.push({ day, period });
    }
    awaySlots.sort((x, y) => x.day - y.day || x.period - y.period);
    away.push({ id, label, classId: a.classId, slots: awaySlots });
  }
  return { ok: true, value: { items, slots, ...(away.length > 0 ? { away } : {}) } };
}

/** Na het verwijderen van personeel of klassen: begeleidingen die ernaar verwezen, vallen weg. */
export function pruneCarePlan(data: Pick<SchoolData, "teachers" | "classes" | "rooms">, plan: CarePlan): CarePlan {
  const items = plan.items
    .map(({ roomId, ...i }): CareItem => ({
      ...i,
      classIds: classIdsOf(i).filter((c) => data.classes.some((k) => k.id === c)),
      ...(roomId && data.rooms.some((r) => r.id === roomId) ? { roomId } : {}),
    }))
    .filter((i) => data.teachers.some((t) => t.id === i.staffId) && i.classIds.length > 0);
  const away = (plan.away ?? []).filter((a) => data.classes.some((k) => k.id === a.classId));
  return { items, slots: plan.slots.filter((s) => items.some((i) => i.id === s.itemId)), ...(away.length > 0 ? { away } : {}) };
}

/** De klassen van een begeleiding; ook voor wat bewaard werd toen er maar één klas kon (`classId`). */
export function classIdsOf(raw: unknown): string[] {
  const r = (raw ?? {}) as { classIds?: unknown; classId?: unknown };
  const list = Array.isArray(r.classIds) ? r.classIds : typeof r.classId === "string" ? [r.classId] : [];
  return [...new Set(list.filter((c): c is string => typeof c === "string"))];
}
