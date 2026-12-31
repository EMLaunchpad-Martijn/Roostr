import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { accountRequest, invitation } from "@/db/schema";
import { invitationExpired } from "@/lib/account-request";

export type AccountRequestStatus = "nieuw" | "uitgenodigd" | "geweigerd";
export type AccountRequest = {
  teacherId: string;
  email: string;
  status: AccountRequestStatus;
  invitationId: string | null;
  /** Uitgenodigd, maar de uitnodiging is verlopen of ingetrokken: de roostermaker nodigt opnieuw uit. */
  invitationExpired: boolean;
  createdAt: Date;
};

const columns = {
  teacherId: accountRequest.teacherId,
  email: accountRequest.email,
  status: accountRequest.status,
  invitationId: accountRequest.invitationId,
  createdAt: accountRequest.createdAt,
  invitationStatus: invitation.status,
  invitationExpiresAt: invitation.expiresAt,
};

type Row = Omit<AccountRequest, "invitationExpired"> & { invitationStatus: string | null; invitationExpiresAt: Date | null };

function withExpiry({ invitationStatus, invitationExpiresAt, ...row }: Row): AccountRequest {
  return { ...row, invitationExpired: invitationExpired(row.status, { status: invitationStatus, expiresAt: invitationExpiresAt }) };
}

const fromRequests = () => db.select(columns).from(accountRequest).leftJoin(invitation, eq(invitation.id, accountRequest.invitationId));

export async function listAccountRequests(organizationId: string): Promise<AccountRequest[]> {
  const rows = await fromRequests().where(eq(accountRequest.organizationId, organizationId));
  return (rows as Row[]).map((r) => withExpiry(r));
}

export async function getAccountRequest(organizationId: string, teacherId: string): Promise<AccountRequest | null> {
  const rows = await fromRequests()
    .where(and(eq(accountRequest.organizationId, organizationId), eq(accountRequest.teacherId, teacherId)))
    .limit(1);
  const row = rows[0] as Row | undefined;
  return row ? withExpiry(row) : null;
}

/** Een (nieuwe) aanvraag: een vorige aanvraag van dezelfde leerkracht vervalt. Geeft true als ze nieuw is. */
export async function saveAccountRequest(organizationId: string, teacherId: string, email: string): Promise<boolean> {
  const before = await getAccountRequest(organizationId, teacherId);
  await db
    .insert(accountRequest)
    .values({ id: randomUUID(), organizationId, teacherId, email })
    .onConflictDoUpdate({
      target: [accountRequest.organizationId, accountRequest.teacherId],
      set: { email, status: "nieuw", invitationId: null, createdAt: new Date() },
    });
  return before?.status !== "nieuw";
}

export async function markAccountRequest(organizationId: string, teacherId: string, status: AccountRequestStatus, invitationId: string | null) {
  await db
    .update(accountRequest)
    .set({ status, invitationId })
    .where(and(eq(accountRequest.organizationId, organizationId), eq(accountRequest.teacherId, teacherId)));
}

export async function deleteAccountRequest(organizationId: string, teacherId: string) {
  await db.delete(accountRequest).where(and(eq(accountRequest.organizationId, organizationId), eq(accountRequest.teacherId, teacherId)));
}

/** De leerkracht achter een uitnodiging die uit een aanvraag kwam; de aanvraag verdwijnt meteen. */
export async function takeRequestForInvitation(invitationId: string): Promise<{ organizationId: string; teacherId: string } | null> {
  const rows = await db
    .delete(accountRequest)
    .where(eq(accountRequest.invitationId, invitationId))
    .returning({ organizationId: accountRequest.organizationId, teacherId: accountRequest.teacherId });
  return rows[0] ?? null;
}

/**
 * Een uitnodiging die al bij een leerkracht hoort (bv. uit "Het hele team uitnodigen"): bij het aanvaarden
 * wordt het account aan die leerkracht gekoppeld, net als na een aanvraag via de wenslink.
 */
export async function linkInvitationToTeacher(organizationId: string, teacherId: string, email: string, invitationId: string) {
  await db
    .insert(accountRequest)
    .values({ id: randomUUID(), organizationId, teacherId, email, status: "uitgenodigd", invitationId })
    .onConflictDoUpdate({
      target: [accountRequest.organizationId, accountRequest.teacherId],
      set: { email, status: "uitgenodigd", invitationId, createdAt: new Date() },
    });
}
