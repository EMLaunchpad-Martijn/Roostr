import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/organization/access";

// Wat je in een school-werkruimte kan doen. "organization", "member" en
// "invitation" komen van Better Auth; "gegevens" en "rooster" zijn van Roostr.
export const statements = {
  ...defaultStatements,
  gegevens: ["lezen", "bewerken"],
  rooster: ["lezen", "berekenen", "publiceren", "goedkeuren"],
} as const;

export const ac = createAccessControl(statements);

// Rollen uit de brainstorm. De maker van een school wordt beheerder.
export const roles = {
  beheerder: ac.newRole({
    organization: ["update", "delete"],
    member: ["create", "update", "delete"],
    invitation: ["create", "cancel"],
    gegevens: ["lezen", "bewerken"],
    rooster: ["lezen", "berekenen", "publiceren", "goedkeuren"],
  }),
  roostermaker: ac.newRole({
    // Mag collega's uitnodigen, maar geen rollen wijzigen of leden verwijderen.
    invitation: ["create", "cancel"],
    gegevens: ["lezen", "bewerken"],
    rooster: ["lezen", "berekenen", "publiceren"],
  }),
  directie: ac.newRole({
    gegevens: ["lezen"],
    rooster: ["lezen", "publiceren", "goedkeuren"],
  }),
  leerkracht: ac.newRole({
    gegevens: ["lezen"],
    rooster: ["lezen"],
  }),
};

export type RoleName = keyof typeof roles;

export const roleLabels: Record<RoleName, string> = {
  beheerder: "Beheerder",
  roostermaker: "Roostermaker",
  directie: "Directie",
  leerkracht: "Leerkracht",
};

export const roleDescriptions: Record<RoleName, string> = {
  beheerder: "Alles, ook de school verwijderen en rollen toekennen.",
  roostermaker: "Gegevens bewerken, roosters berekenen en publiceren, goedkeuring vragen, collega's uitnodigen.",
  directie: "Alles bekijken, opmerkingen geven, een rooster goedkeuren of afkeuren en publiceren.",
  leerkracht: "De gegevens en roosters van de school bekijken.",
};

export function can(role: string | undefined, resource: "gegevens" | "rooster", action: string): boolean {
  if (!role) return false;
  return role.split(",").some((r) => {
    const def = roles[r.trim() as RoleName];
    const allowed = (def?.statements as Record<string, readonly string[]> | undefined)?.[resource];
    return allowed?.includes(action) ?? false;
  });
}

/** Heeft deze (mogelijk samengestelde) rol de rol beheerder? */
export function isAdmin(role: string | undefined): boolean {
  return !!role && role.split(",").some((r) => r.trim() === "beheerder");
}

/** Welke rollen mag iemand met deze rol aan een uitnodiging geven? */
export function invitableRoles(role: string | undefined): RoleName[] {
  if (isAdmin(role)) return ["beheerder", "roostermaker", "directie", "leerkracht"];
  if (role?.split(",").some((r) => r.trim() === "roostermaker")) return ["roostermaker", "directie", "leerkracht"];
  return [];
}
