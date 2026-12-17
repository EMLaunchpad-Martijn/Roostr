import { forwardToSolver } from "@/lib/solver-client";

export async function POST(request: Request) {
  return forwardToSolver("/solve", await request.json());
}
