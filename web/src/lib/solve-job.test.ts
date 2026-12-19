import assert from "node:assert/strict";
import { test } from "node:test";
import { cpuText, SolveError, slowSolve, startSolveJob } from "./solve-job";
import { signedJobId, verifyJobId, withinAnonymousLimits } from "./solver-client";
import type { JobStatus, Problem, Solution } from "./types";

const problem = { grid: { days: [], periods: [] }, teachers: [], classes: [], rooms: [], lessons: [], pins: [] } as unknown as Problem;
const solution: Solution = { status: "goed", placements: [], score: null, issues: [], wall_time_s: 1 };
const status = (over: Partial<JobStatus>): JobStatus => ({
  id: "abc.sig",
  state: "bezig",
  elapsed_s: 0,
  time_limit_s: 120,
  best_penalty: null,
  solutions: 0,
  solution: null,
  ...over,
});

/** Een nagebootste server: geeft de antwoorden één voor één terug en onthoudt de verzoeken. */
function fakeServer(replies: (Response | Error)[]) {
  const calls: string[] = [];
  const fetcher = (async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${url}`);
    const next = replies.shift();
    if (!next) return Response.json(status({ state: "klaar", solution }));
    if (next instanceof Error) throw next;
    return next;
  }) as typeof fetch;
  return { calls, fetcher };
}

test("een berekening volgen tot ze klaar is, met voortgang onderweg", async () => {
  const { calls, fetcher } = fakeServer([
    Response.json(status({ state: "wacht" })),
    Response.json(status({ best_penalty: 14, solutions: 2 })),
    Response.json(status({ state: "klaar", best_penalty: 9, solutions: 3, solution })),
  ]);
  const seen: string[] = [];
  const job = startSolveJob({
    organizationId: "school 1",
    problem,
    onProgress: (s) => seen.push(`${s.state}:${s.best_penalty}`),
    fetcher,
    intervalMs: 1,
  });
  assert.deepEqual(await job.result, solution);
  assert.deepEqual(seen, ["wacht:null", "bezig:14", "klaar:9"]);
  assert.deepEqual(calls, ["POST /api/solve/jobs", "GET /api/solve/jobs/abc.sig?school=school%201", "GET /api/solve/jobs/abc.sig?school=school%201"]);
});

test("stoppen stuurt een stopverzoek en het resultaat komt daarna gewoon binnen", async () => {
  const { calls, fetcher } = fakeServer([
    Response.json(status({})),
    Response.json(status({ best_penalty: 20, solutions: 1 })),
    Response.json(status({})), // antwoord op het stopverzoek
  ]);
  let job: ReturnType<typeof startSolveJob> | null = null;
  let stopped = false;
  job = startSolveJob({
    organizationId: "s1",
    problem,
    onProgress: (s) => {
      if (s.solutions > 0 && !stopped) {
        stopped = true;
        void job?.stop();
      }
    },
    fetcher,
    intervalMs: 5,
  });
  assert.deepEqual(await job.result, solution);
  assert.ok(calls.includes("POST /api/solve/jobs/abc.sig/stop?school=s1"));
});

test("een fout bij het starten geeft de melding van de server door", async () => {
  const { fetcher } = fakeServer([Response.json({ error: "Je mag voor deze school geen roosters berekenen." }, { status: 403 })]);
  const job = startSolveJob({ organizationId: "s1", problem, onProgress: () => {}, fetcher, intervalMs: 1 });
  await assert.rejects(job.result, (e: unknown) => e instanceof SolveError && /geen roosters berekenen/.test(e.message));
});

test("een korte hapering breekt de berekening niet af, een verlopen berekening wel", async () => {
  const hiccup = fakeServer([Response.json(status({})), new Error("netwerk"), new Response("", { status: 502 })]);
  const ok = startSolveJob({ organizationId: "s1", problem, onProgress: () => {}, fetcher: hiccup.fetcher, intervalMs: 1 });
  assert.deepEqual(await ok.result, solution);

  const gone = fakeServer([Response.json(status({})), Response.json({ error: "Deze berekening bestaat niet (meer)." }, { status: 404 })]);
  const lost = startSolveJob({ organizationId: "s1", problem, onProgress: () => {}, fetcher: gone.fetcher, intervalMs: 1 });
  await assert.rejects(lost.result, /bestaat niet/);
});

test("het nummer van een berekening hoort bij één school", () => {
  process.env.BETTER_AUTH_SECRET = "test-geheim";
  const id = "0123456789abcdef0123456789abcdef";
  const signed = signedJobId(id, "school-a");
  assert.equal(verifyJobId(signed, "school-a"), id);
  assert.equal(verifyJobId(signed, "school-b"), null);
  assert.equal(verifyJobId(id, "school-a"), null);
  assert.equal(verifyJobId(`${id}.vals`, "school-a"), null);
  assert.equal(verifyJobId(`../check.${signed.split(".")[1]}`, "school-a"), null);
});

test("zonder account alleen kleine scholen", () => {
  const list = (n: number) => Array.from({ length: n }, () => ({}));
  assert.equal(withinAnonymousLimits({ lessons: list(60), teachers: list(12), classes: list(6), rooms: list(10) }), true);
  assert.equal(withinAnonymousLimits({ lessons: list(500), teachers: list(12), classes: list(6), rooms: list(10) }), false);
  assert.equal(withinAnonymousLimits({ lessons: list(5) }), false);
  assert.equal(withinAnonymousLimits(null), false);
});

test("weinig rekenkracht: alleen bij een goed (niet het beste) rooster raadt Roostr grondiger rekenen aan", () => {
  assert.equal(slowSolve({ status: "goed", cpu_used: 0.1 }), true);
  assert.equal(slowSolve({ status: "goed", cpu_used: 1.9 }), false);
  // Het beste rooster wordt niet beter met meer tijd.
  assert.equal(slowSolve({ status: "optimaal", cpu_used: 0.1 }), false);
  // Niet gemeten (een oudere rekendienst, of te kort): geen raad.
  assert.equal(slowSolve({ status: "goed", cpu_used: null }), false);
  assert.equal(slowSolve({ status: "goed" }), false);
  assert.equal(slowSolve(null), false);
  assert.equal(cpuText(0.1), "0,1 processor");
  assert.equal(cpuText(0.04), "0,04 processor");
  assert.equal(cpuText(0), "0,01 processor");
});
