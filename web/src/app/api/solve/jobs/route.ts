import { startJob } from "@/lib/solver-client";
import { parseSchoolData } from "@/lib/school-schema";
import { authorizeSolve } from "@/lib/server/job-access";

// Start een berekening op de achtergrond voor een school. Het antwoord bevat een
// nummer waarmee de browser de voortgang opvraagt (/api/solve/jobs/[id]).
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { organizationId?: unknown; problem?: unknown } | null;
  const access = await authorizeSolve(body?.organizationId);
  if (!access.ok) return access.response;
  const parsed = parseSchoolData(body?.problem);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
  return startJob(body?.problem, access.organizationId);
}
