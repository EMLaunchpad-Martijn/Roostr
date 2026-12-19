import { jobStatus } from "@/lib/solver-client";
import { authorizeJob } from "@/lib/server/job-access";

// Hoe ver staat de berekening? Zodra ze klaar is, zit het rooster in het antwoord.
export async function GET(request: Request, { params }: RouteContext<"/api/solve/jobs/[id]">) {
  const access = await authorizeJob(request, (await params).id);
  if (!access.ok) return access.response;
  return jobStatus(access.jobId, access.organizationId);
}
