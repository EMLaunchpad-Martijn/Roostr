"use server";

import { revalidatePath } from "next/cache";
import { scheduleOn } from "@/lib/approval";
import { parseIsoDate } from "@/lib/holidays";
import { swapOptions } from "@/lib/lesson-moves";
import { firstSwappablePeriod, MAX_OPEN_SWAPS, movesOfSwap, swapAnsweredText, swapAskedText, swapText } from "@/lib/lesson-swaps";
import { brusselsMinutes } from "@/lib/where-now";
import { pruneCarePlan } from "@/lib/care";
import { meetingBusy } from "@/lib/meetings";
import { visitBusy } from "@/lib/stages";
import { getStagePlan } from "@/lib/server/stages";
import { can } from "@/lib/permissions";
import { careOn, dayIndexOf } from "@/lib/substitutions";
import { dayOf } from "@/lib/wish-period";
import { getDailySchoolData } from "@/lib/server/activities";
import { membersWho } from "@/lib/server/approval";
import { authorize } from "@/lib/server/authorize";
import { getCarePlan } from "@/lib/server/care";
import { getMeetingPlan } from "@/lib/server/meetings";
import { notify } from "@/lib/server/notifications";
import { listSchedules } from "@/lib/server/schools";
import { getSubstitutionDay, storeSubstitutionDay } from "@/lib/server/substitutions";
import { getSwap, insertSwap, listSwapsOf, setSwapStatus } from "@/lib/server/swaps";
import { getTeacherLink, listTeacherLinks } from "@/lib/server/teachers";
import type { ActionResult } from "./actions";

/** Alles wat nodig is om na te gaan of een ruil op deze dag kan. */
async function dayContext(organizationId: string, date: string) {
  const stored = await getDailySchoolData(organizationId);
  if (!stored) return null;
  const published = scheduleOn(await listSchedules(organizationId), date);
  if (!published) return null;
  const [day, meetings, care, stages] = await Promise.all([getSubstitutionDay(organizationId, date), getMeetingPlan(organizationId), getCarePlan(organizationId), getStagePlan(organizationId)]);
  const busy = new Set([...careOn(stored.data, pruneCarePlan(stored.data, care), date, day.absences, stages).busy, ...meetingBusy(stored.data, meetings, date), ...visitBusy(stages, date)]);
  return { data: stored.data, placements: published.placements, day, busy };
}

/** De accounts die aan deze leerkracht gekoppeld zijn. */
async function usersOf(organizationId: string, teacherId: string): Promise<string[]> {
  return (await listTeacherLinks(organizationId)).filter((l) => l.teacherId === teacherId).map((l) => l.userId);
}

async function tellPlanners(organizationId: string, exceptUserId: string, text: string, date: string) {
  const planners = (await membersWho(organizationId, (role) => can(role, "rooster", "publiceren"))).filter((m) => m.userId !== exceptUserId);
  await notify(organizationId, planners.map((m) => m.userId), { kind: "ruil", text, href: `/scholen/${organizationId}/vervangingen?datum=${date}` });
}

const mijnDag = (organizationId: string, date: string) => `/scholen/${organizationId}/mijn-dag?datum=${date}`;

/**
 * Een leerkracht vraagt een collega om op een dag (vandaag of later) twee lessen van dezelfde klas van uur
 * te wisselen. De collega krijgt een melding; er verandert nog niets tot die aanvaardt.
 */
export async function requestSwap(
  organizationId: string,
  date: string,
  input: { lessonId: string; period: number; otherLessonId: string; otherPeriod: number },
): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "lezen");
  if (!ok) return { ok: false, error: "Je bent geen lid van deze school." };
  const teacherId = await getTeacherLink(organizationId, ok.session.user.id);
  if (!teacherId) return { ok: false, error: "Je account is niet aan een leerkracht gekoppeld. Vraag dat aan de roostermaker." };
  if (!parseIsoDate(date)) return { ok: false, error: "Die datum bestaat niet." };
  if (date < dayOf(new Date())) return { ok: false, error: "Ruilen kan alleen voor vandaag of later." };
  const ctx = await dayContext(organizationId, date);
  if (!ctx || dayIndexOf(ctx.data.grid, date) === null) return { ok: false, error: "Op die dag is er geen gepubliceerd rooster." };
  const from = firstSwappablePeriod(ctx.data.grid.periods, date, dayOf(new Date()), brusselsMinutes());
  const option = swapOptions(ctx.data, ctx.placements, date, ctx.day, teacherId, ctx.busy).find(
    (o) => o.mine.lessonId === input.lessonId && o.mine.period === input.period && o.theirs.lessonId === input.otherLessonId && o.theirs.period === input.otherPeriod,
  );
  if (option && Math.min(option.mine.period, option.theirs.period) < from) return { ok: false, error: "Een van die lesuren is al begonnen." };
  if (!option) return { ok: false, error: "Deze ruil kan niet (meer): een van jullie heeft dan al les, of een les is al verschoven." };
  const toTeacherId = option.theirs.teacherIds[0];
  const open = (await listSwapsOf(organizationId, teacherId, date)).filter((s) => s.date === date && s.status === "gevraagd");
  if (open.some((s) => s.fromLessonId === input.lessonId && s.fromPeriod === input.period && s.toLessonId === input.otherLessonId)) {
    return { ok: false, error: "Die vraag staat al open." };
  }
  if (open.filter((s) => s.fromTeacherId === teacherId).length >= MAX_OPEN_SWAPS) return { ok: false, error: `Je hebt al ${MAX_OPEN_SWAPS} open vragen voor die dag.` };
  const swap = { date, fromTeacherId: teacherId, fromLessonId: input.lessonId, fromPeriod: input.period, toTeacherId, toLessonId: input.otherLessonId, toPeriod: input.otherPeriod };
  await insertSwap(organizationId, ok.session.user.id, swap);
  const fromName = ctx.data.teachers.find((t) => t.id === teacherId)?.name ?? "Een collega";
  const receivers = option.theirs.teacherIds.length > 0 ? (await Promise.all(option.theirs.teacherIds.map((t) => usersOf(organizationId, t)))).flat() : [];
  await notify(organizationId, receivers, { kind: "ruil", text: swapAskedText(fromName, date, swapText(ctx.data, swap)), href: mijnDag(organizationId, date) });
  revalidatePath(`/scholen/${organizationId}/mijn-dag`);
  return { ok: true };
}

/** Wie de vraag kreeg, aanvaardt of weigert. Aanvaarden zet de twee lessen meteen van uur, als dat nog kan. */
export async function answerSwap(organizationId: string, id: string, accept: boolean): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "lezen");
  if (!ok) return { ok: false, error: "Je bent geen lid van deze school." };
  const teacherId = await getTeacherLink(organizationId, ok.session.user.id);
  const swap = await getSwap(organizationId, id);
  if (!swap || !teacherId || swap.toTeacherId !== teacherId) return { ok: false, error: "Deze vraag is niet voor jou." };
  if (swap.status !== "gevraagd") return { ok: false, error: "Op deze vraag is al geantwoord." };
  const ctx = await dayContext(organizationId, swap.date);
  if (!ctx) return { ok: false, error: "Op die dag is er geen gepubliceerd rooster." };
  const text = swapText(ctx.data, swap);
  const toName = ctx.data.teachers.find((t) => t.id === teacherId)?.name ?? "Je collega";
  const askers = await usersOf(organizationId, swap.fromTeacherId);
  if (!accept) {
    if (!(await setSwapStatus(organizationId, id, "gevraagd", "geweigerd", ok.session.user.id))) return { ok: false, error: "Op deze vraag is al geantwoord." };
    await notify(organizationId, askers, { kind: "ruil", text: swapAnsweredText(toName, swap.date, text, false), href: mijnDag(organizationId, swap.date) });
    revalidatePath(`/scholen/${organizationId}/mijn-dag`);
    return { ok: true };
  }
  if (swap.date < dayOf(new Date())) {
    await setSwapStatus(organizationId, id, "gevraagd", "vervallen", ok.session.user.id);
    return { ok: false, error: "Die dag is al voorbij." };
  }
  const option = swapOptions(ctx.data, ctx.placements, swap.date, ctx.day, swap.fromTeacherId, ctx.busy).find(
    (o) => o.mine.lessonId === swap.fromLessonId && o.mine.period === swap.fromPeriod && o.theirs.lessonId === swap.toLessonId && o.theirs.period === swap.toPeriod,
  );
  const from = firstSwappablePeriod(ctx.data.grid.periods, swap.date, dayOf(new Date()), brusselsMinutes());
  if (!option || Math.min(swap.fromPeriod, swap.toPeriod) < from) {
    await setSwapStatus(organizationId, id, "gevraagd", "vervallen", ok.session.user.id);
    revalidatePath(`/scholen/${organizationId}/mijn-dag`);
    return { ok: false, error: "Deze ruil kan niet meer: intussen heeft een van jullie op dat uur iets anders, of een les is verschoven." };
  }
  if (!(await setSwapStatus(organizationId, id, "gevraagd", "aanvaard", ok.session.user.id))) return { ok: false, error: "Op deze vraag is al geantwoord." };
  await storeSubstitutionDay(organizationId, swap.date, { ...ctx.day, moves: [...(ctx.day.moves ?? []), ...option.moves] }, ok.session.user.id);
  await notify(organizationId, askers, { kind: "ruil", text: swapAnsweredText(toName, swap.date, text, true), href: mijnDag(organizationId, swap.date) });
  const fromName = ctx.data.teachers.find((t) => t.id === swap.fromTeacherId)?.name ?? "Een collega";
  await tellPlanners(organizationId, ok.session.user.id, `${fromName} en ${toName} ruilen op ${swap.date.split("-").reverse().join("/")}: ${text}.`, swap.date);
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true };
}

/** Wie vroeg, trekt een open vraag in. */
export async function withdrawSwap(organizationId: string, id: string): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "lezen");
  if (!ok) return { ok: false, error: "Je bent geen lid van deze school." };
  const teacherId = await getTeacherLink(organizationId, ok.session.user.id);
  const swap = await getSwap(organizationId, id);
  if (!swap || !teacherId || swap.fromTeacherId !== teacherId) return { ok: false, error: "Deze vraag is niet van jou." };
  if (!(await setSwapStatus(organizationId, id, "gevraagd", "ingetrokken", ok.session.user.id))) return { ok: false, error: "Op deze vraag is al geantwoord." };
  revalidatePath(`/scholen/${organizationId}/mijn-dag`);
  return { ok: true };
}

/** Een van beide leerkrachten zet een aanvaarde ruil terug (vandaag of later): de lessen staan weer op hun eigen uur. */
export async function undoSwap(organizationId: string, id: string): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "lezen");
  if (!ok) return { ok: false, error: "Je bent geen lid van deze school." };
  const teacherId = await getTeacherLink(organizationId, ok.session.user.id);
  const swap = await getSwap(organizationId, id);
  if (!swap || !teacherId || (swap.fromTeacherId !== teacherId && swap.toTeacherId !== teacherId)) return { ok: false, error: "Deze ruil is niet van jou." };
  if (swap.status !== "aanvaard") return { ok: false, error: "Deze ruil is niet aanvaard." };
  if (swap.date < dayOf(new Date())) return { ok: false, error: "Die dag is al voorbij." };
  if (!(await setSwapStatus(organizationId, id, "aanvaard", "ongedaan", ok.session.user.id))) return { ok: false, error: "Deze ruil is al teruggezet." };
  const day = await getSubstitutionDay(organizationId, swap.date);
  const gone = new Set(movesOfSwap(swap, day.moves ?? []));
  await storeSubstitutionDay(organizationId, swap.date, { ...day, moves: (day.moves ?? []).filter((m) => !gone.has(m)) }, ok.session.user.id);
  const stored = await getDailySchoolData(organizationId);
  if (stored) {
    const me = stored.data.teachers.find((t) => t.id === teacherId)?.name ?? "Je collega";
    const other = swap.fromTeacherId === teacherId ? swap.toTeacherId : swap.fromTeacherId;
    const text = `${me} zet de ruil terug op ${swap.date.split("-").reverse().join("/")}: ${swapText(stored.data, swap)}. De lessen staan weer op hun eigen uur.`;
    await notify(organizationId, await usersOf(organizationId, other), { kind: "ruil", text, href: mijnDag(organizationId, swap.date) });
    await tellPlanners(organizationId, ok.session.user.id, text, swap.date);
  }
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true };
}
