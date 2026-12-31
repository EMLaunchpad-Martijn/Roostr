// Een testbericht naar je eigen toestellen, om na te gaan of pushberichten aankomen.
import { getMembership, getSession } from "@/lib/server/session";
import { sendPush } from "@/lib/server/push";

const noStore = { "cache-control": "no-store" };
// Hoogstens één testbericht per 20 seconden per gebruiker (per server).
const lastTest = new Map<string, number>();

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return Response.json({ ok: false }, { status: 403, headers: noStore });
  const session = await getSession();
  if (!session) return Response.json({ ok: false, error: "Meld je eerst aan." }, { status: 401, headers: noStore });
  const body = (await request.json().catch(() => null)) as { school?: unknown } | null;
  const school = typeof body?.school === "string" ? body.school : "";
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(school) || !(await getMembership(school, session.user.id))) {
    return Response.json({ ok: false, error: "Die school ken je niet." }, { status: 404, headers: noStore });
  }
  const now = Date.now();
  if (now - (lastTest.get(session.user.id) ?? 0) < 20_000) return Response.json({ ok: false, error: "Wacht even voor je nog een testbericht stuurt." }, { status: 429, headers: noStore });
  lastTest.set(session.user.id, now);
  await sendPush(school, [session.user.id], { text: "Pushberichten werken op dit toestel.", href: `/scholen/${school}/meldingen` });
  return Response.json({ ok: true }, { headers: noStore });
}
