// Samen aan de gegevens werken: de werkruimte vraagt elke 20 seconden welke versie er nu bewaard is
// (en door wie), en wie er nog bezig is. Met ?bewerkt=1 meldt ze dat deze gebruiker zelf
// niet-bewaarde wijzigingen heeft; met ?bewerkt=0 dat dat niet (meer) zo is.
import { can } from "@/lib/permissions";
import { dataStatus, otherEditors, setEditing } from "@/lib/server/presence";
import { getMembership, getSession } from "@/lib/server/session";

const noStore = { headers: { "cache-control": "no-store" } };

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const school = params.get("school") ?? "";
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(school)) return Response.json({ error: "Onbekende school." }, { status: 404, ...noStore });
  const session = await getSession();
  if (!session) return Response.json({ error: "Niet aangemeld." }, { status: 401, ...noStore });
  const membership = await getMembership(school, session.user.id);
  if (!membership || !can(membership.role, "gegevens", "lezen")) return Response.json({ error: "Geen toegang." }, { status: 403, ...noStore });

  const editing = params.get("bewerkt");
  if (editing !== null && can(membership.role, "gegevens", "bewerken")) await setEditing(school, session.user.id, editing === "1");

  const status = await dataStatus(school);
  if (!status) return Response.json({ error: "Onbekende school." }, { status: 404, ...noStore });
  const editors = await otherEditors(school, session.user.id);
  return Response.json(
    { version: status.version, at: status.at, by: status.byId === session.user.id ? null : status.by, byMe: status.byId === session.user.id, editors },
    noStore,
  );
}
