// Pushberichten op dit toestel aan- of uitzetten. GET geeft de publieke sleutel (en of dit toestel al
// aanstaat), POST bewaart het abonnement van de browser, DELETE haalt het weg.
import { cleanPushSubscription } from "@/lib/push";
import { allowLocalPush, hasPushSubscription, removePushSubscription, savePushSubscription, vapidKeys } from "@/lib/server/push";
import { getSession } from "@/lib/server/session";

const noStore = { "cache-control": "no-store" };
const refuse = (error: string, status: number) => Response.json({ ok: false, error }, { status, headers: noStore });

/**
 * Alleen vanaf Roostr zelf, met JSON: een andere site kan zo geen toestel van een aangemelde
 * gebruiker aan- of afmelden.
 */
function sameSite(request: Request): boolean {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return false;
  const origin = request.headers.get("origin");
  return !origin || origin === new URL(request.url).origin || origin === process.env.BETTER_AUTH_URL;
}

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return refuse("Meld je eerst aan.", 401);
  const endpoint = new URL(request.url).searchParams.get("endpoint");
  const { publicKey } = await vapidKeys();
  return Response.json({ ok: true, publicKey, on: endpoint ? await hasPushSubscription(session.user.id, endpoint) : false }, { headers: noStore });
}

export async function POST(request: Request) {
  if (!sameSite(request)) return refuse("Dit verzoek komt niet van Roostr.", 403);
  const session = await getSession();
  if (!session) return refuse("Meld je eerst aan.", 401);
  const clean = cleanPushSubscription(await request.json().catch(() => null), allowLocalPush());
  if (!clean.ok) return refuse(clean.error, 400);
  await savePushSubscription(session.user.id, clean.value);
  return Response.json({ ok: true }, { headers: noStore });
}

export async function DELETE(request: Request) {
  if (!sameSite(request)) return refuse("Dit verzoek komt niet van Roostr.", 403);
  const session = await getSession();
  if (!session) return refuse("Meld je eerst aan.", 401);
  const body = (await request.json().catch(() => null)) as { endpoint?: unknown } | null;
  if (typeof body?.endpoint !== "string") return refuse("Welk toestel?", 400);
  await removePushSubscription(session.user.id, body.endpoint);
  return Response.json({ ok: true }, { headers: noStore });
}
