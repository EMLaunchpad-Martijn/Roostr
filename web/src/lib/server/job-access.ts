import "server-only";
import { can } from "@/lib/permissions";
import { verifyJobId } from "@/lib/solver-client";
import { getMembership, getSession } from "./session";

const refuse = (error: string, status: number) => ({ ok: false as const, response: Response.json({ error }, { status }) });

/** Mag de aangemelde gebruiker roosters berekenen voor deze school? */
export async function authorizeSolve(organizationId: unknown) {
  const session = await getSession();
  if (!session) return refuse("Meld je eerst aan.", 401);
  if (typeof organizationId !== "string" || !organizationId) return refuse("De school ontbreekt.", 400);
  const membership = await getMembership(organizationId, session.user.id);
  if (!membership || !can(membership.role, "rooster", "berekenen")) {
    return refuse("Je mag voor deze school geen roosters berekenen.", 403);
  }
  return { ok: true as const, organizationId };
}

/** Controleert de gebruiker én dat deze berekening bij de school hoort. */
export async function authorizeJob(request: Request, signedId: string) {
  const access = await authorizeSolve(new URL(request.url).searchParams.get("school"));
  if (!access.ok) return access;
  const jobId = verifyJobId(signedId, access.organizationId);
  if (!jobId) return refuse("Deze berekening bestaat niet (meer).", 404);
  return { ok: true as const, organizationId: access.organizationId, jobId };
}
