import { stopJob } from "@/lib/solver-client";
import { authorizeJob } from "@/lib/server/job-access";

// Stopt het zoeken; het beste rooster tot dan toe wordt het resultaat.
export async function POST(request: Request, { params }: RouteContext<"/api/solve/jobs/[id]/stop">) {
  const access = await authorizeJob(request, (await params).id);
  if (!access.ok) return access.response;
  return stopJob(access.jobId, access.organizationId);
}
