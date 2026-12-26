import "server-only";
import { can } from "@/lib/permissions";
import { getMembership, requireSession } from "./session";

/** Controleert of de gebruiker lid is en de gevraagde actie mag doen. */
export async function authorize(organizationId: string, resource: "gegevens" | "rooster", action: string) {
  const session = await requireSession(`/scholen/${organizationId}`);
  const membership = await getMembership(organizationId, session.user.id);
  if (!membership || !can(membership.role, resource, action)) return null;
  return { session, membership };
}
