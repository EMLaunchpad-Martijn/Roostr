"use client";

import type { Lesson, Placement, Room, School, SchoolClass, Teacher } from "@/lib/types";
import { shortName, subjectTone } from "@/lib/subjects";

export type ViewKind = "klas" | "leerkracht" | "lokaal";

type Props = {
  school: School;
  view: ViewKind;
  entityId: string;
  placements: Placement[] | null;
  pinned: Set<string>;
  // Zonder deze functie is het rooster alleen-lezen.
  onTogglePin?: (p: Placement) => void;
  // Een nieuwe sleutel na elke berekening laat de lessen één keer opkomen.
  generation: number;
  // Alleen direct na een berekening komen de lessen animerend op.
  animate: boolean;
};

export const pinKey = (p: { lesson_id: string; day: number; period: number }) => `${p.lesson_id}@${p.day}-${p.period}`;

export function TimetableGrid({ school, view, entityId, placements, pinned, onTogglePin, generation, animate }: Props) {
  const { grid } = school;
  const lessons = new Map(school.lessons.map((l) => [l.id, l]));
  const teachers = new Map(school.teachers.map((t) => [t.id, t]));
  const classes = new Map(school.classes.map((c) => [c.id, c]));
  const rooms = new Map(school.rooms.map((r) => [r.id, r]));
  const closed = new Set(grid.closed.map((s) => `${s.day}-${s.period}`));
  const unavailable = new Set(
    view === "leerkracht" ? (teachers.get(entityId)?.unavailable ?? []).map((s) => `${s.day}-${s.period}`) : [],
  );
  const breaksAfter = new Set(grid.breaks_after ?? []);
  const lunchAfter = grid.lunch_after;

  const mine = (placements ?? []).filter((p) => {
    const lesson = lessons.get(p.lesson_id);
    if (!lesson) return false;
    if (view === "klas") return lesson.class_ids.includes(entityId);
    if (view === "leerkracht") return lesson.teacher_ids.includes(entityId);
    return p.room_id === entityId;
  });
  const bySlot = new Map<string, Placement[]>();
  for (const p of mine) {
    const k = `${p.day}-${p.period}`;
    bySlot.set(k, [...(bySlot.get(k) ?? []), p]);
  }

  return (
    <div className="overflow-x-auto">
      <div
        role="grid"
        aria-label="Weekrooster"
        className="grid min-w-[44rem] gap-px"
        style={{ gridTemplateColumns: `4.5rem repeat(${grid.days.length}, minmax(7.5rem, 1fr))` }}
      >
        <div />
        {grid.days.map((day) => (
          <div key={day} role="columnheader" className="px-2 pb-3 text-sm font-semibold">
            {day}
          </div>
        ))}

        {grid.periods.map((time, period) => (
          <PeriodRow
            key={time}
            period={period}
            time={time}
            breakAfter={breaksAfter.has(period)}
            lunchAfter={lunchAfter === period}
            days={grid.days.length}
          >
            {grid.days.map((_, day) => {
              const k = `${day}-${period}`;
              if (closed.has(k)) {
                return <div key={k} role="gridcell" aria-label="Geen les" className="closed-slot min-h-16 rounded-md" />;
              }
              const here = bySlot.get(k) ?? [];
              return (
                <div
                  key={k}
                  role="gridcell"
                  className={`flex min-h-16 flex-col gap-px rounded-md ${unavailable.has(k) ? "closed-slot" : "bg-paper"}`}
                >
                  {unavailable.has(k) && here.length === 0 && (
                    <span className="m-auto text-xs text-ink-soft">niet beschikbaar</span>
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
                      pinned={pinned.has(pinKey(p))}
                      onTogglePin={onTogglePin ? () => onTogglePin(p) : undefined}
                      stacked={here.length > 1}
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
      <div role="rowheader" className="flex flex-col justify-center pr-3 text-right">
        <span className="text-lg leading-none font-semibold">{period + 1}</span>
        <span className="mt-1 text-xs text-ink-soft">{time}</span>
      </div>
      {children}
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
  pinned,
  onTogglePin,
  stacked,
  animate,
}: {
  lesson: Lesson;
  placement: Placement;
  view: ViewKind;
  teachers: Map<string, Teacher>;
  classes: Map<string, SchoolClass>;
  room: Room | undefined;
  pinned: boolean;
  onTogglePin?: () => void;
  stacked: boolean;
  animate: boolean;
}) {
  const tone = subjectTone(lesson.subject);
  const teacherNames = lesson.teacher_ids.map((id) => shortName(teachers.get(id)?.name ?? id)).join(", ");
  const classNames = lesson.class_ids.map((id) => classes.get(id)?.name ?? id).join("+");
  const roomName = room?.name ?? placement.room_id;
  const details =
    view === "klas"
      ? [teacherNames, roomName]
      : view === "leerkracht"
        ? [classNames, roomName]
        : [classNames, teacherNames];

  const className = `${animate ? "lesson-in " : ""}relative flex min-w-0 flex-1 flex-col items-start rounded-md border-l-4 text-left ${
    stacked ? "px-2 py-1" : "px-2.5 py-2"
  }`;
  const style = { background: tone.bg, borderColor: tone.edge };
  const content = (
    <>
      <span className={`font-semibold break-words hyphens-auto ${stacked ? "text-xs" : "text-sm"}`} style={{ color: tone.edge }}>
        {lesson.subject}
      </span>
      <span className={`break-words hyphens-auto text-ink-soft ${stacked ? "text-[0.7rem]" : "text-xs"} leading-snug`}>
        {details.join(" · ")}
      </span>
      {pinned && (
        <span className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-marker">
          <PinIcon />
        </span>
      )}
    </>
  );

  if (!onTogglePin) {
    return (
      <div data-lesson className={className} style={style}>
        {content}
      </div>
    );
  }
  return (
    <button
      type="button"
      data-lesson
      onClick={onTogglePin}
      aria-pressed={pinned}
      title={pinned ? "Vastgezet. Klik om los te maken." : "Klik om deze les vast te zetten."}
      className={`${className} transition-[filter] hover:brightness-[0.97]`}
      style={style}
    >
      {content}
    </button>
  );
}

function PinIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.5">
      <path d="M9 3h6l-1 6 4 4H6l4-4-1-6zM12 13v8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
