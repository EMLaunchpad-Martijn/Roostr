import { wakeSolver } from "@/lib/solver-client";

// De rekendienst alvast laten opstarten zodra iemand het rooster opent.
export async function POST() {
  return Response.json({ woke: wakeSolver() });
}
