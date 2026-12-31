// De namen van de klassen, leerkrachten en lokalen van een school, voor het zoekveld "Snel naar".
// Alleen voor wie het rooster mag lezen: dezelfde namen staan in het rooster zelf.
import { can } from "@/lib/permissions";
import { getSchoolData } from "@/lib/server/schools";
import { getMembership, getSession } from "@/lib/server/session";

const noStore = { "cache-control": "no-store" };

export async function GET(request: Request) {
  const school = new URL(request.url).searchParams.get("school") ?? "";
  const none = Response.json({ classes: [], teachers: [], rooms: [] }, { headers: noStore });
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(school)) return none;
  const session = await getSession();
  if (!session) return none;
  const membership = await getMembership(school, session.user.id);
  if (!membership || !can(membership.role, "rooster", "lezen")) return none;
  const stored = await getSchoolData(school);
  if (!stored) return none;
  const pick = (list: { id: string; name: string }[]) => list.map((x) => ({ id: x.id, name: x.name }));
  return Response.json({ classes: pick(stored.data.classes), teachers: pick(stored.data.teachers), rooms: pick(stored.data.rooms) }, { headers: noStore });
}
