import { forwardToSolver } from "@/lib/solver-client";

export async function POST(request: Request) {
  return forwardToSolver("/check", await request.json());
}
