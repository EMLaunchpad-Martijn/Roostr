// Hoeveel ongelezen meldingen een lid in een school heeft, voor het belletje in de bovenbalk.
import { getMembership, getSession } from "@/lib/server/session";
import { unreadCount } from "@/lib/server/notifications";

export async function GET(request: Request) {
  const school = new URL(request.url).searchParams.get("school") ?? "";
  const none = Response.json({ unread: 0 }, { headers: { "cache-control": "no-store" } });
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(school)) return none;
  const session = await getSession();
  if (!session) return none;
  if (!(await getMembership(school, session.user.id))) return none;
  return Response.json({ unread: await unreadCount(school, session.user.id) }, { headers: { "cache-control": "no-store" } });
}
