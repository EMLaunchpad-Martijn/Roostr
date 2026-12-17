// Server-side: stuurt een probleem door naar de Python-solverdienst.

const SOLVER_URL = process.env.SOLVER_URL ?? "http://localhost:8000";

export async function forwardToSolver(path: "/solve" | "/check", body: unknown): Promise<Response> {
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
