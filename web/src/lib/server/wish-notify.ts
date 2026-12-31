import "server-only";
import { can } from "@/lib/permissions";
import { membersWho } from "./approval";
import { notify } from "./notifications";

/**
 * Een melding voor wie de gegevens bewerkt: een collega gaf wensen door. Alleen bij nieuwe wensen, niet als de
 * collega wensen aanpast die nog niemand bekeek (daar ligt al een melding voor).
 */
export async function notifyNewWishes(
  organizationId: string,
  input: { teacherName: string; byUserId: string | null; viaLink: boolean; replaced: boolean },
) {
  if (input.replaced) return;
  const planners = await membersWho(organizationId, (role) => can(role, "gegevens", "bewerken"));
  const name = input.teacherName || "Een collega";
  await notify(
    organizationId,
    planners.map((m) => m.userId).filter((id) => id !== input.byUserId),
    {
      kind: "wensen",
      text: `${name} gaf wensen door voor het rooster${input.viaLink ? " (via een wenslink)" : ""}. Bekijk ze bij Wensen van leerkrachten.`,
      href: `/scholen/${organizationId}`,
    },
  );
}
