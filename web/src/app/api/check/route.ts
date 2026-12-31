import { forwardToSolver, withinAnonymousLimits } from "@/lib/solver-client";
import { getSession } from "@/lib/server/session";

// De gegevens laten nakijken, zonder te puzzelen. Zonder account alleen voor een kleine school.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!withinAnonymousLimits(body) && !(await getSession())) {
    return Response.json({ error: "Deze school is te groot voor de demo. Maak een account om ze te roosteren." }, { status: 403 });
  }
  return forwardToSolver("/check", body);
}
