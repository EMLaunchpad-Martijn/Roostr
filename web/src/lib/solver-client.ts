// Server-side: stuurt een probleem door naar de Python-solverdienst.

const SOLVER_URL = process.env.SOLVER_URL ?? "http://localhost:8000";

// Bovengrens voor de rekentijd, zodat één verzoek de rekendienst niet lang kan bezetten.
const MAX_TIME_LIMIT_S = 30;

export async function forwardToSolver(path: "/solve" | "/check", body: unknown): Promise<Response> {
  if (body && typeof body === "object") {
    const b = body as { time_limit_s?: unknown };
    const asked = typeof b.time_limit_s === "number" ? b.time_limit_s : 20;
    b.time_limit_s = Math.min(Math.max(asked, 1), MAX_TIME_LIMIT_S);
  }
  try {
    const res = await fetch(`${SOLVER_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const text = await res.text();
    return new Response(text, {
      status: res.status,
      headers: { "Content-Type": res.headers.get("Content-Type") ?? "application/json" },
    });
  } catch {
    return Response.json(
      {
        error: `De rekendienst is niet bereikbaar op ${SOLVER_URL}. Start hem met "uvicorn roostr_solver.api:app" in de map solver.`,
      },
      { status: 503 },
    );
  }
}
