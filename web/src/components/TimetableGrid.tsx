"use client";

import { usesCampuses } from "@/lib/campuses";
import { lunchPeriods } from "@/lib/lunch";
import { ordinal, type MoveCheck } from "@/lib/schedule-check";
import type { Lesson, Placement, Room, School, SchoolClass, Slot, Teacher } from "@/lib/types";
import { shortName, subjectTone } from "@/lib/subjects";
import { inWeek, type Week } from "@/lib/weeks";

export type ViewKind = "klas" | "leerkracht" | "lokaal";

type Props = {
  school: School;
  view: ViewKind;
  entityId: string;
  placements: Placement[] | null;
  pinned: Set<string>;
  // Zonder deze functie is het rooster alleen-lezen.
  onSelect?: (p: Placement, dragging: boolean) => void;
  selected?: Placement | null;
  // De andere lesuren van het blok dat mee verplaatst.
  selectedBlock?: Placement[];
  // Mag je een les verslepen? Zonder dit kan je ze alleen aanklikken (bv. om er een opmerking bij te schrijven).
  movable?: boolean;
  // Hoeveel opmerkingen er bij een les staan, per sleutel (les@dag-uur).
  noted?: Map<string, number>;
  // Na opnieuw berekenen: de lesuren die verschoven zijn (sleutels zoals pinKey).
  moved?: Set<string>;
  // Tijdens het verplaatsen: per slot ("dag-uur") of de gekozen les daarheen kan.
  targets?: Map<string, MoveCheck> | null;
  onTarget?: (slot: Slot) => void;
  onHoverTarget?: (slot: Slot | null) => void;
  // Een nieuwe sleutel na elke berekening laat de lessen één keer opkomen.
  generation: number;
  // Alleen direct na een berekening komen de lessen animerend op.
  animate: boolean;
  // Lagere rijen, voor op papier.
  compact?: boolean;
  // Alleen de lessen van deze week (en die van elke week). Zonder: beide weken, met A of B op de les.
  week?: Week | null;
  // Alleen deze dag tonen (op een smal scherm); zonder: de hele week.
  onlyDay?: number | null;
  // Wat er buiten de lessen op een lesuur staat (bv. begeleiding van een leerling), per "dag-lesuur".
  extras?: Map<string, string[]>;
};

export const pinKey = (p: { lesson_id: string; day: number; period: number }) => `${p.lesson_id}@${p.day}-${p.period}`;

// Wat een schermlezer zegt bij een leeg lesuur tijdens het verplaatsen.
const targetText: Record<MoveCheck["kind"], string> = {
  goed: "kan hier",
  minder: "kan hier, maar het rooster wordt minder goed",
  kan_niet: "kan hier niet",
};

const targetStyle: Record<MoveCheck["kind"], string> = {
  goed: "target-goed",
  minder: "target-minder",
  kan_niet: "target-kan-niet",
};

export function TimetableGrid({
  school,
  view,
  entityId,
  placements,
  pinned,
  onSelect,
  selected,
  selectedBlock,
  movable = true,
  noted,
  moved,
  targets,
  onTarget,
  onHoverTarget,
  generation,
  animate,
  compact,
  week = null,
  onlyDay = null,
  extras,
}: Props) {
  const { grid } = school;
  const shownDays = onlyDay !== null && onlyDay < grid.days.length ? [onlyDay] : grid.days.map((_, day) => day);
  // Op papier heeft elke rij een vaste hoogte, zodat een blad altijd op één pagina past,
  // ook met veel lesuren of met keuzevakken die tegelijk staan.
  const rowHeight = compact ? "overflow-hidden" : "min-h-16";
  const rowStyle = compact ? { height: `${Math.min(4.25, 34 / grid.periods.length)}rem` } : undefined;
  const lessons = new Map(school.lessons.map((l) => [l.id, l]));
  const teachers = new Map(school.teachers.map((t) => [t.id, t]));
  const classes = new Map(school.classes.map((c) => [c.id, c]));
  const rooms = new Map(school.rooms.map((r) => [r.id, r]));
  // Met meer dan één campus staat de campus bij het lokaal, zodat je een verplaatsing ziet.
  const showCampus = usesCampuses(school);
  const closed = new Set(grid.closed.map((s) => `${s.day}-${s.period}`));
  const chosen = new Set([...(selected ? [selected] : []), ...(selectedBlock ?? [])].map(pinKey));
  const unavailable = new Set(
    (view === "leerkracht" ? (teachers.get(entityId)?.unavailable ?? []) : view === "klas" ? (classes.get(entityId)?.unavailable ?? []) : []).map(
      (s) => `${s.day}-${s.period}`,
    ),
  );
  const breaksAfter = new Set(grid.breaks_after ?? []);
  const lunchAfter = grid.lunch_after;

  const mine = (placements ?? []).filter((p) => {
    const lesson = lessons.get(p.lesson_id);
    if (!lesson || !inWeek(lesson, week)) return false;
    if (view === "klas") return lesson.class_ids.includes(entityId);
    if (view === "leerkracht") return lesson.teacher_ids.includes(entityId);
    return p.room_id === entityId;
  });
  const bySlot = new Map<string, Placement[]>();
  for (const p of mine) {
    const k = `${p.day}-${p.period}`;
    bySlot.set(k, [...(bySlot.get(k) ?? []), p]);
  }
  // Op een gedeeld lesuur staat de A-les altijd vóór de B-les.
  const weekRank = (p: Placement) => {
    const lessonWeek = lessons.get(p.lesson_id)?.week;
    return lessonWeek === "A" ? 1 : lessonWeek === "B" ? 2 : 0;
  };
  for (const list of bySlot.values()) list.sort((a, b) => weekRank(a) - weekRank(b));
  // Verspringende middagpauze: bij een klas of leerkracht staat ze op het eerste vrije lesuur van het venster.
  const lunchWindow = view === "lokaal" ? [] : lunchPeriods(grid);
  const lunchSlots = new Set(
    grid.days.flatMap((_, day) => {
      if (lunchWindow.length === 0) return [];
      const free = lunchWindow.find((period) => {
        const k = `${day}-${period}`;
        return !bySlot.has(k) && !closed.has(k) && !unavailable.has(k);
      });
      // Alleen op een dag met nog een les erna: wie daarvoor naar huis gaat, heeft geen pauze nodig op het rooster.
      return free === undefined || !mine.some((p) => p.day === day && p.period > free) ? [] : [`${day}-${free}`];
    }),
  );

  return (
    <div className={compact ? "" : "overflow-x-auto"}>
      <div
        role="grid"
        aria-label={shownDays.length === 1 ? "Dagrooster" : "Weekrooster"}
        className={`grid gap-px ${shownDays.length === 1 ? "" : "min-w-[38rem]"}`}
        style={{ gridTemplateColumns: `4.5rem repeat(${shownDays.length}, minmax(6.5rem, 1fr))` }}
      >
        <div role="row" className="contents">
          <div role="columnheader" aria-label="Lesuur" />
          {shownDays.map((day) => (
            <div key={day} role="columnheader" className="px-2 pb-3 text-sm font-semibold">
              {grid.days[day]}
            </div>
          ))}
        </div>

        {grid.periods.map((time, period) => (
          <PeriodRow
            key={time}
            period={period}
            time={time}
            breakAfter={breaksAfter.has(period)}
            lunchAfter={lunchAfter === period}
            days={shownDays.length}
          >
            {shownDays.map((day) => {
              const k = `${day}-${period}`;
              if (closed.has(k)) {
                return <div key={k} role="gridcell" aria-label="Geen les" className={`closed-slot ${rowHeight} rounded-md`} style={rowStyle} />;
              }
              const here = bySlot.get(k) ?? [];
              const check = targets?.get(k);
              const slot = { day, period };
              return (
                <div
                  key={k}
                  role="gridcell"
                  data-slot={k}
                  data-target={check?.kind}
                  className={`flex ${rowHeight} ${compact ? "flex-row" : "flex-col"} gap-px rounded-md ${
                    unavailable.has(k) ? "closed-slot" : "bg-paper"
                  } ${check ? `${targetStyle[check.kind]} cursor-pointer` : ""}`}
                  style={rowStyle}
                  onClick={check && onTarget ? () => onTarget(slot) : undefined}
                  onMouseEnter={check && onHoverTarget ? () => onHoverTarget(slot) : undefined}
                  // Een leeg lesuur is tijdens het verplaatsen ook met het toetsenbord te kiezen (Tab, dan Enter).
                  // Staat er al een les, dan is die les zelf de knop.
                  {...(check && onTarget && here.length === 0
                    ? {
                        tabIndex: 0,
                        "aria-label": `${grid.days[day]}, ${ordinal(period + 1)} lesuur: ${targetText[check.kind]}`,
                        onFocus: () => onHoverTarget?.(slot),
                        onKeyDown: (e: React.KeyboardEvent) => {
                          if (e.key !== "Enter" && e.key !== " ") return;
                          e.preventDefault();
                          onTarget(slot);
                        },
                      }
                    : {})}
                  onDragOver={
                    check
                      ? (e) => {
                          // Alleen waar de les kan staan, mag je ze loslaten.
                          if (check.kind !== "kan_niet") e.preventDefault();
                          onHoverTarget?.(slot);
                        }
                      : undefined
                  }
                  onDrop={
                    check && onTarget
                      ? (e) => {
                          e.preventDefault();
                          onTarget(slot);
                        }
                      : undefined
                  }
                >
                  {(extras?.get(k) ?? []).map((text) => (
                    <span key={text} data-extra={text} className="m-0.5 rounded border border-dashed border-ink-soft px-2 py-1 text-xs">
                      {text}
                    </span>
                  ))}
                  {lunchSlots.has(k) && (
                    <span className="m-auto text-xs text-ink-soft" data-lunch-slot>
                      middagpauze
                    </span>
                  )}
                  {unavailable.has(k) && here.length === 0 && (
                    <span className="m-auto text-xs text-ink-soft">{view === "klas" ? "niet op school" : "niet beschikbaar"}</span>
                  )}
                  {here.map((p) => (
                    <LessonBlock
                      key={`${generation}-${pinKey(p)}`}
                      lesson={lessons.get(p.lesson_id)!}
                      placement={p}
                      view={view}
                      teachers={teachers}
                      classes={classes}
                      room={rooms.get(p.room_id)}
                      showCampus={showCampus}
                      pinned={pinned.has(pinKey(p))}
                      selected={chosen.has(pinKey(p))}
                      movable={movable}
                      notes={noted?.get(pinKey(p)) ?? 0}
                      moved={!!moved?.has(pinKey(p))}
                      // Tijdens het verplaatsen is een klik op een les een klik op het lesuur.
                      onSelect={onSelect && !check ? (dragging) => onSelect(p, dragging) : undefined}
                      interactive={!!onSelect}
                      stacked={here.length > 1}
                      compact={!!compact}
                      animate={animate}
                    />
                  ))}
                </div>
              );
            })}
          </PeriodRow>
        ))}
      </div>
    </div>
  );
}

function PeriodRow({
  period,
  time,
  breakAfter,
  lunchAfter,
  days,
  children,
}: {
  period: number;
  time: string;
  breakAfter: boolean;
  lunchAfter: boolean;
  days: number;
  children: React.ReactNode;
}) {
  return (
    <>
      <div role="row" className="contents">
        <div role="rowheader" className="flex flex-col justify-center pr-3 text-right">
          <span className="text-lg leading-none font-semibold">{period + 1}</span>
          <span className="mt-1 text-xs text-ink-soft">{time}</span>
        </div>
        {children}
      </div>
      {(breakAfter || lunchAfter) && (
        <div
          aria-hidden
          className={lunchAfter ? "flex items-center py-2 text-xs text-ink-soft" : "h-2"}
          style={{ gridColumn: `1 / span ${days + 1}` }}
        >
          {lunchAfter && (
            <>
              <span className="w-[4.5rem] pr-3 text-right">middag</span>
              <span className="h-px flex-1 bg-rule" />
            </>
          )}
        </div>
      )}
    </>
  );
}

function LessonBlock({
  lesson,
  placement,
  view,
  teachers,
  classes,
  room,
  showCampus,
  pinned,
  selected,
  movable,
  notes,
  moved,
  onSelect,
  interactive,
  stacked,
  compact,
  animate,
}: {
  lesson: Lesson;
  placement: Placement;
  view: ViewKind;
  teachers: Map<string, Teacher>;
  classes: Map<string, SchoolClass>;
  room: Room | undefined;
  showCampus: boolean;
  pinned: boolean;
  selected: boolean;
  movable: boolean;
  notes: number;
  moved: boolean;
  onSelect?: (dragging: boolean) => void;
  interactive: boolean;
  stacked: boolean;
  // Op papier: elke regel op één lijn, afgekapt als ze te lang is.
  compact: boolean;
  animate: boolean;
}) {
  const tone = subjectTone(lesson.subject);
  const teacherNames = lesson.teacher_ids.map((id) => shortName(teachers.get(id)?.name ?? id)).join(", ") || "geen leerkracht";
  const classNames = lesson.class_ids.map((id) => classes.get(id)?.name ?? id).join("+");
  const roomName = `${room?.name ?? placement.room_id}${showCampus && room?.campus ? ` (${room.campus})` : ""}`;
  const details =
    view === "klas"
      ? [teacherNames, roomName]
      : view === "leerkracht"
        ? [classNames, roomName]
        : [classNames, teacherNames];

  const className = `${animate ? "lesson-in " : ""}${moved ? "lesson-moved " : ""}relative flex min-w-0 flex-1 flex-col items-start rounded-md border-l-4 text-left ${
    compact ? "justify-center overflow-hidden px-2 py-0.5" : stacked ? "px-2 py-1" : "px-2.5 py-2"
  }`;
  const wrap = compact ? "w-full truncate" : "break-words hyphens-auto";
  const style = { background: tone.bg, borderColor: tone.edge };
  const content = (
    <>
      <span className={`font-semibold ${wrap} ${stacked ? "text-xs" : "text-sm"}`} style={{ color: tone.edge }}>
        {lesson.week && (
          <span
            data-week={lesson.week}
            title={`Alleen in week ${lesson.week}`}
            className="mr-1.5 inline-block rounded-sm px-1 text-[0.7rem] leading-4 font-semibold text-paper"
            style={{ background: tone.edge }}
          >
            <span className="sr-only">Week </span>
            {lesson.week}
          </span>
        )}
        {lesson.subject}
      </span>
      <span
        className={`${compact && stacked ? "line-clamp-2 w-full break-words" : wrap} text-ink-soft ${stacked ? "text-[0.7rem]" : "text-xs"} leading-snug`}
      >
        {details.join(" · ")}
      </span>
      {moved && <span className="sr-only">(verschoven)</span>}
      {pinned && (
        <span className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-marker">
          <PinIcon />
        </span>
      )}
      {notes > 0 && (
        <span
          data-noted={notes}
          title={notes === 1 ? "Er staat een opmerking bij deze les" : `Er staan ${notes} opmerkingen bij deze les`}
          className="absolute right-1.5 bottom-1.5 flex h-5 min-w-5 items-center justify-center gap-0.5 rounded-full bg-ink px-1 text-[0.65rem] leading-none font-semibold text-paper print:hidden"
        >
          <NoteIcon />
          {notes > 1 && notes}
          <span className="sr-only">{notes === 1 ? "1 opmerking" : `${notes} opmerkingen`}</span>
        </span>
      )}
    </>
  );

  if (!interactive) {
    return (
      <div data-lesson data-moved={moved || undefined} className={className} style={style}>
        {content}
      </div>
    );
  }
  return (
    <button
      type="button"
      data-lesson
      data-pinned={pinned || undefined}
      data-moved={moved || undefined}
      onClick={onSelect ? () => onSelect(false) : undefined}
      aria-pressed={selected}
      draggable={!!onSelect && movable}
      onDragStart={
        onSelect && movable
          ? (e) => {
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", lesson.subject);
              // Pas ná de start van het slepen het scherm bijwerken; anders breekt de browser het slepen af.
              setTimeout(() => onSelect(true), 0);
            }
          : undefined
      }
      title={onSelect ? (movable ? "Klik om te kiezen, of sleep naar een ander lesuur." : "Klik om er een opmerking bij te schrijven.") : undefined}
      className={`${className} transition-[filter] hover:brightness-[0.97] ${selected ? "lesson-selected" : ""}`}
      style={style}
    >
      {content}
    </button>
  );
}

function NoteIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3 w-3" aria-hidden fill="currentColor">
      <path d="M3 2.5h10A1.5 1.5 0 0 1 14.5 4v6A1.5 1.5 0 0 1 13 11.5H8.2L5 14v-2.5H3A1.5 1.5 0 0 1 1.5 10V4A1.5 1.5 0 0 1 3 2.5Z" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.5">
      <path d="M9 3h6l-1 6 4 4H6l4-4-1-6zM12 13v8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
