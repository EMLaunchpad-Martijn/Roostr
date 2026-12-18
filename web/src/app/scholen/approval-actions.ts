"use server";

import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { schedule, scheduleComment, schoolData, user } from "@/db/schema";
import { cleanAbout, cleanComment, nextStatus, type ApprovalAction, type CommentKind } from "@/lib/approval";
import { approvalDecisionMail, approvalRequestMail } from "@/lib/mail-templates";
import { can, isAdmin } from "@/lib/permissions";
import { listApprovers } from "@/lib/server/approval";
import { authorize } from "@/lib/server/authorize";
import { mailEnabled, sendMail } from "@/lib/server/mail";
import { notify } from "@/lib/server/notifications";
import { getMembership, requireSession } from "@/lib/server/session";
import type { ActionResult } from "./actions";

const origin = () => process.env.BETTER_AUTH_URL ?? "http://localhost:3000";

/**
 * Zet één stap in de goedkeuring en schrijft ze in het verloop. De status wordt
 * alleen aangepast als ze nog is wat de gebruiker zag, zodat twee mensen die
 * tegelijk klikken elkaar niet overschrijven.
 */
async function step(input: {
  organizationId: string;
  scheduleId: string;
  userId: string;
  action: ApprovalAction;
  kind: CommentKind;
  note: string | null;
}): Promise<{ ok: true; name: string } | { ok: false; error: string }> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({ status: schedule.status, name: schedule.name })
      .from(schedule)
      .where(and(eq(schedule.organizationId, input.organizationId), eq(schedule.id, input.scheduleId)))
      .limit(1);
    const current = rows[0];
    if (!current) return { ok: false as const, error: "Deze versie bestaat niet meer." };
    const next = nextStatus(current.status, input.action);
    if (!next) return { ok: false as const, error: "Dat kan niet meer: een collega heeft deze versie intussen verder behandeld. Herlaad de pagina." };
    const approval =
      input.action === "goedkeuren"
        ? { approvedAt: new Date(), approvedBy: input.userId }
        : input.action === "afkeuren"
          ? { approvedAt: null, approvedBy: null }
          : {};
    const updated = await tx
      .update(schedule)
      .set({ status: next, ...approval })
      .where(and(eq(schedule.id, input.scheduleId), eq(schedule.status, current.status)))
      .returning({ id: schedule.id });
    if (updated.length === 0) return { ok: false as const, error: "Een collega was je net voor. Herlaad de pagina." };
    await tx.insert(scheduleComment).values({
      id: randomUUID(),
      scheduleId: input.scheduleId,
      organizationId: input.organizationId,
      userId: input.userId,
      kind: input.kind,
      body: input.note ?? "",
    });
    return { ok: true as const, name: current.name };
  });
}

/** De roostermaker legt een bewaarde versie voor aan de directie. */
export async function requestApproval(organizationId: string, scheduleId: string, note: string): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "berekenen");
  if (!ok) return { ok: false, error: "Je mag in deze school geen goedkeuring vragen." };
  const text = note.trim() ? cleanComment(note) : null;
  if (note.trim() && !text) return { ok: false, error: "Het bericht is te lang (hoogstens 1000 tekens)." };
  const result = await step({ organizationId, scheduleId, userId: ok.session.user.id, action: "vragen", kind: "gevraagd", note: text });
  if (!result.ok) return result;

  const approvers = (await listApprovers(organizationId)).filter((a) => a.userId !== ok.session.user.id);
  await notify(
    organizationId,
    approvers.map((a) => a.userId),
    { kind: "goedkeuring", text: `${ok.session.user.name} vraagt je goedkeuring voor "${result.name}".`, href: `/scholen/${organizationId}` },
  );
  if (mailEnabled()) {
    try {
      for (const approver of approvers) {
        await sendMail(
          approver.email,
          approvalRequestMail({
            name: approver.name,
            schoolName: ok.membership.schoolName,
            requesterName: ok.session.user.name,
            versionName: result.name,
            note: text,
            url: `${origin()}/scholen/${organizationId}`,
          }),
        );
      }
    } catch (e) {
      // De aanvraag staat er; ze mislukt niet omdat de mailserver hapert.
      console.error("De directie verwittigen per e-mail lukte niet:", e);
    }
  }
  revalidatePath(`/scholen/${organizationId}`);
  return { ok: true };
}

export async function withdrawApproval(organizationId: string, scheduleId: string): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "berekenen");
  if (!ok) return { ok: false, error: "Je mag deze aanvraag niet intrekken." };
  const result = await step({ organizationId, scheduleId, userId: ok.session.user.id, action: "intrekken", kind: "ingetrokken", note: null });
  if (!result.ok) return result;
  revalidatePath(`/scholen/${organizationId}`);
  return { ok: true };
}

/** De directie (of een beheerder) keurt een voorgelegde versie goed of af. Afkeuren vraagt een reden. */
export async function decideApproval(
  organizationId: string,
  scheduleId: string,
  approve: boolean,
  note: string,
): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "goedkeuren");
  if (!ok) return { ok: false, error: "Je mag in deze school geen roosters goedkeuren." };
  const text = note.trim() ? cleanComment(note) : null;
  if (note.trim() && !text) return { ok: false, error: "De opmerking is te lang (hoogstens 1000 tekens)." };
  if (!approve && !text) return { ok: false, error: "Schrijf erbij waarom je dit rooster afkeurt, zodat de roostermaker weet wat er moet veranderen." };

  const result = await step({
    organizationId,
    scheduleId,
    userId: ok.session.user.id,
    action: approve ? "goedkeuren" : "afkeuren",
    kind: approve ? "goedgekeurd" : "afgekeurd",
    note: text,
  });
  if (!result.ok) return result;

  // Wie het laatst goedkeuring vroeg, krijgt het antwoord: in Roostr en (als er een mailserver is) per mail.
  const asked = await db
    .select({ userId: scheduleComment.userId, name: user.name, email: user.email })
    .from(scheduleComment)
    .innerJoin(user, eq(user.id, scheduleComment.userId))
    .where(and(eq(scheduleComment.scheduleId, scheduleId), eq(scheduleComment.kind, "gevraagd")))
    .orderBy(desc(scheduleComment.createdAt))
    .limit(1);
  const requester = asked[0];
  if (requester?.userId && requester.userId !== ok.session.user.id) {
    await notify(organizationId, [requester.userId], {
      kind: "goedkeuring",
      text: `${ok.session.user.name} heeft "${result.name}" ${approve ? "goedgekeurd" : "afgekeurd"}.`,
      href: `/scholen/${organizationId}`,
    });
  }
  if (mailEnabled()) {
    try {
      if (requester && requester.userId !== ok.session.user.id) {
        await sendMail(
          requester.email,
          approvalDecisionMail({
            name: requester.name,
            schoolName: ok.membership.schoolName,
            approverName: ok.session.user.name,
            versionName: result.name,
            approved: approve,
            note: text,
            url: `${origin()}/scholen/${organizationId}`,
          }),
        );
      }
    } catch (e) {
      console.error("De roostermaker verwittigen per e-mail lukte niet:", e);
    }
  }
  revalidatePath(`/scholen/${organizationId}`);
  return { ok: true };
}

/** Een opmerking bij een roosterversie, eventueel bij het weekrooster van één klas, leerkracht of lokaal. */
export async function addScheduleComment(
  organizationId: string,
  scheduleId: string,
  body: string,
  about: unknown,
): Promise<ActionResult> {
  const session = await requireSession(`/scholen/${organizationId}`);
  const membership = await getMembership(organizationId, session.user.id);
  // Wie concepten ziet, mag erover meepraten: roostermaker, directie en beheerder.
  const allowed =
    membership && (can(membership.role, "rooster", "berekenen") || can(membership.role, "rooster", "goedkeuren"));
  if (!allowed) return { ok: false, error: "Je mag bij dit rooster geen opmerkingen schrijven." };
  const text = cleanComment(body);
  if (!text) return { ok: false, error: "Schrijf een opmerking van hoogstens 1000 tekens." };
  const exists = await db
    .select({ id: schedule.id })
    .from(schedule)
    .where(and(eq(schedule.organizationId, organizationId), eq(schedule.id, scheduleId)))
    .limit(1);
  if (exists.length === 0) return { ok: false, error: "Deze versie bestaat niet meer." };
  await db.insert(scheduleComment).values({
    id: randomUUID(),
    scheduleId,
    organizationId,
    userId: session.user.id,
    kind: "opmerking",
    body: text,
    about: cleanAbout(about),
  });
  revalidatePath(`/scholen/${organizationId}`);
  return { ok: true };
}

/** Alleen een beheerder beslist of de directie een rooster moet goedkeuren voor het gepubliceerd wordt. */
export async function setRequireApproval(organizationId: string, value: boolean): Promise<ActionResult> {
  const session = await requireSession(`/scholen/${organizationId}/team`);
  const membership = await getMembership(organizationId, session.user.id);
  if (!isAdmin(membership?.role)) return { ok: false, error: "Alleen een beheerder kan dit instellen." };
  await db.update(schoolData).set({ requireApproval: value === true }).where(eq(schoolData.organizationId, organizationId));
  revalidatePath(`/scholen/${organizationId}`);
  revalidatePath(`/scholen/${organizationId}/team`);
  return { ok: true };
}
