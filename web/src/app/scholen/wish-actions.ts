"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { db } from "@/db";
import { schoolData } from "@/db/schema";
import { wishPeriodMail } from "@/lib/mail-templates";
import { authorize } from "@/lib/server/authorize";
import { mailEnabled, sendMail } from "@/lib/server/mail";
import { getSchoolData } from "@/lib/server/schools";
import { listLinkedTeachers, listWishRequestDates } from "@/lib/server/teachers";
import { cleanWishPeriod, dayOf, inWishPeriod, wishPeriodState, type WishPeriod } from "@/lib/wish-period";
import type { ActionResult } from "./actions";

const origin = () => process.env.BETTER_AUTH_URL ?? "http://localhost:3000";

type Receiver = { userName: string; email: string };

/** Stuurt de mails na het antwoord, zodat een school met veel leerkrachten niet moet wachten. */
function mailTeachers(organizationId: string, schoolName: string, period: WishPeriod, receivers: Receiver[], reminder: boolean) {
  const url = `${origin()}/scholen/${organizationId}`;
  const today = dayOf(new Date());
  after(async () => {
    for (const receiver of receivers) {
      try {
        await sendMail(receiver.email, wishPeriodMail({ name: receiver.userName, schoolName, period, today, reminder, url }));
      } catch (e) {
        console.error("Een leerkracht verwittigen over de wensen lukte niet:", e);
      }
    }
  });
}

/**
 * De roostermaker kiest in welke periode leerkrachten wensen kunnen doorgeven, of
 * haalt de periode weg (`null`). Met `notify` krijgen de leerkrachten met een account een mail.
 */
export async function setWishPeriod(organizationId: string, input: unknown, notify = false): Promise<ActionResult & { mailed?: number }> {
  const ok = await authorize(organizationId, "gegevens", "bewerken");
  if (!ok) return { ok: false, error: "Je mag dit in deze school niet instellen." };
  const clean = cleanWishPeriod(input);
  if (!clean.ok) return { ok: false, error: clean.error };
  const period = clean.value;
  const updated = await db
    .update(schoolData)
    .set({ wishFrom: period?.from ?? null, wishUntil: period?.until ?? null })
    .where(eq(schoolData.organizationId, organizationId))
    .returning({ organizationId: schoolData.organizationId });
  if (updated.length === 0) return { ok: false, error: "Deze school heeft nog geen gegevens." };

  let mailed = 0;
  if (notify && period && mailEnabled() && wishPeriodState(period, dayOf(new Date())) !== "voorbij") {
    const receivers = await linkedTeachers(organizationId);
    mailed = receivers.length;
    mailTeachers(organizationId, ok.membership.schoolName, period, receivers, false);
  }
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true, mailed };
}

/** Herinnert de leerkrachten die in de lopende periode nog niets doorgaven. */
export async function remindWishes(organizationId: string): Promise<ActionResult & { mailed?: number }> {
  const ok = await authorize(organizationId, "gegevens", "bewerken");
  if (!ok) return { ok: false, error: "Je mag in deze school geen herinnering sturen." };
  if (!mailEnabled()) return { ok: false, error: "Roostr kan op deze server geen e-mail versturen." };
  const stored = await getSchoolData(organizationId);
  const period = stored?.wishFrom && stored.wishUntil ? { from: stored.wishFrom, until: stored.wishUntil } : null;
  if (!period || wishPeriodState(period, dayOf(new Date())) !== "open") {
    return { ok: false, error: "Een herinnering sturen kan alleen terwijl de periode loopt." };
  }
  const done = new Set((await listWishRequestDates(organizationId)).filter((r) => inWishPeriod(period, r.createdAt)).map((r) => r.teacherId));
  const receivers = (await linkedTeachers(organizationId)).filter((t) => !done.has(t.teacherId));
  if (receivers.length === 0) return { ok: false, error: "Iedereen gaf al wensen door." };
  mailTeachers(organizationId, ok.membership.schoolName, period, receivers, true);
  return { ok: true, mailed: receivers.length };
}

/** Gekoppelde accounts van leerkrachten die nog in de gegevens staan. */
async function linkedTeachers(organizationId: string) {
  const stored = await getSchoolData(organizationId);
  const known = new Set(stored?.data.teachers.map((t) => t.id) ?? []);
  return (await listLinkedTeachers(organizationId)).filter((l) => known.has(l.teacherId));
}
