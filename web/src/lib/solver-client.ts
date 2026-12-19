// Server-side: praat met de Python-rekendienst.
import { createHmac, timingSafeEqual } from "node:crypto";

const SOLVER_URL = process.env.SOLVER_URL ?? "http://localhost:8000";

// Bovengrens voor een berekening waarop de browser blijft wachten (demo en controle).
const MAX_TIME_LIMIT_S = 30;
// Bovengrens voor een berekening op de achtergrond, met voortgang en een stopknop.
export const MAX_JOB_TIME_LIMIT_S = 300;

// Zonder account (de demo) mag de school niet groter zijn dan dit; zo kan niemand
// de rekendienst van buitenaf met reuzenproblemen bezetten.
const ANONYMOUS_LIMITS = { lessons: 120, teachers: 40, classes: 12, rooms: 40 } as const;

/** Is dit probleem klein genoeg om zonder account te berekenen? */
export function withinAnonymousLimits(body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const b = body as Record<string, unknown>;
  return (Object.keys(ANONYMOUS_LIMITS) as (keyof typeof ANONYMOUS_LIMITS)[]).every(
    (key) => Array.isArray(b[key]) && (b[key] as unknown[]).length <= ANONYMOUS_LIMITS[key],
  );
}

function clampTime(body: unknown, fallback: number, max: number) {
  if (body && typeof body === "object") {
    const b = body as { time_limit_s?: unknown };
    const asked = typeof b.time_limit_s === "number" ? b.time_limit_s : fallback;
    b.time_limit_s = Math.min(Math.max(asked, 1), max);
  }
}

const unreachable = () =>
  Response.json(
    { error: `De rekendienst is niet bereikbaar op ${SOLVER_URL}. Start hem met "uvicorn roostr_solver.api:app" in de map solver.` },
    { status: 503 },
  );

/** Eén verzoek naar de rekendienst, met het gedeelde token als dat ingesteld is. */
async function callSolver(path: string, init: { method: "GET" | "POST"; body?: unknown }): Promise<Response> {
  const token = process.env.ROOSTR_SOLVER_TOKEN;
  try {
    const res = await fetch(`${SOLVER_URL}${path}`, {
      method: init.method,
      headers: {
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
    const text = await res.text();
    if (!res.ok && res.status !== 422) {
      // Meldingen van de rekendienst staan in "detail"; de webapp verwacht "error".
      let detail: unknown;
      try {
        detail = (JSON.parse(text) as { detail?: unknown }).detail;
      } catch {
        detail = undefined;
      }
      const error = typeof detail === "string" ? detail : "De rekendienst gaf een fout.";
      return Response.json({ error }, { status: res.status === 401 ? 502 : res.status });
    }
    if (res.status === 422) return Response.json({ error: "De gegevens konden niet gelezen worden door de rekendienst." }, { status: 400 });
    return new Response(text, { status: res.status, headers: { "Content-Type": res.headers.get("Content-Type") ?? "application/json" } });
  } catch {
    return unreachable();
  }
}

// De gratis online rekendienst slaapt na een kwartier zonder verkeer en heeft
// dan tot een minuut nodig om op te starten. Wie het rooster opent, maakt hem
// alvast wakker, zodat "Rooster maken" meteen kan beginnen. Hoogstens één keer
// per minuut, zodat niemand hem met deze route wakker kan houden.
const WAKE_EVERY_MS = 60_000;
let lastWake = 0;

/** Stuurt een klein verzoek naar de rekendienst zonder erop te wachten. Geeft terug of het verstuurd is. */
export function wakeSolver(now = Date.now()): boolean {
  if (now - lastWake < WAKE_EVERY_MS) return false;
  lastWake = now;
  void fetch(`${SOLVER_URL}/health`, { cache: "no-store", signal: AbortSignal.timeout(90_000) }).catch(() => undefined);
  return true;
}

export async function forwardToSolver(path: "/solve" | "/check", body: unknown): Promise<Response> {
  clampTime(body, 20, MAX_TIME_LIMIT_S);
  return callSolver(path, { method: "POST", body });
}

/** De gegevens laten nakijken; geeft de bevindingen terug, of null als de rekendienst niet antwoordt. */
export async function checkWithSolver(problem: unknown): Promise<{ message: string }[] | null> {
  const res = await callSolver("/check", { method: "POST", body: problem });
  return res.ok ? ((await res.json()) as { message: string }[]) : null;
}

// ── Berekeningen op de achtergrond ──────────────────────────────────────────
// De browser krijgt het nummer van de berekening samen met een handtekening die
// het aan de school bindt. Zo kan alleen wie bij die school hoort de voortgang
// volgen of de berekening stoppen, zonder dat de webapp iets moet onthouden.

function sign(jobId: string, organizationId: string): string {
  const secret = process.env.BETTER_AUTH_SECRET ?? "";
  return createHmac("sha256", secret).update(`rooster-berekening:${jobId}:${organizationId}`).digest("base64url");
}

export const signedJobId = (jobId: string, organizationId: string) => `${jobId}.${sign(jobId, organizationId)}`;

/** Het nummer van de berekening, of null als de handtekening niet bij deze school hoort. */
export function verifyJobId(signed: string, organizationId: string): string | null {
  const [jobId, signature, ...rest] = signed.split(".");
  if (!jobId || !signature || rest.length > 0 || !/^[a-f0-9]{16,64}$/.test(jobId)) return null;
  const expected = Buffer.from(sign(jobId, organizationId));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given) ? jobId : null;
}

/** Vervangt het nummer in het antwoord van de rekendienst door het ondertekende nummer. */
async function withSignedId(res: Response, organizationId: string): Promise<Response> {
  if (!res.ok) return res;
  const status = (await res.json()) as { id: string };
  return Response.json({ ...status, id: signedJobId(status.id, organizationId) });
}

export async function startJob(problem: unknown, organizationId: string): Promise<Response> {
  clampTime(problem, 120, MAX_JOB_TIME_LIMIT_S);
  return withSignedId(await callSolver("/jobs", { method: "POST", body: problem }), organizationId);
}

export async function jobStatus(jobId: string, organizationId: string): Promise<Response> {
  return withSignedId(await callSolver(`/jobs/${jobId}`, { method: "GET" }), organizationId);
}

export async function stopJob(jobId: string, organizationId: string): Promise<Response> {
  return withSignedId(await callSolver(`/jobs/${jobId}/stop`, { method: "POST" }), organizationId);
}
