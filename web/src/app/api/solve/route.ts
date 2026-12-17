import { forwardToSolver, withinAnonymousLimits } from "@/lib/solver-client";
import { getSession } from "@/lib/server/session";

// Een berekening waarop de browser wacht (hoogstens 30 seconden). Open voor de demo,
// maar zonder account alleen voor een kleine school. Scholen met een account rekenen
// op de achtergrond via /api/solve/jobs.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!withinAnonymousLimits(body) && !(await getSession())) {
    return Response.json({ error: "Deze school is te groot voor de demo. Maak een account om ze te roosteren." }, { status: 403 });
  }
  return forwardToSolver("/solve", body);
}
