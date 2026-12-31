// Browser-kant van een berekening op de achtergrond: starten, volgen en stoppen.
import type { JobStatus, Problem, Solution } from "./types";

/** Hoe lang Roostr mag zoeken. Vindt het eerder het beste rooster, dan stopt het vanzelf. */
export const thoroughness = {
  snel: { label: "Snel", hint: "tot 20 seconden", seconds: 20 },
  grondig: { label: "Grondig", hint: "tot 2 minuten", seconds: 120 },
  maximaal: { label: "Zeer grondig", hint: "tot 5 minuten", seconds: 300 },
} as const;

export type Thoroughness = keyof typeof thoroughness;

/** Minder dan een halve processor: de rekendienst draait op een kleine (bv. gratis) server. */
export const LOW_CPU = 0.5;

/**
 * Kreeg de berekening zo weinig rekenkracht dat langer rekenen wellicht een beter rooster geeft?
 * Alleen bij een goed (niet bewezen beste) rooster: bij het beste rooster helpt langer rekenen niet.
 */
export function slowSolve(solution: Pick<Solution, "status" | "cpu_used"> | null): boolean {
  return solution?.status === "goed" && typeof solution.cpu_used === "number" && solution.cpu_used < LOW_CPU;
}

/** 0.1 -> "0,1 processor", 0.04 -> "0,04 processor" */
export function cpuText(cpu: number): string {
  const shown = Math.max(cpu, 0.01);
  return `${shown.toLocaleString("nl-BE", { maximumFractionDigits: shown < 0.1 ? 2 : 1 })} processor`;
}

export class SolveError extends Error {}

export type JobHandle = {
  /** Het rooster zodra de berekening klaar is. Gooit een SolveError met een melding voor de gebruiker. */
  result: Promise<Solution>;
  /** Stopt het zoeken; het beste rooster tot dan toe wordt het resultaat. */
  stop: () => Promise<void>;
  /** De pagina gaat weg: niet meer opvragen en de rekendienst vrijgeven. */
  abandon: () => void;
};

type Options = {
  organizationId: string;
  problem: Problem;
  onProgress: (status: JobStatus) => void;
  // Voor tests: eigen fetch en wachttijd.
  fetcher?: typeof fetch;
  intervalMs?: number;
};

const FALLBACK = "Het rooster kon niet berekend worden.";

export function startSolveJob({ organizationId, problem, onProgress, fetcher = fetch, intervalMs = 1000 }: Options): JobHandle {
  const query = `?school=${encodeURIComponent(organizationId)}`;
  let id: string | null = null;
  let abandoned = false;
  let stopRequested = false;

  const sendStop = async (keepalive = false) => {
    if (!id) return;
    await fetcher(`/api/solve/jobs/${id}/stop${query}`, { method: "POST", keepalive }).catch(() => undefined);
  };

  const run = async (): Promise<Solution> => {
    const started = await fetcher("/api/solve/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organizationId, problem }),
    });
    const first = await started.json().catch(() => null);
    if (!started.ok || !first) throw new SolveError(first?.error ?? FALLBACK);
    let status = first as JobStatus;
    id = status.id;
    onProgress(status);
    // Op "stoppen" geklikt terwijl de berekening nog aan het starten was.
    if (stopRequested || abandoned) await sendStop(abandoned);

    let failures = 0;
    while (status.state !== "klaar") {
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
      if (abandoned) throw new SolveError("De berekening is afgebroken.");
      let res: Response | null = null;
      try {
        res = await fetcher(`/api/solve/jobs/${id}${query}`, { cache: "no-store" });
      } catch {
        res = null;
      }
      if (res?.ok) {
        failures = 0;
        status = (await res.json()) as JobStatus;
        onProgress(status);
        continue;
      }
      if (res && (res.status === 401 || res.status === 403 || res.status === 404)) {
        const body = await res.json().catch(() => null);
        throw new SolveError(body?.error ?? FALLBACK);
      }
      // Een haperende verbinding mag de berekening niet meteen verloren doen gaan.
      failures += 1;
      if (failures >= 5) throw new SolveError("De verbinding met de rekendienst viel weg. Probeer het opnieuw.");
    }
    if (!status.solution) throw new SolveError(FALLBACK);
    return status.solution;
  };

  return {
    result: run(),
    stop: async () => {
      stopRequested = true;
      await sendStop();
    },
    abandon: () => {
      abandoned = true;
      void sendStop(true);
    },
  };
}
