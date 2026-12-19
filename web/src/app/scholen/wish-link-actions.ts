"use server";

import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { wishRequest } from "@/db/schema";
import { isScreenToken, newScreenToken } from "@/lib/screen";
import { authorize } from "@/lib/server/authorize";
import { getSchoolData } from "@/lib/server/schools";
import { listTeacherLinks } from "@/lib/server/teachers";
import { deleteWishLink, findWishLink, listWishLinks, setWishLink } from "@/lib/server/wish-links";
import { dayOf, wishPeriodRefusal } from "@/lib/wish-period";
import { cleanWishInput } from "@/lib/wishes";
import type { ActionResult } from "./actions";
import { notifyNewWishes } from "@/lib/server/wish-notify";

/** De roostermaker maakt een (nieuwe) wenslink voor een leerkracht; een oude link werkt dan niet meer. */
export async function makeWishLink(organizationId: string, teacherId: string): Promise<ActionResult & { token?: string }> {
  const ok = await authorize(organizationId, "gegevens", "bewerken");
  if (!ok) return { ok: false, error: "Je mag de gegevens van deze school niet bewerken." };
  const stored = await getSchoolData(organizationId);
  if (!stored?.data.teachers.some((t) => t.id === teacherId)) return { ok: false, error: "Deze leerkracht staat niet in de gegevens." };
  const token = newScreenToken();
  await setWishLink(organizationId, teacherId, token, ok.session.user.id);
  revalidatePath(`/scholen/${organizationId}/team`);
  return { ok: true, token };
}

/** Een wenslink voor elke leerkracht zonder account die er nog geen heeft. */
export async function makeMissingWishLinks(organizationId: string): Promise<ActionResult & { links?: { teacherId: string; token: string }[] }> {
  const ok = await authorize(organizationId, "gegevens", "bewerken");
  if (!ok) return { ok: false, error: "Je mag de gegevens van deze school niet bewerken." };
  const stored = await getSchoolData(organizationId);
  const have = new Set([...(await listWishLinks(organizationId)), ...(await listTeacherLinks(organizationId))].map((l) => l.teacherId));
  const links = (stored?.data.teachers ?? []).filter((t) => !have.has(t.id)).map((t) => ({ teacherId: t.id, token: newScreenToken() }));
  for (const l of links) await setWishLink(organizationId, l.teacherId, l.token, ok.session.user.id);
  revalidatePath(`/scholen/${organizationId}/team`);
  return { ok: true, links };
}

export async function removeWishLink(organizationId: string, teacherId: string): Promise<ActionResult> {
  const ok = await authorize(organizationId, "gegevens", "bewerken");
  if (!ok) return { ok: false, error: "Je mag de gegevens van deze school niet bewerken." };
  await deleteWishLink(organizationId, teacherId);
  revalidatePath(`/scholen/${organizationId}/team`);
  return { ok: true };
}

/**
 * Een leerkracht zonder account geeft via de geheime link wensen door. Dezelfde regels als met een account:
 * alleen binnen de periode, en wat nog niet bekeken was, wordt vervangen.
 */
export async function submitWishesByLink(token: string, input: unknown): Promise<ActionResult> {
  const gone = "Deze link werkt niet meer. Vraag een nieuwe aan de roostermaker.";
  if (typeof token !== "string" || !isScreenToken(token)) return { ok: false, error: gone };
  const link = await findWishLink(token);
  if (!link || !link.data.teachers.some((t) => t.id === link.teacherId)) return { ok: false, error: gone };
  const period = link.wishFrom && link.wishUntil ? { from: link.wishFrom, until: link.wishUntil } : null;
  const refusal = wishPeriodRefusal(period, dayOf(new Date()));
  if (refusal) return { ok: false, error: refusal };
  const clean = cleanWishInput(link.data.grid, input);
  if (!clean.ok) return { ok: false, error: clean.error };
  const replaced = await db.transaction(async (tx) => {
    const old = await tx
      .delete(wishRequest)
      .where(and(eq(wishRequest.organizationId, link.organizationId), eq(wishRequest.teacherId, link.teacherId), eq(wishRequest.status, "nieuw")))
      .returning({ id: wishRequest.id });
    await tx.insert(wishRequest).values({
      id: randomUUID(),
      organizationId: link.organizationId,
      teacherId: link.teacherId,
      userId: null,
      unavailable: clean.value.unavailable,
      wishes: clean.value.wishes,
      note: clean.value.note,
    });
    return old.length > 0;
  });
  const teacherName = link.data.teachers.find((t) => t.id === link.teacherId)?.name ?? "";
  await notifyNewWishes(link.organizationId, { teacherName, byUserId: null, viaLink: true, replaced });
  revalidatePath(`/scholen/${link.organizationId}`);
  return { ok: true };
}
