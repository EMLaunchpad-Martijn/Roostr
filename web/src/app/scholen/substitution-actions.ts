"use server";

import { scheduleOn } from "@/lib/approval";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { addDays, isoDate, longDate, parseIsoDate } from "@/lib/holidays";
import { absenceReportedMail, interimMail, lessonMovedMail, substitutionMail } from "@/lib/mail-templates";
import { can } from "@/lib/permissions";
import { membersWho } from "@/lib/server/approval";
import { getTeacherLink } from "@/lib/server/teachers";
import { dayOf } from "@/lib/wish-period";
import { authorize } from "@/lib/server/authorize";
import { getDutyPlan } from "@/lib/server/duties";
import { mailEnabled, sendMail } from "@/lib/server/mail";
import { notify } from "@/lib/server/notifications";
import { interimText, movedText, substitutionText } from "@/lib/notifications";
import { cleanMoves, moveItems } from "@/lib/lesson-moves";
import { listSchedules } from "@/lib/server/schools";
import { getDailySchoolData } from "@/lib/server/activities";
import { getSubstitutionDay, listSubstitutionDays, storeSubstitutionDay } from "@/lib/server/substitutions";
import { pruneCarePlan } from "@/lib/care";
import { getCarePlan } from "@/lib/server/care";
import { getMeetingPlan } from "@/lib/server/meetings";
import { meetingBusy, pruneMeetingPlan } from "@/lib/meetings";
import type { DutyPlan } from "@/lib/duties";
import type { SchoolData } from "@/lib/school-schema";
import type { Placement } from "@/lib/types";
import { listLinkedTeachers } from "@/lib/server/teachers";
import {
  affectedDuties,
  affectedLessons,
  absencePartLabels,
  canWithdrawOwnAbsence,
  careOn,
  cleanSubstitutionDay,
  schoolOpen,
  dayIndexOf,
  MAX_EXTEND_DAYS,
  MAX_INTERIM_DAYS,
  withInterim,
  newSubstitutes,
  schoolDaysAfter,
  withAbsence,
  relevantDutySubstitutions,
  relevantSubstitutions,
  schoolYearStart,
  substituteItems,
  suggestForDays,
  cleanTasks,
  ownAffected,
  withTasks,
  withMoves,
  type FilledDay,
  type LessonMove,
  type SubstitutionDay,
} from "@/lib/substitutions";
import type { ActionResult } from "./actions";

const origin = () => process.env.BETTER_AUTH_URL ?? "http://localhost:3000";

/**
 * Bewaart wie op deze dag afwezig is en wat er met hun lessen gebeurt. Alleen wie een rooster
 * mag publiceren (beheerder, roostermaker, directie) plant vervangingen. Met `notify` krijgen
 * vervangers met een account een mail, maar alleen als ze er iets nieuws bij krijgen.
 */
export async function saveSubstitutionDay(
  organizationId: string,
  date: string,
  input: unknown,
  notify = false,
): Promise<ActionResult & { mailed?: number; moves?: LessonMove[] }> {
  const ok = await authorize(organizationId, "rooster", "publiceren");
  if (!ok) return { ok: false, error: "Je mag in deze school geen vervangingen plannen." };
  const d = parseIsoDate(date);
  if (!d || d.getUTCFullYear() < 2000 || d.getUTCFullYear() > 2100) return { ok: false, error: "Die datum bestaat niet." };
  const stored = await getDailySchoolData(organizationId);
  if (!stored) return { ok: false, error: "Deze school heeft nog geen gegevens." };
  const school = { name: ok.membership.schoolName, ...stored.data };
  if (dayIndexOf(school.grid, date) === null) return { ok: false, error: "Op die dag is er geen les." };
  const clean = cleanSubstitutionDay(school, input);
  if (!clean.ok) return clean;
  const published = scheduleOn(await listSchedules(organizationId), date);
  if (!published) return { ok: false, error: "Publiceer eerst een rooster: vervangingen gaan over het gepubliceerde rooster." };
  // Verschoven lessen eerst: daarna rekent alles met de lessen op hun nieuwe uur.
  const meetings = await getMeetingPlan(organizationId);
  const moves = cleanMoves(school, published.placements, date, clean.value, (input as { moves?: unknown } | null)?.moves, meetingBusy(school, meetings, date));
  const placements = withMoves(school, published.placements, date, moves);
  const affected = affectedLessons(school, placements, date, clean.value.absences);
  const plan = await getDutyPlan(organizationId);
  const duties = affectedDuties(school, plan, date, clean.value.absences);
  // De opdrachten voor de vervanger zijn van de afwezige leerkracht zelf: die komen uit wat bewaard is,
  // niet uit de browser van de roostermaker (die kan een oudere stand open hebben).
  const current = await getSubstitutionDay(organizationId, date);
  const tasksOf = (teacherId: string) => current.absences.find((a) => a.teacherId === teacherId)?.tasks;
  const day = {
    absences: clean.value.absences.map((a) => withTasks(a, tasksOf(a.teacherId) ?? [])),
    substitutions: relevantSubstitutions(affected, clean.value.substitutions),
    duties: relevantDutySubstitutions(duties, clean.value.duties),
    moves,
  };
  const before = notify ? substituteItems(school, published.placements, date, current, plan) : null;
  await storeSubstitutionDay(organizationId, date, day, ok.session.user.id);
  const mailed = before
    ? await mailNewSubstitutes({ organizationId, schoolName: ok.membership.schoolName, userId: ok.session.user.id, school, placements: published.placements, plan, date, before, beforeMoves: moveItems(school, current), day })
    : 0;
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true, mailed, moves };
}

/** Stuurt een mail aan wie op deze dag iets nieuws overneemt (niet aan wie zelf bewaart). Geeft terug hoeveel. */
async function mailNewSubstitutes(input: {
  organizationId: string;
  schoolName: string;
  userId: string;
  school: SchoolData;
  placements: Placement[];
  plan: DutyPlan | null;
  date: string;
  before: ReturnType<typeof substituteItems>;
  beforeMoves?: ReturnType<typeof moveItems>;
  day: SubstitutionDay;
}): Promise<number> {
  const { organizationId, schoolName, date } = input;
  const items = substituteItems(input.school, input.placements, date, input.day, input.plan);
  const fresh = new Set(newSubstitutes(input.before, items));
  // Wie een eigen les ziet verschuiven, krijgt daar apart bericht van.
  const moved = moveItems(input.school, input.day);
  const freshMoves = new Set(newSubstitutes(input.beforeMoves ?? new Map(), moved));
  const movers = (await listLinkedTeachers(organizationId)).filter((t) => freshMoves.has(t.teacherId) && t.userId !== input.userId);
  for (const r of movers) {
    await notify(organizationId, [r.userId], {
      kind: "vervanging",
      text: movedText(longDate(date), (moved.get(r.teacherId) ?? []).map((i) => i.text)),
      href: `/scholen/${organizationId}/mijn-dag?datum=${date}`,
    });
  }
  if (mailEnabled() && movers.length > 0) {
    const url = `${origin()}/scholen/${organizationId}/mijn-dag?datum=${date}`;
    after(async () => {
      for (const r of movers) {
        try {
          await sendMail(r.email, lessonMovedMail({ name: r.userName, schoolName, dateText: longDate(date), items: (moved.get(r.teacherId) ?? []).map((i) => i.text), url }));
        } catch (e) {
          console.error("Een leerkracht verwittigen over een verschoven les lukte niet:", e);
        }
      }
    });
  }
  const receivers = (await listLinkedTeachers(organizationId)).filter((t) => fresh.has(t.teacherId) && t.userId !== input.userId);
  // Een melding in Roostr voor elke nieuwe vervanger, ook zonder mailserver.
  for (const r of receivers) {
    await notify(organizationId, [r.userId], {
      kind: "vervanging",
      text: substitutionText(longDate(date), (items.get(r.teacherId) ?? []).map((i) => i.text)),
      href: `/scholen/${organizationId}/mijn-dag?datum=${date}`,
    });
  }
  if (!mailEnabled()) return 0;
  const url = `${origin()}/scholen/${organizationId}/vervangingen?datum=${date}`;
  after(async () => {
    for (const r of receivers) {
      try {
        const list = (items.get(r.teacherId) ?? []).map((i) => i.text);
        await sendMail(r.email, substitutionMail({ name: r.userName, schoolName, dateText: longDate(date), items: list, url }));
      } catch (e) {
        console.error("Een vervanger verwittigen lukte niet:", e);
      }
    }
  });
  return receivers.length;
}

const MAX_FILL_DAYS = 10;

/**
 * Vult de open lessen en toezichten van enkele lesdagen in één keer met het beste voorstel (vandaag of
 * later, alleen dagen met afwezigen). Wat al beslist is, blijft staan. Eerlijk gespreid over die dagen.
 */
export async function fillSubstitutionDays(
  organizationId: string,
  dates: string[],
  notify = false,
): Promise<ActionResult & { days?: FilledDay[]; mailed?: number }> {
  const ok = await authorize(organizationId, "rooster", "publiceren");
  if (!ok) return { ok: false, error: "Je mag in deze school geen vervangingen plannen." };
  const today = dayOf(new Date());
  const wanted = [...new Set(dates)].filter((d) => typeof d === "string" && parseIsoDate(d) && d >= today).sort().slice(0, MAX_FILL_DAYS);
  if (wanted.length === 0) return { ok: false, error: "Kies lesdagen van vandaag of later." };
  const stored = await getDailySchoolData(organizationId);
  if (!stored) return { ok: false, error: "Deze school heeft nog geen gegevens." };
  const school = stored.data;
  const published = scheduleOn(await listSchedules(organizationId), wanted[0]);
  if (!published) return { ok: false, error: "Publiceer eerst een rooster: vervangingen gaan over het gepubliceerde rooster." };
  const plan = await getDutyPlan(organizationId);
  const carePlan = pruneCarePlan(school, await getCarePlan(organizationId));
  const yearStart = schoolYearStart(wanted[0]);
  const history = await listSubstitutionDays(organizationId, yearStart, wanted.at(-1)!);
  const days = wanted
    .filter((d) => dayIndexOf(school.grid, d) !== null)
    .map((date): { date: string; day: SubstitutionDay | null } => {
      const row = history.find((h) => h.date === date);
      return { date, day: row ? { absences: row.absences, substitutions: row.substitutions, duties: row.duties ?? [] } : null };
    })
    .filter((d): d is { date: string; day: SubstitutionDay } => d.day !== null && d.day.absences.length > 0);
  const result = suggestForDays(school, published.placements, days, history, plan, carePlan, pruneMeetingPlan(school, await getMeetingPlan(organizationId)));
  let mailed = 0;
  for (const r of result) {
    if (r.filled === 0) continue;
    const old = days.find((d) => d.date === r.date)!.day;
    await storeSubstitutionDay(organizationId, r.date, r.day, ok.session.user.id);
    if (notify) {
      const before = substituteItems(school, published.placements, r.date, old, plan);
      mailed += await mailNewSubstitutes({ organizationId, schoolName: ok.membership.schoolName, userId: ok.session.user.id, school, placements: published.placements, plan, date: r.date, before, day: r.day });
    }
  }
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true, days: result, mailed };
}

/**
 * Meldt een leerkracht ook afwezig op de volgende lesdagen tot en met `until` (de hele dag, met
 * dezelfde opmerking). Op die dagen zijn de lessen nog niet geregeld: dat gebeurt per dag.
 */
export async function extendAbsence(
  organizationId: string,
  date: string,
  input: { teacherId: string; note: string },
  until: string,
): Promise<ActionResult & { days?: string[]; limited?: boolean }> {
  const ok = await authorize(organizationId, "rooster", "publiceren");
  if (!ok) return { ok: false, error: "Je mag in deze school geen vervangingen plannen." };
  if (!parseIsoDate(date) || !parseIsoDate(until) || until <= date) return { ok: false, error: "Kies een einddatum na deze dag." };
  const stored = await getDailySchoolData(organizationId);
  if (!stored) return { ok: false, error: "Deze school heeft nog geen gegevens." };
  if (!stored.data.teachers.some((t) => t.id === input.teacherId)) return { ok: false, error: "Die leerkracht bestaat niet meer." };
  const note = typeof input.note === "string" ? input.note.trim().slice(0, 200) : "";
  const days = schoolDaysAfter(stored.data, date, until);
  if (days.length === 0) return { ok: false, error: "Tussen deze dag en die einddatum is er geen lesdag." };
  for (const d of days) {
    const day = await getSubstitutionDay(organizationId, d);
    await storeSubstitutionDay(organizationId, d, withAbsence(day, { teacherId: input.teacherId, part: null, note }), ok.session.user.id);
  }
  revalidatePath(`/scholen/${organizationId}`, "layout");
  // Langer dan MAX_EXTEND_DAYS lesdagen: de rest meldt de roostermaker later.
  return { ok: true, days, limited: days.length === MAX_EXTEND_DAYS && days.at(-1)! < until };
}

/**
 * Een interim voor een langere afwezigheid: de leerkracht staat afwezig op de lesdagen na `date` tot en
 * met `until`, en de interim neemt op elk van die dagen alle lessen en toezichten over die nog geen
 * beslissing hebben (als de interim op dat uur kan). De dag `date` zelf regelt het scherm, dat nog
 * niet bewaard is. De interim krijgt één melding (en een mail) voor de hele periode.
 */
export async function startInterim(
  organizationId: string,
  date: string,
  input: { teacherId: string; note: string; interimId: string },
  until: string,
): Promise<ActionResult & { days?: string[]; limited?: boolean; filled?: number; open?: number }> {
  const ok = await authorize(organizationId, "rooster", "publiceren");
  if (!ok) return { ok: false, error: "Je mag in deze school geen vervangingen plannen." };
  if (!parseIsoDate(date) || !parseIsoDate(until) || until < date) return { ok: false, error: "Kies een einddatum vanaf deze dag." };
  const stored = await getDailySchoolData(organizationId);
  if (!stored) return { ok: false, error: "Deze school heeft nog geen gegevens." };
  const school = stored.data;
  const absent = school.teachers.find((t) => t.id === input.teacherId);
  const interim = school.teachers.find((t) => t.id === input.interimId);
  if (!absent || !interim) return { ok: false, error: "Die leerkracht bestaat niet meer." };
  if (absent.id === interim.id) return { ok: false, error: "Kies een andere leerkracht als interim." };
  const note = typeof input.note === "string" ? input.note.trim().slice(0, 200) : "";
  const days = until > date ? schoolDaysAfter(school, date, until, MAX_INTERIM_DAYS) : [];
  const schedules = await listSchedules(organizationId);
  const plan = await getDutyPlan(organizationId);
  const carePlan = pruneCarePlan(school, await getCarePlan(organizationId));
  let filled = 0;
  let open = 0;
  for (const d of days) {
    const published = scheduleOn(schedules, d);
    const day = await getSubstitutionDay(organizationId, d);
    if (!published) {
      // Nog geen rooster voor die dag: de afwezigheid en de interim staan er wel al.
      await storeSubstitutionDay(organizationId, d, withInterim(school, [], d, day, { teacherId: absent.id, note }, interim.id).day, ok.session.user.id);
      continue;
    }
    const busy = careOn(school, carePlan, d, day.absences).busy;
    const r = withInterim(school, published.placements, d, day, { teacherId: absent.id, note }, interim.id, plan, busy);
    filled += r.filled;
    open += r.open;
    await storeSubstitutionDay(organizationId, d, r.day, ok.session.user.id);
  }
  const last = days.at(-1) ?? date;
  // Eén bericht voor de hele periode, niet één per dag.
  const linked = (await listLinkedTeachers(organizationId)).filter((t) => t.teacherId === interim.id && t.userId !== ok.session.user.id);
  const text = interimText(absent.name, longDate(date), longDate(last));
  for (const r of linked) {
    await notify(organizationId, [r.userId], { kind: "vervanging", text, href: `/scholen/${organizationId}/mijn-dag?datum=${date}` });
  }
  if (mailEnabled() && linked.length > 0) {
    const schoolName = ok.membership.schoolName;
    const url = `${origin()}/scholen/${organizationId}/mijn-dag?datum=${date}`;
    after(async () => {
      for (const r of linked) {
        try {
          await sendMail(r.email, interimMail({ name: r.userName, schoolName, teacherName: absent.name, fromText: longDate(date), untilText: longDate(last), url }));
        } catch (e) {
          console.error("De interim verwittigen lukte niet:", e);
        }
      }
    });
  }
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true, days, limited: days.length === MAX_INTERIM_DAYS && last < until, filled, open };
}

/**
 * Een leerkracht is terug: haalt de afwezigheid weg op alle bewaarde dagen na `date` (de dag zelf
 * regelt het scherm). Wat voor die lessen en toezichten beslist was, valt mee weg, ook een interim.
 */
export async function endAbsence(organizationId: string, date: string, teacherId: string): Promise<ActionResult & { days?: string[] }> {
  const ok = await authorize(organizationId, "rooster", "publiceren");
  if (!ok) return { ok: false, error: "Je mag in deze school geen vervangingen plannen." };
  if (!parseIsoDate(date)) return { ok: false, error: "Die datum bestaat niet." };
  const stored = await getDailySchoolData(organizationId);
  if (!stored) return { ok: false, error: "Deze school heeft nog geen gegevens." };
  const school = stored.data;
  const schedules = await listSchedules(organizationId);
  const plan = await getDutyPlan(organizationId);
  const start = isoDate(addDays(parseIsoDate(date)!, 1));
  const later = (await listSubstitutionDays(organizationId, start, `${Number(date.slice(0, 4)) + 2}-08-31`)).filter((d) =>
    (d.absences as SubstitutionDay["absences"]).some((a) => a.teacherId === teacherId),
  );
  for (const d of later) {
    const day: SubstitutionDay = { absences: d.absences, substitutions: d.substitutions, duties: d.duties ?? [], moves: d.moves ?? [] };
    const absences = day.absences.filter((a) => a.teacherId !== teacherId);
    const placements = withMoves(school, scheduleOn(schedules, d.date)?.placements ?? [], d.date, day.moves);
    const substitutions = relevantSubstitutions(affectedLessons(school, placements, d.date, absences), day.substitutions);
    const duties = plan ? relevantDutySubstitutions(affectedDuties(school, plan, d.date, absences), day.duties) : day.duties;
    const without = { ...day, absences, substitutions, duties };
    const moves = cleanMoves(school, scheduleOn(schedules, d.date)?.placements ?? [], d.date, without, day.moves ?? []);
    await storeSubstitutionDay(organizationId, d.date, { ...without, moves }, ok.session.user.id);
  }
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true, days: later.map((d) => d.date) };
}

const MAX_OWN_NOTE = 200;

/**
 * Een leerkracht meldt zichzelf afwezig (vandaag of later), met een halve dag en een korte
 * opmerking naar keuze. Een reden zoals een ziekte is niet nodig. Wie vervangingen regelt, krijgt
 * een mail als er een mailserver is.
 */
export async function reportOwnAbsence(
  organizationId: string,
  date: string,
  input: { part: string | null; note: string },
): Promise<ActionResult & { mailed?: number }> {
  const ok = await authorize(organizationId, "rooster", "lezen");
  if (!ok) return { ok: false, error: "Je bent geen lid van deze school." };
  const teacherId = await getTeacherLink(organizationId, ok.session.user.id);
  const stored = await getDailySchoolData(organizationId);
  if (!stored) return { ok: false, error: "Deze school heeft nog geen gegevens." };
  const teacher = stored.data.teachers.find((t) => t.id === teacherId);
  if (!teacher) return { ok: false, error: "Je account is niet aan een leerkracht gekoppeld. Vraag dat aan de roostermaker." };
  if (!parseIsoDate(date)) return { ok: false, error: "Die datum bestaat niet." };
  if (date < dayOf(new Date())) return { ok: false, error: "Een afwezigheid melden kan alleen voor vandaag of later." };
  if (dayIndexOf(stored.data.grid, date) === null || !stored.data.grid.periods.some((_, p) => schoolOpen(stored.data, date, p))) {
    return { ok: false, error: "Op die dag is er geen les." };
  }
  if (!scheduleOn(await listSchedules(organizationId), date)) return { ok: false, error: "Er is nog geen gepubliceerd rooster." };
  const part = input.part === "voormiddag" || input.part === "namiddag" ? input.part : null;
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (note.length > MAX_OWN_NOTE) return { ok: false, error: `De opmerking is langer dan ${MAX_OWN_NOTE} tekens.` };
  const day = await getSubstitutionDay(organizationId, date);
  if (day.absences.some((a) => a.teacherId === teacher.id)) return { ok: false, error: "Je staat die dag al afwezig." };
  await storeSubstitutionDay(organizationId, date, withAbsence(day, { teacherId: teacher.id, part, note, self: true }), ok.session.user.id);
  revalidatePath(`/scholen/${organizationId}`, "layout");

  let mailed = 0;
  const planners = (await membersWho(organizationId, (role) => can(role, "rooster", "publiceren"))).filter((m) => m.userId !== ok.session.user.id);
  // De melding in Roostr zonder de opmerking: die staat alleen bij de vervangingen.
  await notify(
    organizationId,
    planners.map((m) => m.userId),
    {
      kind: "afwezig",
      text: `${teacher.name} meldt zich afwezig op ${longDate(date)} (${absencePartLabels[part ?? "dag"]}).`,
      href: `/scholen/${organizationId}/vervangingen?datum=${date}`,
    },
  );
  if (mailEnabled()) {
    mailed = planners.length;
    const url = `${origin()}/scholen/${organizationId}/vervangingen?datum=${date}`;
    const schoolName = ok.membership.schoolName;
    after(async () => {
      for (const m of planners) {
        try {
          await sendMail(
            m.email,
            absenceReportedMail({ name: m.name, teacherName: teacher.name, schoolName, dateText: longDate(date), partText: absencePartLabels[part ?? "dag"], note, url }),
          );
        } catch (e) {
          console.error("De roostermaker verwittigen lukte niet:", e);
        }
      }
    });
  }
  return { ok: true, mailed };
}

/** Trekt een zelf gemelde afwezigheid in, zolang de roostermaker nog niets geregeld heeft. */
export async function withdrawOwnAbsence(organizationId: string, date: string): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "lezen");
  if (!ok) return { ok: false, error: "Je bent geen lid van deze school." };
  const teacherId = await getTeacherLink(organizationId, ok.session.user.id);
  const stored = await getDailySchoolData(organizationId);
  if (!stored || !teacherId) return { ok: false, error: "Je account is niet aan een leerkracht gekoppeld." };
  if (!parseIsoDate(date)) return { ok: false, error: "Die datum bestaat niet." };
  const published = scheduleOn(await listSchedules(organizationId), date);
  const day = await getSubstitutionDay(organizationId, date);
  const refusal = canWithdrawOwnAbsence(stored.data, published?.placements ?? [], date, day, teacherId, await getDutyPlan(organizationId));
  if (refusal) return { ok: false, error: refusal };
  const without = { ...day, absences: day.absences.filter((a) => a.teacherId !== teacherId) };
  // Een verschoven les die zonder deze afwezigheid niet meer past, schuift terug.
  const moves = cleanMoves(stored.data, published?.placements ?? [], date, without, day.moves ?? []);
  await storeSubstitutionDay(organizationId, date, { ...without, moves }, ok.session.user.id);
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true };
}

/**
 * Een afwezige leerkracht zet opdrachten klaar voor wie haar of zijn lessen overneemt (vandaag of later).
 * Alleen voor de eigen lessen die door de afwezigheid wegvallen; een lege opdracht haalt ze weg.
 */
export async function saveOwnTasks(organizationId: string, date: string, input: unknown): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "lezen");
  if (!ok) return { ok: false, error: "Je bent geen lid van deze school." };
  const teacherId = await getTeacherLink(organizationId, ok.session.user.id);
  const stored = await getDailySchoolData(organizationId);
  if (!stored || !teacherId || !stored.data.teachers.some((t) => t.id === teacherId)) return { ok: false, error: "Je account is niet aan een leerkracht gekoppeld." };
  if (!parseIsoDate(date)) return { ok: false, error: "Die datum bestaat niet." };
  if (date < dayOf(new Date())) return { ok: false, error: "Opdrachten klaarzetten kan alleen voor vandaag of later." };
  const published = scheduleOn(await listSchedules(organizationId), date);
  if (!published) return { ok: false, error: "Er is nog geen gepubliceerd rooster." };
  const day = await getSubstitutionDay(organizationId, date);
  if (!day.absences.some((a) => a.teacherId === teacherId)) return { ok: false, error: "Je staat die dag niet afwezig." };
  const clean = cleanTasks(stored.data, input);
  if (!clean.ok) return clean;
  const mine = new Set(ownAffected(stored.data, published.placements, date, day, teacherId).map((x) => `${x.lessonId}@${x.period}`));
  const tasks = clean.value.filter((t) => mine.has(`${t.lessonId}@${t.period}`));
  const absences = day.absences.map((a) => (a.teacherId === teacherId ? withTasks(a, tasks) : a));
  await storeSubstitutionDay(organizationId, date, { ...day, absences }, ok.session.user.id);
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true };
}
