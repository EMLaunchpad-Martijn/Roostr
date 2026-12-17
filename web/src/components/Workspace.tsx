"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { deleteSchedule, publishSchedule, saveSchedule, saveSchoolData } from "@/app/scholen/actions";
import type { SchoolData } from "@/lib/school-schema";
import type { Issue, Pin, Placement, Problem, School, Score, Solution } from "@/lib/types";
import { TimetableGrid, pinKey, type ViewKind } from "./TimetableGrid";
import { SolvePanel } from "./SolvePanel";
import { HeaderLogo, PoweredBy } from "./Brand";
import { DataEditor, type Update } from "./DataEditor";
import { DataView } from "./DataView";
import { VersionsPanel, type SavedSchedule } from "./VersionsPanel";

type Tab = "rooster" | "gegevens";

const viewLabels: Record<ViewKind, string> = { klas: "Klassen", leerkracht: "Leerkrachten", lokaal: "Lokalen" };

/** Extra gegevens als de werkruimte bij een echte (bewaarde) school hoort. */
export type SavedContext = {
  organizationId: string;
  dataVersion: number;
  canGenerate: boolean;
  canEdit: boolean;
  canPublish: boolean;
  schedules: SavedSchedule[];
};

type Props = {
  school: School;
  saved?: SavedContext;
  // De bovenbalk van de app (met gebruiker en schoolmenu). Zonder: de demobalk.
  topBar?: React.ReactNode;
};

const toPin = (p: Placement): Pin => ({ lesson_id: p.lesson_id, slot: { day: p.day, period: p.period }, room_id: p.room_id });

export function Workspace({ school: initialSchool, saved, topBar }: Props) {
  const router = useRouter();
  const canGenerate = saved ? saved.canGenerate : true;
  const canEdit = saved?.canEdit ?? false;

  // De gegevens zoals ze nu op het scherm staan, en zoals ze laatst bewaard zijn.
  const [school, setSchool] = useState(initialSchool);
  const [savedSchool, setSavedSchool] = useState(initialSchool);
  const [dataVersion, setDataVersion] = useState(saved?.dataVersion ?? 0);
  const dirty = school !== savedSchool;

  // Bij het openen van een bewaarde school: de gepubliceerde versie, anders de nieuwste.
  const initial = saved ? (saved.schedules.find((s) => s.status === "gepubliceerd") ?? saved.schedules[0]) : undefined;

  const [tab, setTab] = useState<Tab>("rooster");
  const [view, setView] = useState<ViewKind>("klas");
  const [entityId, setEntityId] = useState(school.classes[0]?.id ?? "");
  const [placements, setPlacements] = useState<Placement[] | null>(initial?.placements ?? null);
  const [score, setScore] = useState<Score | null>(initial?.score ?? null);
  const [solution, setSolution] = useState<Solution | null>(null);
  const [pins, setPins] = useState<Map<string, Pin>>(
    () => new Map((initial?.pins ?? []).map((p) => [pinKey({ lesson_id: p.lesson_id, ...p.slot }), p])),
  );
  const [currentId, setCurrentId] = useState<string | null>(initial?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [checkIssues, setCheckIssues] = useState<Issue[] | null>(null);
  const [generation, setGeneration] = useState(0);
  const [animate, setAnimate] = useState(false);
  const [saving, startSaving] = useTransition();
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

  const problem = (): Problem => ({
    grid: school.grid,
    teachers: school.teachers,
    classes: school.classes,
    rooms: school.rooms,
    lessons: school.lessons,
    pins: [...pins.values()],
    time_limit_s: 20,
  });

  // De gegevens laten controleren (snel, zonder te puzzelen): bij het openen en na elke keer bewaren.
  useEffect(() => {
    if (!canGenerate) return;
    let cancelled = false;
    fetch("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...savedSchool, pins: [] }),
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
  }, [savedSchool, canGenerate]);

  function showLessons(next: Placement[]) {
    setPlacements(next);
    setGeneration((g) => g + 1);
    setAnimate(true);
    setTimeout(() => setAnimate(false), 600);
  }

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
        body: JSON.stringify(problem()),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.error ?? "Het rooster kon niet berekend worden.");
        return;
      }
      const result = body as Solution;
      setSolution(result);
      if (result.placements.length > 0) {
        showLessons(result.placements);
        setScore(result.score);
        setCurrentId(null); // nieuw, nog niet bewaard
        // Vastgezette lessen krijgen hun (mogelijk nieuwe) lokaal mee.
        setPins((current) => {
          const next = new Map<string, Pin>();
          for (const p of result.placements) {
            const k = pinKey(p);
            if (current.has(k)) next.set(k, toPin(p));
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
      else next.set(k, toPin(p));
      return next;
    });
  }

  function openSchedule(s: SavedSchedule) {
    showLessons(s.placements);
    setScore(s.score);
    setSolution(null);
    setCurrentId(s.id);
    setPins(new Map(s.pins.map((p) => [pinKey({ lesson_id: p.lesson_id, ...p.slot }), p])));
  }

  function save(name: string) {
    if (!saved || !placements) return;
    startSaving(async () => {
      const result = await saveSchedule({
        organizationId: saved.organizationId,
        name,
        placements,
        pins: [...pins.values()],
        score,
        dataVersion,
      });
      if (!result.ok) setError(result.error);
      else {
        setCurrentId(result.id ?? null);
        router.refresh();
      }
    });
  }

  const update = useCallback<Update>((fn) => {
    setSchool((current) => {
      const { name, ...data } = current;
      return { name, ...fn(data) };
    });
  }, []);

  function saveData() {
    if (!saved) return;
    startSaving(async () => {
      setError(null);
      const { name: _name, ...data } = school;
      void _name;
      const result = await saveSchoolData(saved.organizationId, data satisfies SchoolData, dataVersion);
      if (!result.ok) setError(result.error);
      else {
        setSavedSchool(school);
        setDataVersion(result.version ?? dataVersion + 1);
        router.refresh();
      }
    });
  }

  // Waarschuw bij het sluiten van het tabblad als er niet-bewaarde wijzigingen zijn.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function publish(id: string) {
    if (!saved) return;
    startSaving(async () => {
      const result = await publishSchedule(saved.organizationId, id);
      if (!result.ok) setError(result.error);
      else router.refresh();
    });
  }

  function remove(id: string) {
    if (!saved) return;
    startSaving(async () => {
      const result = await deleteSchedule(saved.organizationId, id);
      if (!result.ok) setError(result.error);
      else {
        if (currentId === id) setCurrentId(null);
        router.refresh();
      }
    });
  }

  const pinnedKeys = useMemo(() => new Set(pins.keys()), [pins]);
  const entityName = entities.find((e) => e.id === entityId)?.name ?? "";
  const isEmpty = school.lessons.length === 0;

  return (
    <div className="flex min-h-screen flex-col">
      {topBar ?? <DemoBar schoolName={school.name} />}

      <div className="flex flex-wrap items-center gap-3 px-6 pt-5">
        <nav className="flex gap-1 rounded-lg bg-paper p-1" aria-label="Onderdelen">
          {(["rooster", "gegevens"] as Tab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              aria-current={tab === t ? "page" : undefined}
              className={`rounded-md px-4 py-1.5 text-sm font-medium transition-colors ${
                tab === t ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"
              }`}
            >
              {t === "rooster" ? "Rooster" : "Gegevens"}
            </button>
          ))}
        </nav>
        {dirty && (
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="text-ink-soft">Je hebt wijzigingen die nog niet bewaard zijn.</span>
            <button
              type="button"
              onClick={() => setSchool(savedSchool)}
              disabled={saving}
              className="font-medium underline underline-offset-2"
            >
              Ongedaan maken
            </button>
            <button
              type="button"
              onClick={saveData}
              disabled={saving}
              className="rounded-lg bg-good px-5 py-2 font-medium text-paper disabled:opacity-80"
            >
              {saving ? "Bezig…" : "Wijzigingen bewaren"}
            </button>
          </div>
        )}
        {canGenerate && !isEmpty && !dirty && (
          <button
            type="button"
            onClick={generate}
            disabled={busy}
            className="ml-auto rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper transition-colors hover:bg-ink-deep disabled:cursor-wait disabled:opacity-80"
          >
            {busy ? `Bezig met puzzelen… ${elapsed}s` : placements ? "Opnieuw berekenen" : "Rooster maken"}
          </button>
        )}
      </div>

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
                    const list = v === "klas" ? school.classes : v === "leerkracht" ? school.teachers : school.rooms;
                    setEntityId(list[0]?.id ?? "");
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
            <h1 className="mb-5 text-2xl font-semibold tracking-tight">{entityName || school.name}</h1>
            <div className="relative">
              <TimetableGrid
                school={school}
                view={view}
                entityId={entityId}
                placements={placements}
                pinned={pinnedKeys}
                onTogglePin={canGenerate ? togglePin : undefined}
                generation={generation}
                animate={animate}
              />
              {!placements && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <p className="max-w-xs rounded-lg bg-paper/95 px-5 py-4 text-center text-sm leading-relaxed shadow-[0_0_0_1px_var(--color-rule)]">
                    {isEmpty ? (
                      <>
                        Deze school heeft nog geen lesopdrachten.
                        {canEdit && " Voeg ze toe bij Gegevens."}
                      </>
                    ) : canGenerate ? (
                      <>
                        Nog geen rooster. Klik op <strong>Rooster maken</strong> en Roostr plaatst alle lesopdrachten.
                      </>
                    ) : (
                      <>Er is nog geen gepubliceerd rooster. De roostermaker werkt eraan.</>
                    )}
                  </p>
                </div>
              )}
            </div>
          </section>

          <div className="flex flex-col gap-5 lg:col-span-2 xl:col-span-1">
            {saved && (
              <VersionsPanel
                schedules={saved.schedules}
                currentId={currentId}
                dataVersion={dataVersion}
                hasUnsaved={placements !== null && currentId === null}
                canGenerate={saved.canGenerate}
                canPublish={saved.canPublish}
                pending={saving}
                onOpen={openSchedule}
                onSave={save}
                onPublish={publish}
                onDelete={remove}
              />
            )}
            {canGenerate && (
              <SolvePanel
                solution={solution}
                score={score}
                checkIssues={checkIssues}
                error={error}
                pinCount={pins.size}
                onClearPins={() => setPins(new Map())}
                hasPlacements={placements !== null}
              />
            )}
            {!canGenerate && error && (
              <div role="alert" className="rounded-lg bg-alarm-bg px-4 py-3 text-sm text-alarm">
                {error}
              </div>
            )}
          </div>
        </div>
      ) : canEdit ? (
        <>
          {error && (
            <p role="alert" className="mx-6 mt-5 rounded-lg bg-alarm-bg px-4 py-3 text-sm text-alarm">
              {error}
            </p>
          )}
          <DataEditor data={school} update={update} issues={dirty ? null : checkIssues} />
        </>
      ) : (
        <DataView school={school} issues={checkIssues} />
      )}
      <PoweredBy />
    </div>
  );
}

function DemoBar({ schoolName }: { schoolName: string }) {
  return (
    <header className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-rule bg-paper px-6 py-3">
      <Link href="/" className="flex items-center gap-2.5" aria-label="Roostr, naar de startpagina">
        <HeaderLogo />
      </Link>
      <span className="text-sm text-ink-soft">{schoolName}</span>
      <Link href="/login?mode=registreren" className="ml-auto text-sm font-medium underline underline-offset-2">
        Maak een account om je eigen school te roosteren
      </Link>
    </header>
  );
}
