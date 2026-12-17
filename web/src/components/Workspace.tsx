"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Issue, Pin, Placement, Problem, School, Solution } from "@/lib/types";
import { TimetableGrid, pinKey, type ViewKind } from "./TimetableGrid";
import { SolvePanel } from "./SolvePanel";
import { DataView } from "./DataView";

type Tab = "rooster" | "gegevens";

const viewLabels: Record<ViewKind, string> = { klas: "Klassen", leerkracht: "Leerkrachten", lokaal: "Lokalen" };

export function Workspace({ school }: { school: School }) {
  const [tab, setTab] = useState<Tab>("rooster");
  const [view, setView] = useState<ViewKind>("klas");
  const [entityId, setEntityId] = useState(school.classes[0]?.id ?? "");
  const [placements, setPlacements] = useState<Placement[] | null>(null);
  const [solution, setSolution] = useState<Solution | null>(null);
  const [pins, setPins] = useState<Map<string, Pin>>(new Map());
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [checkIssues, setCheckIssues] = useState<Issue[] | null>(null);
  const [generation, setGeneration] = useState(0);
  const [animate, setAnimate] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const entities = useMemo(() => {
    if (view === "klas") return school.classes.map((c) => ({ id: c.id, name: c.name }));
    if (view === "leerkracht") return school.teachers.map((t) => ({ id: t.id, name: t.name }));
    return school.rooms.map((r) => ({ id: r.id, name: r.name }));
  }, [school, view]);

  const hoursFor = (id: string) => {
    const lessons = school.lessons.filter((l) =>
      view === "klas" ? l.class_ids.includes(id) : view === "leerkracht" ? l.teacher_ids.includes(id) : false,
    );
    // Lessen in dezelfde cluster tellen één keer voor een klas.
    const seen = new Set<string>();
    return lessons.reduce((sum, l) => {
      if (view === "klas" && l.cluster) {
        if (seen.has(l.cluster)) return sum;
        seen.add(l.cluster);
      }
      return sum + l.hours;
    }, 0);
  };

  const problem = (withPins: boolean): Problem => ({
    grid: school.grid,
    teachers: school.teachers,
    classes: school.classes,
    rooms: school.rooms,
    lessons: school.lessons,
    pins: withPins ? [...pins.values()] : [],
    time_limit_s: 20,
  });

  // Bij het openen: de gegevens laten controleren (snel, zonder te puzzelen).
  useEffect(() => {
    let cancelled = false;
    fetch("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...school, pins: [] }),
    })
      .then(async (res) => {
        const body = await res.json();
        if (cancelled) return;
        if (!res.ok) setError(body.error ?? "De gegevens konden niet gecontroleerd worden.");
        else setCheckIssues(body as Issue[]);
      })
      .catch(() => !cancelled && setError("De gegevens konden niet gecontroleerd worden."));
    return () => {
      cancelled = true;
    };
  }, [school]);

  async function generate() {
    setBusy(true);
    setError(null);
    setElapsed(0);
    const started = Date.now();
    timer.current = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 250);
    try {
      const res = await fetch("/api/solve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(problem(true)),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.error ?? "Het rooster kon niet berekend worden.");
        return;
      }
      const result = body as Solution;
      setSolution(result);
      if (result.placements.length > 0) {
        setPlacements(result.placements);
        setGeneration((g) => g + 1);
        setAnimate(true);
        setTimeout(() => setAnimate(false), 600);
        // Vastgezette lessen krijgen hun (mogelijk nieuwe) lokaal mee.
        setPins((current) => {
          const next = new Map<string, Pin>();
          for (const p of result.placements) {
            const k = pinKey(p);
            if (current.has(k)) next.set(k, { lesson_id: p.lesson_id, slot: { day: p.day, period: p.period }, room_id: p.room_id });
          }
          return next;
        });
      }
    } catch {
      setError("Het rooster kon niet berekend worden. Controleer of de rekendienst draait.");
    } finally {
      if (timer.current) clearInterval(timer.current);
      setBusy(false);
    }
  }

  function togglePin(p: Placement) {
    setPins((current) => {
      const next = new Map(current);
      const k = pinKey(p);
      if (next.has(k)) next.delete(k);
      else next.set(k, { lesson_id: p.lesson_id, slot: { day: p.day, period: p.period }, room_id: p.room_id });
      return next;
    });
  }

  const pinnedKeys = useMemo(() => new Set(pins.keys()), [pins]);
  const entityName = entities.find((e) => e.id === entityId)?.name ?? "";

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex flex-wrap items-center gap-x-8 gap-y-3 border-b border-rule bg-paper px-6 py-3">
        <Link href="/" className="flex items-center gap-2.5" aria-label="Roostr, naar de startpagina">
          <Image src="/roostr-mark.png" alt="" width={36} height={31} className="h-7 w-auto" />
          <Image src="/roostr-wordmark.png" alt="Roostr" width={100} height={22} className="h-5 w-auto" />
        </Link>
        <span className="text-sm text-ink-soft">{school.name}</span>
        <nav className="flex gap-1 rounded-lg bg-mist p-1" aria-label="Onderdelen">
          {(["rooster", "gegevens"] as Tab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              aria-current={tab === t ? "page" : undefined}
              className={`rounded-md px-4 py-1.5 text-sm font-medium transition-colors ${
                tab === t ? "bg-paper shadow-[0_1px_0_var(--color-rule)]" : "text-ink-soft hover:text-ink"
              }`}
            >
              {t === "rooster" ? "Rooster" : "Gegevens"}
            </button>
          ))}
        </nav>
        <button
          type="button"
          onClick={generate}
          disabled={busy}
          className="ml-auto rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper transition-colors hover:bg-ink-deep disabled:cursor-wait disabled:opacity-80"
        >
          {busy ? `Bezig met puzzelen… ${elapsed}s` : placements ? "Opnieuw berekenen" : "Rooster maken"}
        </button>
      </header>

      {tab === "rooster" ? (
        <div className="grid flex-1 grid-cols-1 gap-6 p-6 lg:grid-cols-[13rem_1fr] xl:grid-cols-[13rem_1fr_18rem]">
          <aside className="flex flex-col gap-4">
            <div className="flex flex-col gap-1" role="tablist" aria-label="Rooster bekijken per">
              {(Object.keys(viewLabels) as ViewKind[]).map((v) => (
                <button
                  key={v}
                  role="tab"
                  type="button"
                  aria-selected={view === v}
                  onClick={() => {
                    setView(v);
                    setEntityId(
                      v === "klas" ? school.classes[0].id : v === "leerkracht" ? school.teachers[0].id : school.rooms[0].id,
                    );
                  }}
                  className={`rounded-md px-3 py-1.5 text-left text-sm font-semibold ${
                    view === v ? "bg-ink text-paper" : "text-ink-soft hover:bg-paper"
                  }`}
                >
                  {viewLabels[v]}
                </button>
              ))}
            </div>
            <ul className="flex flex-col border-t border-rule pt-3" aria-label={viewLabels[view]}>
              {entities.map((e) => (
                <li key={e.id}>
                  <button
                    type="button"
                    onClick={() => setEntityId(e.id)}
                    aria-current={entityId === e.id}
                    className={`flex w-full items-baseline justify-between rounded-md px-3 py-1.5 text-left text-sm ${
                      entityId === e.id ? "bg-paper font-semibold" : "hover:bg-paper/60"
                    }`}
                  >
                    <span>{e.name}</span>
                    {view !== "lokaal" && <span className="text-xs text-ink-soft">{hoursFor(e.id)} u</span>}
                  </button>
                </li>
              ))}
            </ul>
          </aside>

          <section className="min-w-0 rounded-xl bg-paper p-5" aria-label={`Rooster van ${entityName}`}>
            <h1 className="mb-5 text-2xl font-semibold tracking-tight">{entityName}</h1>
            <div className="relative">
              <TimetableGrid
                school={school}
                view={view}
                entityId={entityId}
                placements={placements}
                pinned={pinnedKeys}
                onTogglePin={togglePin}
                generation={generation}
                animate={animate}
              />
              {!placements && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <p className="max-w-xs rounded-lg bg-paper/95 px-5 py-4 text-center text-sm leading-relaxed shadow-[0_0_0_1px_var(--color-rule)]">
                    Nog geen rooster. Klik op <strong>Rooster maken</strong> en Roostr plaatst alle lesopdrachten.
                  </p>
                </div>
              )}
            </div>
          </section>

          <SolvePanel
            solution={solution}
            checkIssues={checkIssues}
            error={error}
            pinCount={pins.size}
            onClearPins={() => setPins(new Map())}
            hasPlacements={placements !== null}
          />
        </div>
      ) : (
        <DataView school={school} issues={checkIssues} />
      )}
    </div>
  );
}
