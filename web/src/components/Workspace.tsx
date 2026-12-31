"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { deleteSchedule, handleWishRequest, loadSchoolData, planSchedule, publishSchedule, saveSchedule, saveSchoolData, submitWishes, unplanSchedule } from "@/app/scholen/actions";
import { addScheduleComment, decideApproval, requestApproval, withdrawApproval } from "@/app/scholen/approval-actions";
import { notedLessons, type CommentAbout } from "@/lib/approval";
import type { SchoolData } from "@/lib/school-schema";
import { compareSchedules, movedHours } from "@/lib/compare";
import { dataChanges, sameValue } from "@/lib/data-history";
import { mergeSchoolData, type MergeConflict } from "@/lib/merge";
import { dayShort, shownDay, todayIndex, type DayChoice } from "@/lib/day-view";
import { downloadBlob, downloadText, fetchLogo, fileSlug, rosterCsv } from "@/lib/export";
import { currentStep, guideSteps, nextSteps, stageHint } from "@/lib/guide";
import { rosterSheets, sheetLogo } from "@/lib/workbook";
import { untisZip } from "@/lib/untis-export";
import { writeWorkbook, xlsxMime } from "@/lib/xlsx-write";
import { describePeriod, holidaysOf, isHolidayWeek, longDate, partOf, upcomingHoliday } from "@/lib/holidays";
import { rosterIcs } from "@/lib/ical";
import { careOf, careRoomSlots, type CarePlan } from "@/lib/care";
import { meetingsOf, withMeetingTimes, type MeetingPlan } from "@/lib/meetings";
import { breakName, dutiesOf, type DutyPlan } from "@/lib/duties";
import { applyDataProposal, isDataProposal, type Proposal } from "@/lib/assistant/proposals";
import { blockOf, checkAllMoves, checkMove, conflictLessons, findConflicts, lessonLabel, ordinal, qualityReport, slotName, type Move } from "@/lib/schedule-check";
import { ownWeights, type Weights } from "@/lib/weights";
import { inWishPeriod, wishPeriodForPlanner, wishPeriodForTeacher, wishPeriodRefusal, wishPeriodState, type WishPeriod } from "@/lib/wish-period";
import { SolveError, startSolveJob, thoroughness, type JobHandle, type Thoroughness } from "@/lib/solve-job";
import type { Issue, JobStatus, Pin, Placement, Problem, School, Slot, Solution } from "@/lib/types";
import { AssistantPanel, type ApplyResult } from "./AssistantPanel";
import { busiestWeekHours, mondayOf, usesWeeks, weekOfDate, type Week } from "@/lib/weeks";
import { TimetableGrid, pinKey, type ViewKind } from "./TimetableGrid";
import { pinState, placementsOfEntity } from "@/lib/bulk-pin";
import { MoveBar } from "./MoveBar";
import { PrintSheets, type PrintScope } from "./PrintSheets";
import { QualityView } from "./QualityView";
import { SolvePanel } from "./SolvePanel";
import { HeaderLogo, PoweredBy } from "./Brand";
import { CompareDialog } from "./CompareDialog";
import { DataEditor, type DataFocus, type Update } from "./DataEditor";
import { DataView } from "./DataView";
import { MergeDialog, SyncBanner, timeOf, useDataStatus } from "./DataSync";
import { GuidePanel, MyChangesPanel, NextStepsPanel, useGuideHidden } from "./GuidePanel";
import { RosterImportDialog } from "./RosterImportDialog";
import { VariantsDialog } from "./VariantsDialog";
import { VersionsPanel, type SavedSchedule } from "./VersionsPanel";
import { MyWishesDialog, WishRequestsDialog, type MyWishRequest, type OpenWishRequest } from "./Wishes";

type Tab = "rooster" | "kwaliteit" | "gegevens" | "plattegrond";

const tabLabels: Record<Tab, string> = { rooster: "Rooster", kwaliteit: "Kwaliteit", gegevens: "Gegevens", plattegrond: "Plattegrond" };

// De 3D-plattegrond laadt three.js pas als iemand het tabblad opent.
const SitePlanView = dynamic(() => import("./SitePlanView").then((m) => m.SitePlanView), {
  ssr: false,
  loading: () => <p className="px-6 py-5 text-sm text-ink-soft">De plattegrond wordt geladen…</p>,
});

/** Wat er terugkomt als je een verplaatsing ongedaan maakt. */
type Snapshot = { placements: Placement[]; pins: Map<string, Pin>; currentId: string | null };

const viewLabels: Record<ViewKind, string> = { klas: "Klassen", leerkracht: "Leerkrachten", lokaal: "Lokalen" };

/** Extra gegevens als de werkruimte bij een echte (bewaarde) school hoort. */
export type SavedContext = {
  organizationId: string;
  dataVersion: number;
  canGenerate: boolean;
  canEdit: boolean;
  canPublish: boolean;
  // Goedkeuring door de directie: mag deze gebruiker goedkeuren, en is het verplicht voor publiceren?
  canApprove: boolean;
  requireApproval: boolean;
  // Mag de AI-assistent gebruikt worden? Zo niet, dan toont Roostr "Binnenkort" (assistantAvailable in run.ts).
  assistantEnabled: boolean;
  schedules: SavedSchedule[];
  // De leerkracht uit de gegevens die bij deze gebruiker hoort, en wat die het laatst doorgaf.
  myTeacherId: string | null;
  // Welke klas, leerkracht of welk lokaal het rooster toont (uit "Snel naar"), anders null.
  show?: { view: ViewKind; id: string } | null;
  myRequest: MyWishRequest | null;
  // Hoeveel lesuren van deze leerkracht de komende twee weken veranderen door vervangingen.
  mySubstitutions?: number;
  // Hoeveel toezichten deze leerkracht per week heeft.
  myDuties?: number;
  // Hoeveel uren begeleiding van leerlingen deze leerkracht per week heeft (kine, logo, zorg).
  myCare?: number;
  // Toezichten en begeleiding, om bij het rooster van een leerkracht te tonen (begeleiding alleen wat dit lid mag zien).
  outside?: { duties: DutyPlan; care: CarePlan } | null;
  // Overleg (MDO, klasteam): die uren blijven vrij in een nieuw rooster en staan bij het rooster van een leerkracht.
  meetings?: MeetingPlan | null;
  /** Het logo van de school als data-URL, voor de afgedrukte roosters. */
  logo?: string | null;
  // Na het publiceren: wat er al geregeld is (alleen voor wie het rooster maakt).
  next?: { linkedTeachers: number; dutyAssignments: number; careItems: number; stagePlacements: number } | null;
  // Voor een leerkracht: wat er in het gepubliceerde rooster verandert tegenover het vorige gepubliceerde rooster.
  myChanges?: { publishedId: string; since: string; from?: string | null; items: string[] } | null;
  // Voor wie de gegevens bewerkt: wensen van leerkrachten die op een beslissing wachten.
  wishRequests: OpenWishRequest[];
  // De periode waarin leerkrachten wensen kunnen doorgeven (null: altijd), en de dag van vandaag op school.
  wishPeriod: WishPeriod | null;
  today: string;
};

type Props = {
  school: School;
  saved?: SavedContext;
  // De bovenbalk van de app (met gebruiker en schoolmenu). Zonder: de demobalk.
  topBar?: React.ReactNode;
};

// Duurt het starten langer dan dit, dan was de rekendienst wellicht aan het slapen.
const WAKING_AFTER_S = 6;
const wakingText = "De rekendienst wordt wakker. Online kan dat tot een minuut duren.";

/** Eén zin over hoe ver de berekening staat. */
function progressText(progress: JobStatus | null, stopping: boolean, elapsed: number): string {
  if (stopping) return "Het zoeken wordt gestopt…";
  if (!progress) return elapsed >= WAKING_AFTER_S ? wakingText : "De berekening start…";
  if (progress.state === "wacht") return "Er zijn andere berekeningen bezig. Die van jou start zo.";
  if (!progress.solutions || progress.best_penalty === null) return "Nog geen volledig rooster gevonden.";
  const points = progress.best_penalty === 1 ? "1 strafpunt" : `${progress.best_penalty} strafpunten`;
  return `Beste rooster tot nu toe: ${points}. Roostr zoekt verder.`;
}

const toPin = (p: Placement): Pin => ({ lesson_id: p.lesson_id, slot: { day: p.day, period: p.period }, room_id: p.room_id });

export function Workspace({ school: initialSchool, saved, topBar }: Props) {
  const router = useRouter();
  const canGenerate = saved ? saved.canGenerate : true;
  const canEdit = saved?.canEdit ?? false;
  // De kwaliteit is er voor wie het rooster maakt of goedkeurt, niet voor elke leerkracht.
  const canSeeQuality = canGenerate || (saved?.canPublish ?? false);

  // De gegevens zoals ze nu op het scherm staan, en zoals ze laatst bewaard zijn.
  const [school, setSchool] = useState(initialSchool);
  const [savedSchool, setSavedSchool] = useState(initialSchool);
  const [dataVersion, setDataVersion] = useState(saved?.dataVersion ?? 0);
  const dirty = school !== savedSchool;

  // Bij het openen van een bewaarde school: de gepubliceerde versie, anders de nieuwste.
  const initial = saved ? (saved.schedules.find((s) => s.status === "gepubliceerd") ?? saved.schedules[0]) : undefined;

  const [tab, setTab] = useState<Tab>("rooster");
  // Een leerkracht die het rooster alleen bekijkt, begint bij het eigen rooster.
  const myTeacherId = saved?.myTeacherId ?? null;
  const startWithMine = myTeacherId !== null && !canGenerate;
  const show = saved?.show ?? null;
  const [view, setView] = useState<ViewKind>(show?.view ?? (startWithMine ? "leerkracht" : "klas"));
  // Met A- en B-weken: beide weken samen (null) of één week.
  const [weekFilter, setWeekFilter] = useState<Week | null>(null);
  // De gekozen klas, leerkracht of lokaal. Bestaat die niet (meer), dan de eerste van de lijst.
  const [chosenId, setEntityId] = useState(show?.id ?? (startWithMine ? myTeacherId : (school.classes[0]?.id ?? "")));
  // Springt iemand met "Snel naar" naar een ander rooster terwijl deze pagina al openstaat: die weergave tonen.
  const showKey = show ? `${show.view}:${show.id}` : "";
  const [shownKey, setShownKey] = useState(showKey);
  if (showKey !== shownKey) {
    setShownKey(showKey);
    if (show) {
      setView(show.view);
      setEntityId(show.id);
      setTab("rooster");
    }
  }
  const [wishesOpen, setWishesOpen] = useState<"mijn" | "alle" | null>(null);
  // Een rij in de gegevens waar de roostermaker vanuit een botsende regel naartoe springt.
  const [dataFocus, setDataFocus] = useState<DataFocus | null>(null);
  const [variantsOpen, setVariantsOpen] = useState(false);
  const [rosterImportOpen, setRosterImportOpen] = useState(false);
  const [wishError, setWishError] = useState<string | null>(null);
  const [placements, setPlacements] = useState<Placement[] | null>(initial?.placements ?? null);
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
  // Een bewaarde school rekent op de achtergrond: met voortgang, en je kunt stoppen.
  const [depth, setDepth] = useState<Thoroughness>("grondig");
  const [progress, setProgress] = useState<JobStatus | null>(null);
  const [stopping, setStopping] = useState(false);
  const job = useRef<JobHandle | null>(null);
  useEffect(() => () => job.current?.abandon(), []);
  // De rekendienst alvast wakker maken: online slaapt hij na een kwartier zonder werk.
  useEffect(() => {
    if (canGenerate) void fetch("/api/solve/wake", { method: "POST" }).catch(() => undefined);
  }, [canGenerate]);

  // Handmatig plannen: de gekozen les, of je ze aan het verplaatsen bent, en de weg terug.
  const [selected, setSelected] = useState<Placement | null>(null);
  const [moving, setMoving] = useState(false);
  // Staat de gekozen les in een blok, dan gaat het hele blok mee, tenzij je dat uitvinkt.
  const [wholeBlock, setWholeBlock] = useState(true);
  const [hoverSlot, setHoverSlot] = useState<Slot | null>(null);
  // Het lesuur dat je koos maar dat een regel breekt: de uitleg en "Toch verplaatsen" blijven daarbij,
  // ook als de muis over andere lesuren gaat (de balk wordt hoger door de uitleg, dan schuift het rooster op).
  // Geldt alleen voor dezelfde les zolang je ze verplaatst; een nieuwe verplaatsing begint zonder.
  const [refused, setRefused] = useState<{ slot: Slot; key: string } | null>(null);
  const [history, setHistory] = useState<Snapshot[]>([]);
  // Wat je ongedaan maakte, om het opnieuw te doen. Een nieuwe verplaatsing wist dit.
  const [future, setFuture] = useState<Snapshot[]>([]);
  // Bij opnieuw berekenen: het bestaande rooster zo veel mogelijk laten staan.
  const [keepStable, setKeepStable] = useState(true);
  const [changes, setChanges] = useState<number | null>(null);
  // Na opnieuw berekenen: het rooster ervoor en erna, om aan te duiden wat verschoven is. Geldt alleen zolang
  // precies dat berekende rooster op het scherm staat (een verplaatsing of een andere versie wist het vanzelf).
  const [recalc, setRecalc] = useState<{ before: Placement[]; after: Placement[] } | null>(null);
  const [printScope, setPrintScope] = useState<PrintScope | null>(null);
  const printMenu = useRef<HTMLDetailsElement>(null);
  const excelMenu = useRef<HTMLDetailsElement>(null);
  const [compareWith, setCompareWith] = useState<SavedSchedule | null>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);

  function clearSelection() {
    setSelected(null);
    setMoving(false);
    setHoverSlot(null);
  }

  const entities = useMemo(() => {
    if (view === "klas") return school.classes.map((c) => ({ id: c.id, name: c.name }));
    if (view === "leerkracht") return school.teachers.map((t) => ({ id: t.id, name: t.name }));
    return school.rooms.map((r) => ({ id: r.id, name: r.name }));
  }, [school, view]);
  const entityId = entities.some((e) => e.id === chosenId) ? chosenId : (entities[0]?.id ?? "");
  const myTeacher = myTeacherId ? savedSchool.teachers.find((t) => t.id === myTeacherId) : undefined;
  // Loopt er een periode om wensen door te geven en gaf deze leerkracht daarin nog niets door? Dan krijgt die een seintje.
  const wishPeriod = saved?.wishPeriod ?? null;
  const wishToday = saved?.today ?? "";
  const wishCall =
    myTeacher && wishPeriod && wishPeriodState(wishPeriod, wishToday) === "open" &&
    !(saved?.myRequest && inWishPeriod(wishPeriod, new Date(saved.myRequest.createdAt)))
      ? wishPeriodForTeacher(wishPeriod, wishToday)
      : null;

  const abWeeks = usesWeeks(school);
  // Welke week het nu is, weten we pas in de browser (de datum van de bezoeker).
  const todayText = useSyncExternalStore(
    () => () => {},
    () => new Date().toDateString(),
    () => null,
  );
  // Op een telefoon toont het rooster één dag: vandaag, of de dag die je kiest.
  const narrow = useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia("(max-width: 639px)");
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => window.matchMedia("(max-width: 639px)").matches,
    () => false,
  );
  const [dayChoice, setDayChoice] = useState<DayChoice>(null);
  const onlyDay = shownDay(narrow, dayChoice, todayText ? todayIndex(school.grid.days, new Date(todayText)) : null, school.grid.days.length);
  const currentWeek = abWeeks && todayText ? weekOfDate(school.grid, new Date(todayText)) : null;
  // Met "vakantieweken tellen niet mee" heeft een week zonder lesdag zelf geen letter.
  const holidayWeek =
    !!todayText && !!school.grid.ab_skip_holidays && isHolidayWeek(holidaysOf(school.grid), mondayOf(new Date(todayText)));
  // Wat er nu of binnen drie weken vrij is, zodat niemand een rooster voor een vakantieweek zit te bekijken.
  const holidayNote = useMemo(() => {
    if (!todayText) return null;
    const now = new Date(todayText);
    const found = upcomingHoliday(holidaysOf(school.grid), new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));
    if (!found) return null;
    const { holiday, now: running } = found;
    const name = holiday.name || "Vrij";
    if (!running) return `Binnenkort geen les: ${name} ${describePeriod(holiday)}.`;
    const half = partOf(holiday) ? ` in de ${partOf(holiday)}` : "";
    return holiday.start === holiday.end
      ? `Vandaag is er${half} geen les: ${name}.`
      : `Nu${half} geen les: ${name}, tot en met ${longDate(holiday.end)}.`;
  }, [school.grid, todayText]);
  const hoursFor = (id: string) => {
    const lessons = school.lessons.filter((l) =>
      view === "klas" ? l.class_ids.includes(id) : view === "leerkracht" ? l.teacher_ids.includes(id) : false,
    );
    // Lessen in dezelfde cluster tellen één keer voor een klas; met A- en B-weken telt de drukste week.
    return busiestWeekHours(lessons, view === "klas");
  };

  // De regels zoals de solver ze krijgt: wie overleg heeft, is dan niet beschikbaar voor les.
  const rules = useMemo(() => withMeetingTimes(school, saved?.meetings), [school, saved?.meetings]);
  const problem = (how: Thoroughness = depth): Problem => ({
    grid: school.grid,
    teachers: rules.teachers,
    classes: school.classes,
    rooms: school.rooms,
    lessons: school.lessons,
    weights: school.weights ?? undefined,
    pins: [...pins.values()],
    previous: keepStable && placements ? placements : undefined,
    time_limit_s: saved ? thoroughness[how].seconds : 20,
  });
  // Een stap grondiger, voor als de rekentijd op was zonder rooster.
  const longer: Thoroughness | null = depth === "snel" ? "grondig" : depth === "grondig" ? "maximaal" : null;

  // De gegevens laten controleren (snel, zonder te puzzelen): bij het openen en na elke keer bewaren.
  useEffect(() => {
    if (!canGenerate) return;
    let cancelled = false;
    fetch("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...withMeetingTimes(savedSchool, saved?.meetings), pins: [] }),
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
  }, [savedSchool, canGenerate, saved?.meetings]);

  function showLessons(next: Placement[]) {
    setPlacements(next);
    setGeneration((g) => g + 1);
    setAnimate(true);
    setTimeout(() => setAnimate(false), 600);
  }

  /** De demo wacht gewoon op het antwoord; een bewaarde school rekent op de achtergrond. */
  async function solveNow(request: Problem): Promise<Solution> {
    if (saved) {
      const handle = startSolveJob({ organizationId: saved.organizationId, problem: request, onProgress: setProgress });
      job.current = handle;
      try {
        return await handle.result;
      } finally {
        job.current = null;
      }
    }
    const res = await fetch("/api/solve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });
    const body = await res.json();
    if (!res.ok) throw new SolveError(body.error ?? "Het rooster kon niet berekend worden.");
    return body as Solution;
  }

  /** Eén berekening voor een variant: dezelfde gegevens en vastgezette lessen, andere gewichten. */
  function runVariant(weights: Weights, onProgress: (status: JobStatus) => void): JobHandle {
    const request: Problem = { ...problem(), weights, previous: undefined };
    if (saved) return startSolveJob({ organizationId: saved.organizationId, problem: request, onProgress });
    // De demo wacht gewoon op het antwoord; stoppen breekt het verzoek af.
    const controller = new AbortController();
    const result = fetch("/api/solve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      signal: controller.signal,
    }).then(
      async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok || !body) throw new SolveError(body?.error ?? "Het rooster kon niet berekend worden.");
        return body as Solution;
      },
      () => {
        throw new SolveError("De berekening is afgebroken.");
      },
    );
    return { result, stop: async () => controller.abort(), abandon: () => controller.abort() };
  }

  /** Zet een berekend rooster op het scherm als nieuw, nog niet bewaard rooster. */
  function adopt(result: Solution, moved: number | null) {
    setSolution(result);
    if (result.placements.length === 0) return;
    showLessons(result.placements);
    setChanges(moved);
    setCurrentId(null); // nieuw, nog niet bewaard
    setHistory([]);
    setFuture([]);
    clearSelection();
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

  /** Zet het rooster uit een ander programma op het scherm als nieuw, nog niet bewaard rooster. */
  function adoptImported(next: Placement[]) {
    setSolution(null);
    showLessons(next);
    setChanges(null);
    setCurrentId(null);
    setHistory([]);
    setFuture([]);
    clearSelection();
    setPins(new Map());
    setRosterImportOpen(false);
    setTab("rooster");
  }

  /**
   * Berekent opnieuw. Met `only`: alleen die lessen mogen bewegen (bv. de klas op het scherm), al de rest staat
   * voor deze ene berekening vast. Die extra vastgezette lessen blijven daarna niet vast.
   */
  async function generate(how: Thoroughness = depth, only?: Placement[]) {
    if (how !== depth) setDepth(how);
    setBusy(true);
    setError(null);
    setElapsed(0);
    setProgress(null);
    setStopping(false);
    const started = Date.now();
    const base = problem(how);
    const free = only ? new Set(only.map(pinKey)) : null;
    const request: Problem =
      free && placements
        ? { ...base, pins: [...base.pins!, ...placements.filter((p) => !free.has(pinKey(p)) && !pins.has(pinKey(p))).map(toPin)] }
        : base;
    timer.current = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 250);
    try {
      const result = await solveNow(request);
      adopt(result, request.previous ? (result.score?.changes ?? null) : null);
      setRecalc(request.previous && result.placements.length > 0 ? { before: request.previous, after: result.placements } : null);
    } catch (e) {
      setError(
        e instanceof SolveError ? e.message : "Het rooster kon niet berekend worden. Controleer of de rekendienst draait.",
      );
    } finally {
      if (timer.current) clearInterval(timer.current);
      setBusy(false);
      setProgress(null);
      setStopping(false);
    }
  }

  function stopSolving() {
    setStopping(true);
    void job.current?.stop();
  }

  /** Zet een les vast of maakt ze los; een blok gaat in zijn geheel mee. */
  function togglePin(list: Placement[]) {
    setPins((current) => {
      const next = new Map(current);
      const loosen = next.has(pinKey(list[0]));
      for (const p of list) {
        if (loosen) next.delete(pinKey(p));
        else next.set(pinKey(p), toPin(p));
      }
      return next;
    });
  }

  const pinnedKeys = useMemo(() => new Set(pins.keys()), [pins]);
  const movedNow = useMemo(
    () => (recalc && recalc.after === placements ? movedHours(recalc.before, recalc.after) : undefined),
    [recalc, placements],
  );
  // Lessen waar in deze versie een opmerking bij staat.
  const noted = useMemo(() => notedLessons(saved?.schedules.find((s) => s.id === currentId)?.notes ?? []), [saved, currentId]);

  // Het rooster narekenen in de browser: kwaliteit en overtreden regels. Zo klopt
  // de score ook nadat je zelf een les verplaatst hebt of de gegevens veranderd zijn.
  const report = useMemo(
    () => (placements && canSeeQuality ? qualityReport(rules, placements) : null),
    [rules, placements, canSeeQuality],
  );
  const score = report?.score ?? null;
  const conflicts = useMemo(
    () => (placements && canSeeQuality ? findConflicts(rules, placements) : []),
    [rules, placements, canSeeQuality],
  );
  // Per overtreden regel de les die erbij hoort, om ze in het rooster aan te duiden. Vastgezette lessen eerst.
  const conflictAt = useMemo(
    () => (placements && canGenerate ? conflictLessons(rules, placements, conflicts, (p) => pins.has(pinKey(p))) : new Map<string, Placement>()),
    [rules, placements, conflicts, pins, canGenerate],
  );

  // Tijdens het verplaatsen: voor elk lesuur of de gekozen les daarheen kan, en waarom niet.
  const block = useMemo(() => (selected && placements ? blockOf(school, placements, selected) : []), [selected, placements, school]);
  const moveWhole = wholeBlock && block.length > 1;
  const targets = useMemo(
    () => (moving && selected && placements ? checkAllMoves(rules, placements, selected, pinnedKeys, moveWhole) : null),
    [moving, selected, placements, rules, pinnedKeys, moveWhole],
  );
  const refusedKey = moving && selected ? `${pinKey(selected)}|${moveWhole}` : null;
  const shownSlot = refused && refused.key === refusedKey ? refused.slot : hoverSlot;
  const hoverCheck = shownSlot ? targets?.get(`${shownSlot.day}-${shownSlot.period}`) : undefined;

  /** Voert een nagekeken verplaatsing uit en onthoudt de weg terug. */
  function applyMove(source: Placement, move: Move) {
    if (!placements) return;
    setHistory((h) => [...h, { placements, pins, currentId }]);
    setFuture([]);
    setPlacements(move.placements);
    // Een les die je zelf verplaatst, staat daarna vast op haar nieuwe plek.
    setPins((current) => {
      const next = new Map(current);
      for (const p of move.from) next.delete(pinKey(p));
      for (const p of move.moved) next.set(pinKey(p), toPin(p));
      return next;
    });
    setCurrentId(null);
    setSolution(null);
    setChanges(null);
    setSelected(move.moved[move.from.findIndex((p) => pinKey(p) === pinKey(source))] ?? null);
    setMoving(false);
    setHoverSlot(null);
  }

  function moveTo(slot: Slot) {
    const check = targets?.get(`${slot.day}-${slot.period}`);
    if (!check || !selected || !placements) return;
    setHoverSlot(slot);
    if (!check.move) {
      // Kan niet: de uitleg blijft in de balk staan, met "Toch verplaatsen" als het om een regel gaat.
      if (refusedKey) setRefused({ slot, key: refusedKey });
      return;
    }
    applyMove(selected, check.move);
  }

  /** Verplaatst de les toch naar het gekozen lesuur, ook al breekt dat een regel. Het rooster toont daarna welke. */
  function forceMove() {
    if (!selected || !hoverCheck?.forced) return;
    applyMove(selected, hoverCheck.forced);
  }

  /** Past een voorstel van de assistent toe. Alleen hier verandert er iets; de assistent zelf wijzigt niets. */
  function applyProposal(p: Proposal): ApplyResult {
    if (isDataProposal(p)) {
      if (!canEdit) return { ok: false, error: "Je mag de gegevens van deze school niet bewerken." };
      update((data) => applyDataProposal(data, p));
      return { ok: true, note: "Klik bovenaan op Wijzigingen bewaren en daarna op Opnieuw berekenen." };
    }
    const outdated = { ok: false as const, error: "Het rooster is intussen veranderd; dit voorstel past niet meer." };
    if (!placements) return outdated;
    const source = p.kind === "verplaats" ? p.source : p.kind === "zet_vast" ? p.placement : null;
    const current = source && placements.find((x) => pinKey(x) === pinKey(source));
    const lesson = current && school.lessons.find((l) => l.id === current.lesson_id);
    if (!current || !lesson) return outdated;
    // Toon het rooster van de klas waar het over gaat, zodat je ziet wat er verandert.
    setTab("rooster");
    setView("klas");
    setEntityId(lesson.class_ids[0] ?? entityId);
    if (p.kind === "zet_vast") {
      setPins((pinned) => new Map(pinned).set(pinKey(current), toPin(current)));
      setSelected(current);
      setMoving(false);
      return { ok: true, note: "De les staat vast en blijft op haar plaats als je opnieuw berekent." };
    }
    if (p.kind !== "verplaats") return outdated;
    // De assistent verplaatst een blok altijd in zijn geheel.
    const check = checkMove(rules, placements, current, p.to, pinnedKeys, undefined, true);
    if (!check.move) return { ok: false, error: `Dit kan niet meer. ${check.reasons[0] ?? ""}`.trim() };
    applyMove(current, check.move);
    return { ok: true, note: "Verplaatst. Boven het rooster kan je dit ongedaan maken." };
  }

  function undoMove() {
    const last = history.at(-1);
    if (!last || !placements) return;
    setHistory((h) => h.slice(0, -1));
    setFuture((f) => [...f, { placements, pins, currentId }]);
    setPlacements(last.placements);
    setPins(last.pins);
    setCurrentId(last.currentId);
    clearSelection();
  }

  /** Doet een verplaatsing die je ongedaan maakte, opnieuw. */
  function redoMove() {
    const next = future.at(-1);
    if (!next || !placements) return;
    setFuture((f) => f.slice(0, -1));
    setHistory((h) => [...h, { placements, pins, currentId }]);
    setPlacements(next.placements);
    setPins(next.pins);
    setCurrentId(next.currentId);
    clearSelection();
  }

  // Ctrl+Z maakt een verplaatsing ongedaan, Ctrl+Shift+Z of Ctrl+Y doet ze opnieuw (Cmd op een Mac).
  // Niet in een invulveld of een venster: daar hoort Ctrl+Z bij de tekst.
  const onUndoKey = useEffectEvent((redo: boolean) => (redo ? redoMove() : undoMove()));
  useEffect(() => {
    if (!canGenerate || tab !== "rooster") return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable=true], dialog[open]")) return;
      if (document.querySelector("dialog[open]")) return;
      e.preventDefault();
      onUndoKey(key === "y" || e.shiftKey);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canGenerate, tab]);

  // Escape stopt het verplaatsen, of laat de gekozen les los.
  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (moving) {
        setMoving(false);
        setHoverSlot(null);
      } else setSelected(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, moving]);

  // Afdrukken: eerst de bladen tekenen, dan het afdrukvenster openen.
  useEffect(() => {
    if (!printScope) return;
    const done = () => setPrintScope(null);
    window.addEventListener("afterprint", done);
    // Wacht tot het logo op de bladen geladen is (hooguit twee seconden), anders drukt het niet mee af.
    let cancelled = false;
    const images = [...document.querySelectorAll<HTMLImageElement>("[data-print-sheets] img")];
    const loaded = Promise.all(images.map((img) => img.decode().catch(() => undefined)));
    const patience = new Promise((resolve) => setTimeout(resolve, 2000));
    const settle = new Promise((resolve) => setTimeout(resolve, 100));
    Promise.all([Promise.race([loaded, patience]), settle]).then(() => {
      if (!cancelled) window.print();
    });
    return () => {
      cancelled = true;
      window.removeEventListener("afterprint", done);
    };
  }, [printScope]);

  function print(scope: PrintScope) {
    if (printMenu.current) printMenu.current.open = false;
    setPrintScope(scope);
  }

  async function exportExcel() {
    excelMenu.current?.removeAttribute("open");
    if (!placements) return;
    const logo = await fetchLogo();
    const bytes = writeWorkbook(rosterSheets(school, placements, { title: `Rooster ${school.name}`, logo: logo && sheetLogo(logo) }));
    downloadBlob(`${fileSlug(school.name)}-rooster.xlsx`, new Blob([bytes], { type: xlsxMime }));
  }

  function exportUntis() {
    excelMenu.current?.removeAttribute("open");
    if (placements) downloadBlob(`${fileSlug(school.name)}-rooster-untis.zip`, new Blob([untisZip(school, placements)], { type: "application/zip" }));
  }

  function exportCsv() {
    excelMenu.current?.removeAttribute("open");
    if (placements) downloadText(`${fileSlug(school.name)}-rooster.csv`, rosterCsv(school, placements));
  }

  function exportCalendar() {
    if (!placements || !entityId) return;
    const result = rosterIcs(school, placements, view, entityId);
    if (!result.ok) setError(result.error);
    else downloadText(`${fileSlug(`rooster ${entityName}`)}.ics`, result.ics, "text/calendar;charset=utf-8");
  }

  // Vastgezette lessen (met hun blok) die een regel breken: in één keer losmaken, dan kan Opnieuw berekenen ze verplaatsen.
  const conflictPinned = useMemo(() => {
    if (!placements) return [];
    const out = new Map<string, Placement>();
    for (const p of conflictAt.values()) {
      if (!pins.has(pinKey(p))) continue;
      for (const q of blockOf(rules, placements, p)) out.set(pinKey(q), q);
    }
    return [...out.values()];
  }, [conflictAt, pins, placements, rules]);

  function loosenConflicts() {
    setPins((current) => {
      const next = new Map(current);
      for (const p of conflictPinned) next.delete(pinKey(p));
      return next;
    });
  }

  /** Duidt de les aan die bij een overtreden regel hoort: in het rooster van haar klas, of hoe je nu kijkt als ze daar staat. */
  function showConflict(message: string) {
    const p = conflictAt.get(message);
    const lesson = p && school.lessons.find((l) => l.id === p.lesson_id);
    if (!p || !lesson) return;
    const here =
      (view === "klas" && lesson.class_ids.includes(entityId)) ||
      (view === "leerkracht" && lesson.teacher_ids.includes(entityId)) ||
      (view === "lokaal" && p.room_id === entityId);
    if (!here) {
      setView("klas");
      setEntityId(lesson.class_ids[0]);
    }
    setTab("rooster");
    setSelected(p);
    setMoving(false);
    setHoverSlot(null);
    // De les in beeld brengen en de focus erop zetten, zodat Verplaatsen meteen kan.
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(`button[data-lesson][aria-pressed=true]`);
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
      el?.focus({ preventScroll: true });
    });
  }

  function openEntity(v: ViewKind, id: string) {
    setView(v);
    setEntityId(id);
    setTab("rooster");
    clearSelection();
  }

  function openSchedule(s: SavedSchedule) {
    showLessons(s.placements);
    setSolution(null);
    setChanges(null);
    setHistory([]);
    setFuture([]);
    clearSelection();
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
      if (result.ok) {
        const stored = storedVersion(school, result.data);
        setSavedSchool(stored);
        setSchool((current) => (current === school ? stored : current));
        setDataVersion(result.version ?? dataVersion + 1);
        router.refresh();
      } else if (result.stale) await mergeRemote(true);
      else setError(result.error);
    });
  }

  // Samen aan de gegevens werken: haalt de versie op die een collega bewaarde en voegt ze samen met
  // wat hier op het scherm staat. Botsingen (allebei hetzelfde gewijzigd) gaan naar een venster.
  const schoolRef = useRef(school);
  const savedRef = useRef(savedSchool);
  useEffect(() => {
    schoolRef.current = school;
    savedRef.current = savedSchool;
  }, [school, savedSchool]);
  const remote = useDataStatus(saved && canEdit ? saved.organizationId : null, dirty);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [mergeState, setMergeState] = useState<{
    base: SchoolData;
    mine: SchoolData;
    theirs: SchoolData;
    version: number;
    by: string | null;
    // Zelf bewaard in een ander tabblad.
    self: boolean;
    conflicts: MergeConflict[];
    preview: SchoolData;
    save: boolean;
  } | null>(null);

  // De versie zoals de server ze bewaarde; dezelfde als op het scherm als er niets aan veranderde.
  const storedVersion = (shown: School, stored: SchoolData | undefined): School =>
    !stored || sameValue(split(shown), stored) ? shown : { name: shown.name, ...stored };

  const split = (s: School): SchoolData => {
    const { name: _n, ...data } = s;
    void _n;
    return data;
  };

  async function mergeRemote(save: boolean, attempt = 0): Promise<void> {
    if (!saved) return;
    const r = await loadSchoolData(saved.organizationId);
    if (!r.ok || !r.data || r.version === undefined) {
      setError(!r.ok ? r.error : "De gegevens konden niet opgehaald worden.");
      return;
    }
    const base = split(savedRef.current);
    const mine = split(schoolRef.current);
    const result = mergeSchoolData(base, mine, r.data);
    if (result.conflicts.length > 0) {
      setMergeState({ base, mine, theirs: r.data, version: r.version, by: r.by ?? null, self: !!r.byMe, conflicts: result.conflicts, preview: result.data, save });
      return;
    }
    await applyMerge(result.data, result.repairs, r.data, r.version, source(r.by ?? null, !!r.byMe), save, attempt);
  }

  // Van wie de andere wijzigingen komen, voor de meldingen.
  const source = (by: string | null, self: boolean) => (self ? "je andere tabblad" : `de wijzigingen van ${by ?? "een collega"}`);

  async function applyMerge(merged: SchoolData, repairs: string[], theirs: SchoolData, version: number, from: string, save: boolean, attempt = 0) {
    if (!saved) return;
    const name = schoolRef.current.name;
    const nextSaved: School = { name, ...theirs };
    const nothingOfMine = sameValue(merged, theirs);
    const nextSchool: School = nothingOfMine ? nextSaved : { name, ...merged };
    setSavedSchool(nextSaved);
    setSchool(nextSchool);
    savedRef.current = nextSaved;
    schoolRef.current = nextSchool;
    setDataVersion(version);
    const extra = repairs.length > 0 ? ` Rechtgezet: ${repairs.join(", ")}.` : "";
    setSyncNotice(`Samengevoegd met ${from}.${extra}`);
    if (!save || nothingOfMine) {
      router.refresh();
      return;
    }
    const result = await saveSchoolData(saved.organizationId, merged, version);
    if (result.ok) {
      const stored = storedVersion(nextSchool, result.data);
      setSavedSchool(stored);
      setSchool((current) => (current === nextSchool ? stored : current));
      savedRef.current = stored;
      setDataVersion(result.version ?? version + 1);
      setSyncNotice(`Bewaard en samengevoegd met ${from}.${extra}`);
      router.refresh();
    } else if (result.stale && attempt < 2) await mergeRemote(true, attempt + 1);
    else setError(result.error);
  }

  function resolveMerge(theirsFor: Set<string>) {
    const m = mergeState;
    if (!m) return;
    setMergeState(null);
    startSaving(async () => {
      const result = mergeSchoolData(m.base, m.mine, m.theirs, theirsFor);
      await applyMerge(result.data, result.repairs, m.theirs, m.version, source(m.by, m.self), m.save);
    });
  }

  // Niets gewijzigd en een collega bewaarde: meteen bijwerken. Met eigen wijzigingen voegt Roostr
  // samen bij het bewaren (of met "Nu samenvoegen").
  const versionRef = useRef(dataVersion);
  useEffect(() => {
    versionRef.current = dataVersion;
  }, [dataVersion]);
  const pulling = useRef(false);
  const syncOrg = saved?.organizationId ?? null;
  useEffect(() => {
    if (!syncOrg || !remote || dirty || saving || mergeState || pulling.current || remote.version <= dataVersion) return;
    pulling.current = true;
    void (async () => {
      try {
        const r = await loadSchoolData(syncOrg);
        if (!r.ok || !r.data || r.version === undefined || r.version <= versionRef.current) return;
        // Intussen zelf iets gewijzigd: dan niet overschrijven.
        if (schoolRef.current !== savedRef.current) return;
        const before = split(savedRef.current);
        const next: School = { name: schoolRef.current.name, ...r.data };
        setSchool(next);
        setSavedSchool(next);
        schoolRef.current = next;
        savedRef.current = next;
        versionRef.current = r.version;
        setDataVersion(r.version);
        const changes = dataChanges(before, r.data);
        if (!remote.byMe && changes.length > 0) {
          setSyncNotice(`Bijgewerkt met de wijzigingen van ${r.by ?? "een collega"} (${r.at ? timeOf(r.at) : ""}): ${changes.join(", ")}.`);
        }
        router.refresh();
      } finally {
        pulling.current = false;
      }
    })();
  }, [remote, dirty, saving, mergeState, dataVersion, syncOrg, router]);

  function sendWishes(value: { unavailable: Slot[]; wishes: School["teachers"][number]["wishes"]; note: string }) {
    if (!saved) return;
    startSaving(async () => {
      setWishError(null);
      const result = await submitWishes(saved.organizationId, value);
      if (!result.ok) setWishError(result.error);
      else {
        setWishesOpen(null);
        router.refresh();
      }
    });
  }

  function decideWishes(request: OpenWishRequest, accept: boolean) {
    if (!saved) return;
    startSaving(async () => {
      setWishError(null);
      const result = await handleWishRequest(saved.organizationId, request.id, accept, dataVersion);
      if (!result.ok) setWishError(result.error);
      else {
        if (result.data && result.version) {
          // De gegevens zijn op de server aangepast: het scherm gaat verder met die versie.
          const next = { name: school.name, ...result.data };
          setSchool(next);
          setSavedSchool(next);
          setDataVersion(result.version);
        }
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

  function plan(id: string, validFrom: string) {
    if (!saved) return;
    startSaving(async () => {
      setError(null);
      const result = await planSchedule(saved.organizationId, id, validFrom);
      if (!result.ok) setError(result.error);
      else router.refresh();
    });
  }

  function unplan(id: string) {
    if (!saved) return;
    startSaving(async () => {
      const result = await unplanSchedule(saved.organizationId, id);
      if (!result.ok) setError(result.error);
      else router.refresh();
    });
  }

  /** Voert een stap van de goedkeuring uit en haalt daarna de nieuwe toestand op. */
  function approvalStep(run: (organizationId: string) => Promise<{ ok: true } | { ok: false; error: string }>) {
    if (!saved) return;
    setError(null);
    startSaving(async () => {
      const result = await run(saved.organizationId);
      if (!result.ok) setError(result.error);
      router.refresh();
    });
  }

  function gotoAbout(about: CommentAbout) {
    setTab("rooster");
    setView(about.view);
    setEntityId(about.id);
    // Bij een opmerking over één les: die les aanduiden in het rooster.
    const lesson = about.lesson;
    setSelected((lesson && placements?.find((p) => pinKey(p) === pinKey(lesson))) || null);
    setMoving(false);
    setHoverSlot(null);
  }

  /** "Wiskunde (1A), maandag het 2de uur": één les in woorden, of null als de lesopdracht niet meer bestaat. */
  function lessonName(at: { lesson_id: string; day: number; period: number }): string | null {
    const lesson = school.lessons.find((l) => l.id === at.lesson_id);
    return lesson ? `${lessonLabel(school, lesson)}, ${slotName(school.grid, at.day, at.period)}` : null;
  }

  function aboutName(about: CommentAbout): string | null {
    const list = about.view === "klas" ? school.classes : about.view === "leerkracht" ? school.teachers : school.rooms;
    const name = list.find((item) => item.id === about.id)?.name ?? null;
    return (about.lesson && lessonName(about.lesson)) || name;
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

  const entityName = entities.find((e) => e.id === entityId)?.name ?? "";
  // Alle lessen van de klas, leerkracht of het lokaal op het scherm, om in één keer vast te zetten.
  const shownPlacements = placements && entityId ? placementsOfEntity(school, placements, view, entityId) : [];
  const shownPinState = pinState(shownPlacements, (p) => pins.has(pinKey(p)));
  const toggleShownPins = () =>
    setPins((current) => {
      const next = new Map(current);
      for (const p of shownPlacements) {
        if (shownPinState === "alle") next.delete(pinKey(p));
        else next.set(pinKey(p), toPin(p));
      }
      return next;
    });
  const waiting = saved?.schedules.filter((s) => s.status === "ter_goedkeuring") ?? [];
  const isEmpty = school.lessons.length === 0;

  // De gids "Aan de slag": voor wie het rooster maakt, tot er een rooster gepubliceerd is.
  const [guideHidden, setGuideHidden] = useGuideHidden(saved?.organizationId ?? "demo");
  const myChanges = saved?.myChanges ?? null;
  const [changesSeen, setChangesSeen] = useGuideHidden(saved?.organizationId ?? "demo", `wijzigingen-${myChanges?.publishedId ?? "geen"}`);
  const guide =
    saved && canGenerate
      ? guideSteps({
          lessons: school.lessons.length,
          rooms: school.rooms.length,
          classes: school.classes.length,
          dirty,
          issues: checkIssues ? checkIssues.length : null,
          hasRoster: placements !== null,
          conflicts: conflicts.length,
          savedVersions: saved.schedules.length,
          published: saved.schedules.some((s) => s.status === "gepubliceerd"),
          requireApproval: saved.requireApproval,
        })
      : null;
  const guideOpen = guide !== null && currentStep(guide) !== null;
  const [nextHidden, setNextHidden] = useGuideHidden(saved?.organizationId ?? "demo", "volgende");
  const next =
    saved?.next && canGenerate && !guideOpen
      ? nextSteps({ ...saved.next, hasCareStaff: school.teachers.some((t) => t.role === "therapeut" || t.role === "begeleider"), hasStageHint: stageHint(school) })
      : null;
  const tabs: Tab[] = canSeeQuality ? ["rooster", "kwaliteit", "gegevens", "plattegrond"] : ["rooster", "gegevens", "plattegrond"];

  // Buiten de lessen: begeleiding in de cellen, toezichten onder het rooster van een leerkracht.
  const outside = view === "leerkracht" && entityId && saved?.outside && placements ? saved.outside : null;
  const careExtras = new Map<string, string[]>();
  if (outside) {
    for (const { item, slot } of careOf(outside.care, entityId)) {
      const key = `${slot.day}-${slot.period}`;
      careExtras.set(key, [...(careExtras.get(key) ?? []), `Begeleiding ${item.label}`]);
    }
  }
  // In het rooster van een lokaal: de begeleiding die er elke week doorgaat (bv. kine), met de begeleider.
  if (outside && view === "lokaal") {
    for (const c of careRoomSlots(outside.care).filter((c) => c.roomId === entityId)) {
      const key = `${c.day}-${c.period}`;
      const staff = school.teachers.find((t) => t.id === c.staffId)?.name;
      careExtras.set(key, [...(careExtras.get(key) ?? []), staff ? `Begeleiding (${staff})` : "Begeleiding"]);
    }
  }
  if (view === "leerkracht" && entityId && placements) {
    for (const { meeting, slot } of meetingsOf(saved?.meetings ?? null, entityId)) {
      const key = `${slot.day}-${slot.period}`;
      careExtras.set(key, [...(careExtras.get(key) ?? []), meeting.name]);
    }
  }
  const myDutyList = outside ? dutiesOf(outside.duties, entityId) : [];
  const dutyPost = (id: string) => outside?.duties.posts.find((p) => p.id === id)?.name ?? "";

  const selectedLesson = selected ? school.lessons.find((l) => l.id === selected.lesson_id) : undefined;
  const selectedText =
    selected && selectedLesson
      ? `${selectedLesson.subject} voor ${selectedLesson.class_ids
          .map((id) => school.classes.find((c) => c.id === id)?.name ?? id)
          .join(" + ")}, ${
          moveWhole
            ? `${school.grid.days[selected.day].toLowerCase()} het ${ordinal(block[0].period + 1)} tot en met het ${ordinal(block.at(-1)!.period + 1)} uur`
            : slotName(school.grid, selected.day, selected.period)
        } in ${
          school.rooms.find((r) => r.id === selected.room_id)?.name ?? "een lokaal"
        }`
      : null;

  return (
    <>
    <div className={`flex min-h-screen flex-col print:hidden ${assistantOpen ? "lg:pr-[25rem]" : ""}`}>
      {topBar ?? <DemoBar schoolName={school.name} />}
      <main id="inhoud" className="flex flex-1 flex-col">

      <div className="flex flex-wrap items-center gap-3 px-6 pt-5">
        <nav className="flex max-w-full gap-1 overflow-x-auto rounded-lg bg-paper p-1" aria-label="Onderdelen">
          {tabs.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setDataFocus(null);
                setTab(t);
              }}
              aria-current={tab === t ? "page" : undefined}
              className={`shrink-0 rounded-md px-3 py-1.5 text-sm font-medium transition-colors sm:px-4 ${
                tab === t ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"
              }`}
            >
              {tabLabels[t]}
            </button>
          ))}
        </nav>
        {saved && canGenerate && (
          <button
            type="button"
            onClick={() => setAssistantOpen((o) => !o)}
            aria-expanded={assistantOpen}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
              assistantOpen ? "bg-ink text-paper" : "bg-paper text-ink shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-mist"
            }`}
          >
            Vraag het de assistent
            {!saved.assistantEnabled && (
              <span
                className={`ml-2 rounded-full px-2 py-0.5 text-xs font-semibold ${assistantOpen ? "bg-marker text-ink" : "bg-warn-bg text-ink"}`}
                data-assistant-soon
              >
                Binnenkort
              </span>
            )}
          </button>
        )}
        {guideOpen && guideHidden && (
          <button
            type="button"
            onClick={() => setGuideHidden(false)}
            className="text-sm text-ink-soft underline underline-offset-2 hover:text-ink"
          >
            Aan de slag
          </button>
        )}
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
          <div className="ml-auto flex flex-wrap items-center gap-4">
            {placements && (
              <label className="flex items-center gap-2 text-sm" title="Roostr laat het huidige rooster zo veel mogelijk staan en verschuift alleen wat nodig is.">
                <input type="checkbox" checked={keepStable} onChange={(e) => setKeepStable(e.target.checked)} className="h-4 w-4 accent-ink" />
                Zo weinig mogelijk wijzigen
              </label>
            )}
            {saved && !busy && (
              <label className="flex items-center gap-2 text-sm">
                <span className="text-ink-soft">Rekentijd</span>
                <select
                  value={depth}
                  onChange={(e) => setDepth(e.target.value as Thoroughness)}
                  title="Vindt Roostr eerder het beste rooster, dan stopt het vanzelf."
                  className="rounded-md bg-paper px-2 py-1.5 text-sm shadow-[inset_0_0_0_1px_var(--color-rule)]"
                >
                  {(Object.keys(thoroughness) as Thoroughness[]).map((k) => (
                    <option key={k} value={k}>
                      {thoroughness[k].label} ({thoroughness[k].hint})
                    </option>
                  ))}
                </select>
              </label>
            )}
            {busy && saved && (
              <div className="flex items-center gap-3 text-sm" data-progress={progress?.state ?? "start"}>
                <span className="text-ink-soft" aria-live="polite">
                  {progressText(progress, stopping, elapsed)}
                </span>
                <button
                  type="button"
                  onClick={stopSolving}
                  disabled={stopping}
                  className="rounded-lg bg-paper px-4 py-2 font-medium shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-mist disabled:opacity-60"
                >
                  {progress?.solutions ? "Stop en gebruik dit rooster" : "Stoppen"}
                </button>
              </div>
            )}
            {saved && !busy && (
              <button
                type="button"
                onClick={() => setRosterImportOpen(true)}
                title="Het rooster klaarzetten dat je in Untis of aSc Timetables maakte."
                className="text-sm font-medium underline underline-offset-2"
              >
                Rooster overnemen
              </button>
            )}
            {!busy && (
              <button
                type="button"
                onClick={() => setVariantsOpen(true)}
                title="Drie roosters met een andere nadruk laten berekenen en ze naast elkaar leggen."
                className="rounded-lg bg-paper px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-mist"
              >
                Varianten vergelijken
              </button>
            )}
            {busy && !saved && elapsed >= 20 + WAKING_AFTER_S && (
              <span className="text-sm text-ink-soft" aria-live="polite" data-waking>
                {wakingText}
              </span>
            )}
            <button
              type="button"
              onClick={() => void generate()}
              disabled={busy}
              className="rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper transition-colors hover:bg-ink-deep disabled:cursor-wait disabled:opacity-80"
            >
              {busy ? `Bezig met puzzelen… ${elapsed}s` : placements ? "Opnieuw berekenen" : "Rooster maken"}
            </button>
          </div>
        )}
      </div>

      {saved?.canApprove && waiting.length > 0 && (
        <div className="mx-6 mt-4 flex flex-wrap items-center gap-3 rounded-lg bg-marker/40 px-4 py-2.5 text-sm" data-approval-requests={waiting.length}>
          <span>
            {waiting.length === 1
              ? `Het rooster "${waiting[0].name}" wacht op je goedkeuring.`
              : `${waiting.length} roosters wachten op je goedkeuring.`}
          </span>
          {currentId !== waiting[0].id && (
            <button
              type="button"
              onClick={() => {
                setTab("rooster");
                openSchedule(waiting[0]);
              }}
              className="font-medium underline underline-offset-2"
            >
              Bekijken
            </button>
          )}
        </div>
      )}

      {saved && canEdit && (
        <SyncBanner
          status={remote}
          dataVersion={dataVersion}
          dirty={dirty}
          busy={saving}
          notice={syncNotice}
          onMerge={() => startSaving(() => mergeRemote(false))}
          onDismiss={() => setSyncNotice(null)}
        />
      )}
      {mergeState && (
        <MergeDialog
          conflicts={mergeState.conflicts}
          data={mergeState.preview}
          by={mergeState.by}
          self={mergeState.self}
          busy={saving}
          save={mergeState.save}
          onResolve={resolveMerge}
          onCancel={() => setMergeState(null)}
        />
      )}

      {guide && guideOpen && !guideHidden && (
        <GuidePanel
          steps={guide}
          tab={tab}
          onGo={(t) => {
            setDataFocus(null);
            setTab(t);
          }}
          onHide={() => setGuideHidden(true)}
        />
      )}
      {myChanges && !changesSeen && <MyChangesPanel items={myChanges.items} since={myChanges.since} from={myChanges.from ?? null} onHide={() => setChangesSeen(true)} />}
      {saved && next && !nextHidden && <NextStepsPanel steps={next} organizationId={saved.organizationId} onHide={() => setNextHidden(true)} />}

      {canEdit && saved && saved.wishRequests.length > 0 && (
        <div className="mx-6 mt-4 flex flex-wrap items-center gap-3 rounded-lg bg-marker/40 px-4 py-2.5 text-sm" data-wish-requests={saved.wishRequests.length}>
          <span>
            {saved.wishRequests.length === 1
              ? "1 leerkracht heeft wensen doorgegeven."
              : `${saved.wishRequests.length} leerkrachten hebben wensen doorgegeven.`}
          </span>
          <button
            type="button"
            onClick={() => {
              setWishError(null);
              setWishesOpen("alle");
            }}
            className="font-medium underline underline-offset-2"
          >
            Bekijken
          </button>
        </div>
      )}

      {rosterImportOpen && (
        <RosterImportDialog school={school} replaces={placements !== null} onAdopt={adoptImported} onClose={() => setRosterImportOpen(false)} />
      )}
      {variantsOpen && (
        <VariantsDialog
          school={school}
          seconds={saved ? thoroughness[depth].seconds : 20}
          run={runVariant}
          onUse={(result) => {
            setVariantsOpen(false);
            setError(null);
            setTab("rooster");
            adopt(result, null);
          }}
          onClose={() => setVariantsOpen(false)}
        />
      )}

      {wishCall && (
        <div className="mx-6 mt-4 flex flex-wrap items-center gap-3 rounded-lg bg-marker/40 px-4 py-2.5 text-sm" data-wish-call>
          <span>{wishCall}</span>
          <button
            type="button"
            onClick={() => {
              setWishError(null);
              setWishesOpen("mijn");
            }}
            className="font-medium underline underline-offset-2"
          >
            Mijn wensen doorgeven
          </button>
        </div>
      )}

      {wishesOpen === "mijn" && myTeacher && (
        <MyWishesDialog
          // Opnieuw beginnen zodra er een nieuwere stand van de eigen wensen is.
          key={`${saved?.myRequest?.createdAt ?? "geen"}-${saved?.myRequest?.status ?? ""}`}
          grid={savedSchool.grid}
          teacher={myTeacher}
          request={saved?.myRequest ?? null}
          period={wishPeriodForTeacher(wishPeriod, wishToday)}
          closed={wishPeriodRefusal(wishPeriod, wishToday) !== null}
          busy={saving}
          error={wishError}
          onSubmit={sendWishes}
          onClose={() => setWishesOpen(null)}
        />
      )}
      {wishesOpen === "alle" && saved && (
        <WishRequestsDialog
          grid={savedSchool.grid}
          teachers={savedSchool.teachers}
          requests={saved.wishRequests}
          period={wishPeriodForPlanner(wishPeriod, wishToday)}
          settingsHref={`/scholen/${saved.organizationId}/team#wensen`}
          busy={saving}
          error={wishError}
          dirty={dirty}
          onHandle={decideWishes}
          onClose={() => setWishesOpen(null)}
        />
      )}

      {tab === "rooster" ? (
        <div
          className={`grid flex-1 grid-cols-1 gap-6 p-6 lg:grid-cols-[13rem_1fr] ${
            // Met de assistent open is er minder breedte: de zijkolom schuift dan onder het rooster.
            assistantOpen ? "min-[1800px]:grid-cols-[13rem_1fr_18rem]" : "xl:grid-cols-[13rem_1fr_18rem]"
          }`}
        >
          <aside className="flex flex-col gap-4">
            {myTeacherId && (
              <div className="flex flex-col gap-1 border-b border-rule pb-4">
                <button
                  type="button"
                  onClick={() => openEntity("leerkracht", myTeacherId)}
                  aria-pressed={view === "leerkracht" && entityId === myTeacherId}
                  className={`rounded-md px-3 py-1.5 text-left text-sm font-semibold ${
                    view === "leerkracht" && entityId === myTeacherId ? "bg-ink text-paper" : "bg-paper hover:bg-mist"
                  }`}
                >
                  Mijn rooster
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWishError(null);
                    setWishesOpen("mijn");
                  }}
                  className="rounded-md px-3 py-1.5 text-left text-sm font-medium underline decoration-rule underline-offset-4 hover:bg-paper"
                >
                  Mijn wensen doorgeven
                </button>
                {saved && (
                  <Link
                    href={`/scholen/${saved.organizationId}/vervangingen`}
                    className="rounded-md px-3 py-1.5 text-sm font-medium underline decoration-rule underline-offset-4 hover:bg-paper"
                    data-my-substitutions={saved.mySubstitutions ?? 0}
                  >
                    {saved.mySubstitutions
                      ? `Mijn vervangingen (${saved.mySubstitutions})`
                      : "Mijn vervangingen"}
                  </Link>
                )}
                {saved && (
                  <Link
                    href={`/scholen/${saved.organizationId}/toezichten`}
                    className="rounded-md px-3 py-1.5 text-sm font-medium underline decoration-rule underline-offset-4 hover:bg-paper"
                    data-my-duties={saved.myDuties ?? 0}
                  >
                    {saved.myDuties ? `Mijn toezichten (${saved.myDuties})` : "Mijn toezichten"}
                  </Link>
                )}
                {saved && !!saved.myCare && (
                  <Link
                    href={`/scholen/${saved.organizationId}/begeleiding`}
                    className="rounded-md px-3 py-1.5 text-sm font-medium underline decoration-rule underline-offset-4 hover:bg-paper"
                    data-my-care={saved.myCare}
                  >
                    Mijn begeleidingen ({saved.myCare})
                  </Link>
                )}
              </div>
            )}
            {/* Onder elkaar naast het rooster; op een smal scherm naast elkaar erboven. */}
            <div className="flex gap-1 lg:flex-col" role="tablist" aria-label="Rooster bekijken per">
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
                    setHoverSlot(null);
                  }}
                  className={`flex-1 rounded-md px-3 py-1.5 text-center text-sm font-semibold lg:flex-none lg:text-left ${
                    view === v ? "bg-ink text-paper" : "text-ink-soft hover:bg-paper"
                  }`}
                >
                  {viewLabels[v]}
                </button>
              ))}
            </div>
            {/* Op een smal scherm een keuzelijst, zodat het rooster niet onder een lange lijst verdwijnt. */}
            <select
              value={entityId}
              onChange={(e) => setEntityId(e.target.value)}
              aria-label={`Kies uit ${viewLabels[view].toLowerCase()}`}
              className="rounded-lg bg-paper px-3 py-2 text-sm font-semibold shadow-[inset_0_0_0_1px_var(--color-rule)] lg:hidden"
            >
              {entities.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                  {view !== "lokaal" ? ` (${hoursFor(e.id)} u)` : ""}
                </option>
              ))}
            </select>
            <ul className="hidden flex-col border-t border-rule pt-3 lg:flex" aria-label={viewLabels[view]}>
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
            <div className="mb-5 flex flex-wrap items-center gap-3">
              <h1 className="mr-auto text-2xl font-semibold tracking-tight">{entityName || school.name}</h1>
              {placements && abWeeks && (
                <div role="group" aria-label="Week" className="flex rounded-md border border-rule p-0.5 text-sm" data-week-filter>
                  {([null, "A", "B"] as const).map((w) => (
                    <button
                      key={w ?? "beide"}
                      type="button"
                      aria-pressed={weekFilter === w}
                      onClick={() => setWeekFilter(w)}
                      className={`rounded px-2.5 py-1 font-medium ${weekFilter === w ? "bg-ink text-paper" : "hover:bg-mist"}`}
                    >
                      {w ? `Week ${w}` : "Beide weken"}
                      {w && w === currentWeek && <span className="font-normal opacity-80"> ({holidayWeek ? "na de vakantie" : "nu"})</span>}
                    </button>
                  ))}
                </div>
              )}
              {placements && (
                <>
                  <details ref={printMenu} className="relative">
                    <summary className="cursor-pointer list-none rounded-md border border-rule px-3 py-1.5 text-sm font-medium hover:bg-mist">
                      Afdrukken
                    </summary>
                    <div className="absolute right-0 z-10 mt-1 flex w-56 flex-col rounded-lg bg-paper p-1.5 shadow-[0_0_0_1px_var(--color-rule),0_8px_24px_rgba(0,25,94,0.15)]">
                      {entityId && (
                        <PrintOption onClick={() => print({ view, ids: [entityId] })}>Alleen {entityName}</PrintOption>
                      )}
                      <PrintOption onClick={() => print({ view: "klas", ids: school.classes.map((c) => c.id) })}>Alle klassen</PrintOption>
                      <PrintOption onClick={() => print({ view: "leerkracht", ids: school.teachers.map((t) => t.id) })}>
                        Alle leerkrachten
                      </PrintOption>
                      <PrintOption onClick={() => print({ view: "lokaal", ids: school.rooms.map((r) => r.id) })}>Alle lokalen</PrintOption>
                      <PrintOption onClick={() => print({ view: "leerkracht", ids: [], overview: true })}>Verzamelrooster leerkrachten</PrintOption>
                      <PrintOption onClick={() => print({ view: "klas", ids: [], overview: true })}>Verzamelrooster klassen</PrintOption>
                      <p className="px-2.5 pt-1.5 pb-1 text-xs leading-snug text-ink-soft">
                        Kies in het afdrukvenster “Opslaan als pdf” voor een pdf.
                      </p>
                    </div>
                  </details>
                  <details ref={excelMenu} className="relative">
                    <summary className="cursor-pointer list-none rounded-md border border-rule px-3 py-1.5 text-sm font-medium hover:bg-mist">
                      Exporteren
                    </summary>
                    <div className="absolute right-0 z-10 mt-1 flex w-64 flex-col rounded-lg bg-paper p-1.5 shadow-[0_0_0_1px_var(--color-rule),0_8px_24px_rgba(0,25,94,0.15)]">
                      <PrintOption onClick={exportExcel}>Excel-werkmap (.xlsx)</PrintOption>
                      <PrintOption onClick={exportCsv}>CSV-bestand</PrintOption>
                      <p className="px-2.5 pt-1.5 pb-1 text-xs leading-snug text-ink-soft">
                        De werkmap heeft een lijst van alle lessen en een weekrooster per klas, leerkracht en lokaal.
                      </p>
                      <PrintOption onClick={exportUntis}>Untis-bestanden (.zip)</PrintOption>
                      <p className="px-2.5 pt-1.5 pb-1 text-xs leading-snug text-ink-soft">
                        Om het rooster in te lezen in Smartschool, Informat of een ander programma dat het formaat van Untis kent.
                        De roostercodes van leerkrachten staan bij Gegevens.
                      </p>
                    </div>
                  </details>
                  {entityId && (
                    <button
                      type="button"
                      onClick={exportCalendar}
                      title={`Het rooster van ${entityName} als wekelijkse afspraken voor Outlook, Google Agenda of Apple Agenda.`}
                      className="rounded-md border border-rule px-3 py-1.5 text-sm font-medium hover:bg-mist"
                    >
                      Naar agenda
                    </button>
                  )}
                </>
              )}
              {holidayNote && (
                <p className="basis-full text-sm text-ink-soft" data-holiday-note>
                  {holidayNote}
                </p>
              )}
            </div>
            {canGenerate && placements && (
              <MoveBar
                selected={selectedText}
                pinned={!!selected && pinnedKeys.has(pinKey(selected))}
                moving={moving}
                block={block.length > 1 ? { size: block.length, whole: wholeBlock, onChange: setWholeBlock } : null}
                explain={shownSlot && hoverCheck ? { where: slotName(school.grid, shownSlot.day, shownSlot.period), check: hoverCheck } : null}
                canUndo={history.length > 0}
                canRedo={future.length > 0}
                onPin={() => selected && togglePin(moveWhole ? block : [selected])}
                onMove={() => {
                  setRefused(null);
                  setMoving(true);
                }}
                onCancel={() => (moving ? (setMoving(false), setHoverSlot(null)) : setSelected(null))}
                onUndo={undoMove}
                onRedo={redoMove}
                onForce={forceMove}
              />
            )}
            {!canGenerate && saved?.canApprove && placements && (
              <p className="mb-4 rounded-lg bg-mist px-4 py-2 text-sm print:hidden" aria-live="polite" data-comment-hint>
                {selectedText ? (
                  <>
                    <span className="font-semibold">{selectedText}.</span>{" "}
                    {currentId !== null ? "Schrijf bij Versies een opmerking bij deze les." : "Open een bewaarde versie om er een opmerking bij te schrijven."}
                  </>
                ) : (
                  <span className="text-ink-soft">Klik op een les om er een opmerking bij te schrijven.</span>
                )}
              </p>
            )}
            {narrow && (
              <div className="mb-4 flex gap-1 rounded-lg bg-mist p-1 print:hidden" role="group" aria-label="Welke dag" data-day-switch>
                {school.grid.days.map((day, i) => (
                  <button
                    key={day}
                    type="button"
                    aria-label={`${dayShort(school.grid.days, i)} (${day})`}
                    aria-pressed={onlyDay === i}
                    onClick={() => setDayChoice(i)}
                    className={`flex-1 rounded-md py-1.5 text-sm font-semibold ${onlyDay === i ? "bg-ink text-paper" : "text-ink-soft"}`}
                  >
                    {dayShort(school.grid.days, i)}
                  </button>
                ))}
                <button
                  type="button"
                  aria-pressed={onlyDay === null}
                  onClick={() => setDayChoice("week")}
                  className={`flex-1 rounded-md py-1.5 text-sm font-semibold ${onlyDay === null ? "bg-ink text-paper" : "text-ink-soft"}`}
                >
                  Week
                </button>
              </div>
            )}
            <div className="relative">
              <TimetableGrid
                school={school}
                view={view}
                entityId={entityId}
                placements={placements}
                onlyDay={onlyDay}
                week={abWeeks ? weekFilter : null}
                pinned={pinnedKeys}
                onSelect={
                  canGenerate
                    ? (p, dragging) => {
                        const same = !!selected && pinKey(selected) === pinKey(p);
                        // Nog eens klikken op de gekozen les laat ze weer los.
                        setSelected(same && !dragging ? null : p);
                        if (!same) setWholeBlock(true);
                        setMoving(dragging);
                        setRefused(null);
                        setHoverSlot(null);
                      }
                    : saved?.canApprove
                      ? // De directie verplaatst niets, maar kiest een les om er een opmerking bij te schrijven.
                        (p) => setSelected(!!selected && pinKey(selected) === pinKey(p) ? null : p)
                      : undefined
                }
                movable={canGenerate}
                noted={noted}
                moved={movedNow}
                selected={selected}
                selectedBlock={moveWhole ? block : undefined}
                targets={targets}
                onTarget={moveTo}
                onHoverTarget={setHoverSlot}
                generation={generation}
                animate={animate}
                extras={careExtras}
              />
              {myDutyList.length > 0 && (
                <p className="mt-4 text-sm" data-outside-duties={myDutyList.length}>
                  <span className="font-medium">Toezichten: </span>
                  {myDutyList
                    .map((a) => `${school.grid.days[a.day]} ${breakName(school.grid, a.after).toLowerCase()} (${dutyPost(a.postId)})`)
                    .join(", ")}
                </p>
              )}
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

          <div className={`flex flex-col gap-5 lg:col-span-2 ${assistantOpen ? "min-[1800px]:col-span-1" : "xl:col-span-1"}`}>
            {saved && (
              <VersionsPanel
                schedules={saved.schedules}
                currentId={currentId}
                dataVersion={dataVersion}
                hasUnsaved={placements !== null && currentId === null}
                canGenerate={saved.canGenerate}
                canPublish={saved.canPublish}
                canApprove={saved.canApprove}
                requireApproval={saved.requireApproval}
                about={
                  entityId && entityName
                    ? {
                        view,
                        id: entityId,
                        name: entityName,
                        // Een les kiezen kan alleen in een bewaarde versie: daar hoort de opmerking bij.
                        ...(selected && currentId !== null && lessonName(selected)
                          ? {
                              lesson: { lesson_id: selected.lesson_id, day: selected.day, period: selected.period },
                              lessonName: lessonName(selected)!,
                            }
                          : {}),
                      }
                    : null
                }
                aboutName={aboutName}
                onGoto={gotoAbout}
                onRequest={(id, note) => approvalStep((org) => requestApproval(org, id, note))}
                onWithdraw={(id) => approvalStep((org) => withdrawApproval(org, id))}
                onDecide={(id, approve, note) => approvalStep((org) => decideApproval(org, id, approve, note))}
                onComment={(id, body, about) => approvalStep((org) => addScheduleComment(org, id, body, about))}
                pending={saving}
                hasRoster={placements !== null}
                onOpen={openSchedule}
                onCompare={setCompareWith}
                onSave={save}
                onPublish={publish}
                onPlan={plan}
                onUnplan={unplan}
                today={saved.today}
                onDelete={remove}
              />
            )}
            {canGenerate && (
              <SolvePanel
                solution={solution}
                score={score}
                conflicts={conflicts}
                conflictShown={new Set(conflictAt.keys())}
                onShowConflict={showConflict}
                conflictPinned={conflictPinned.length}
                onLoosenConflicts={loosenConflicts}
                changes={changes}
                movedShown={!!movedNow && movedNow.size > 0}
                onShowQuality={() => setTab("kwaliteit")}
                checkIssues={checkIssues}
                error={error}
                pinCount={pins.size}
                onClearPins={() => setPins(new Map())}
                shown={shownPlacements.length > 0 ? { label: entityName, state: shownPinState, toggle: toggleShownPins } : null}
                solveOnly={
                  shownPlacements.length > 0 && shownPinState !== "alle"
                    ? { label: entityName, busy, run: () => void generate(depth, shownPlacements) }
                    : null
                }
                hasPlacements={placements !== null}
                school={school}
                retryLonger={
                  saved && longer && !busy
                    ? { label: `Opnieuw, ${thoroughness[longer].label.toLowerCase()} (${thoroughness[longer].hint})`, run: () => void generate(longer) }
                    : undefined
                }
                onShowRule={
                  canEdit
                    ? (target, rule) => {
                        setDataFocus({ ...target, open: rule.code === "regel_beschikbaarheid" || rule.code === "regel_lokaal_dicht" });
                        setTab("gegevens");
                      }
                    : undefined
                }
                isPinned={(lessonId, slot) => pins.has(pinKey({ lesson_id: lessonId, ...slot }))}
                onUnpin={(lessonId, slot) =>
                  setPins((current) => {
                    const next = new Map(current);
                    next.delete(pinKey({ lesson_id: lessonId, ...slot }));
                    return next;
                  })
                }
              />
            )}
            {!canGenerate && error && (
              <div role="alert" className="rounded-lg bg-alarm-bg px-4 py-3 text-sm text-alarm">
                {error}
              </div>
            )}
          </div>
        </div>
      ) : tab === "plattegrond" ? (
        <SitePlanView school={school} placements={placements} canEdit={canEdit} update={update} onOpenRoom={(id) => openEntity("lokaal", id)} />
      ) : tab === "kwaliteit" ? (
        <QualityView report={report} conflicts={conflicts} own={ownWeights(school)} onOpen={openEntity} />
      ) : canEdit ? (
        <>
          {error && (
            <p role="alert" className="mx-6 mt-5 rounded-lg bg-alarm-bg px-4 py-3 text-sm text-alarm">
              {error}
            </p>
          )}
          {saved && (
            <p className="mx-6 mt-5 text-sm print:hidden">
              <Link href={`/scholen/${saved.organizationId}/gegevens/geschiedenis`} className="font-medium underline underline-offset-2">
                Vorige versies van de gegevens
              </Link>{" "}
              <span className="text-ink-soft">bekijken of terugzetten.</span>
              {saved.canPublish && (
                <>
                  {" "}
                  <Link href={`/scholen/${saved.organizationId}/lesverdeling`} className="ml-4 font-medium underline underline-offset-2">
                    Lesverdeling
                  </Link>{" "}
                  <span className="text-ink-soft">per leerkracht en per klas, om af te drukken.</span>
                </>
              )}
            </p>
          )}
          <DataEditor data={school} update={update} issues={dirty ? null : checkIssues} focus={dataFocus} />
        </>
      ) : (
        <DataView school={school} issues={checkIssues} />
      )}
      </main>
      <PoweredBy />
      {saved && canGenerate && (
        <AssistantPanel
          open={assistantOpen}
          onClose={() => setAssistantOpen(false)}
          enabled={saved.assistantEnabled}
          organizationId={saved.organizationId}
          school={school}
          placements={placements}
          pins={[...pins.values()]}
          lastIssues={solution?.status === "onmogelijk" ? solution.issues : null}
          onApply={applyProposal}
        />
      )}
    </div>
    {compareWith && placements && (
      <CompareDialog
        otherName={compareWith.name}
        comparison={compareSchedules(school, compareWith.placements, placements)}
        onClose={() => setCompareWith(null)}
      />
    )}
    {printScope && placements && <PrintSheets school={school} placements={placements} scope={printScope} logo={saved?.logo} />}
    </>
  );
}

function PrintOption({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-mist">
      {children}
    </button>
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
