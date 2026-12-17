"use client";

import { useState } from "react";
import {
  kindLabels,
  maxCommentLength,
  nextStatus,
  publishBlocker,
  publishable,
  statusLabels,
  type CommentAbout,
  type CommentKind,
  type ScheduleStatus,
} from "@/lib/approval";
import type { Pin, Placement, Score } from "@/lib/types";

export type ScheduleNote = {
  id: string;
  kind: CommentKind;
  body: string;
  about: CommentAbout | null;
  createdAt: string;
  author: string | null;
};

export type SavedSchedule = {
  id: string;
  name: string;
  status: ScheduleStatus;
  // Het verloop: opmerkingen en de stappen van de goedkeuring, oudste eerst.
  notes: ScheduleNote[];
  createdAt: string;
  createdBy: string | null;
  dataVersion: number;
  placements: Placement[];
  pins: Pin[];
  score: Score | null;
};

type Props = {
  schedules: SavedSchedule[];
  currentId: string | null;
  dataVersion: number;
  hasUnsaved: boolean;
  canGenerate: boolean;
  canPublish: boolean;
  // Mag deze gebruiker goedkeuren (directie of beheerder)?
  canApprove: boolean;
  // Moet een rooster in deze school goedgekeurd zijn voor het gepubliceerd wordt?
  requireApproval: boolean;
  // Het weekrooster dat nu op het scherm staat, en de les die gekozen is, om een opmerking aan te koppelen.
  about: (CommentAbout & { name: string; lessonName?: string }) | null;
  // De naam bij een opmerking over een klas, leerkracht of lokaal; null als die niet meer bestaat.
  aboutName: (about: CommentAbout) => string | null;
  onGoto: (about: CommentAbout) => void;
  onRequest: (id: string, note: string) => void;
  onWithdraw: (id: string) => void;
  onDecide: (id: string, approve: boolean, note: string) => void;
  onComment: (id: string, body: string, about: CommentAbout | null) => void;
  pending: boolean;
  onOpen: (s: SavedSchedule) => void;
  // Vergelijkt het rooster op het scherm met deze bewaarde versie.
  onCompare: (s: SavedSchedule) => void;
  hasRoster: boolean;
  onSave: (name: string) => void;
  onPublish: (id: string) => void;
  onDelete: (id: string) => void;
};

const dateFormat = new Intl.DateTimeFormat("nl-BE", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  // Vaste tijdzone, zodat server en browser hetzelfde tonen.
  timeZone: "Europe/Brussels",
});

const badgeStyles: Record<ScheduleStatus, string | null> = {
  concept: null,
  ter_goedkeuring: "bg-marker/60 text-ink",
  goedgekeurd: "bg-good-bg text-good",
  afgekeurd: "bg-alarm-bg text-alarm",
  gepubliceerd: "bg-good text-paper",
};

function StatusBadge({ status }: { status: ScheduleStatus }) {
  const style = badgeStyles[status];
  if (!style) return null;
  return (
    <span data-status={status} className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${style}`}>
      {statusLabels[status]}
    </span>
  );
}

export function VersionsPanel(props: Props) {
  const { schedules, currentId, dataVersion, hasUnsaved, hasRoster, canGenerate, canPublish, canApprove, requireApproval, pending } = props;
  const [draft, setDraft] = useState("");
  const [withAbout, setWithAbout] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const others = schedules.filter((s) => s.id !== currentId);
  const [name, setName] = useState("");
  const current = schedules.find((s) => s.id === currentId);
  // Een gekozen les: de opmerking gaat daarover, tenzij je dat uitvinkt.
  const picked = props.about?.lesson;
  const lessonKey = picked ? `${picked.lesson_id}@${picked.day}-${picked.period}` : null;
  const [skipLesson, setSkipLesson] = useState<string | null>(null);
  const withLesson = lessonKey !== null && skipLesson !== lessonKey;
  const suggested = `Versie ${schedules.length + 1}`;

  return (
    <section className="rounded-xl bg-paper p-5 text-sm" aria-label="Versies">
      <h2 className="text-base font-semibold">Versies</h2>

      {hasUnsaved && canGenerate && (
        <form
          className="mt-3 flex flex-col gap-2 rounded-lg bg-mist p-3"
          onSubmit={(e) => {
            e.preventDefault();
            props.onSave(name || suggested);
            setName("");
          }}
        >
          <label className="flex flex-col gap-1 font-medium">
            Dit rooster is nog niet bewaard
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={suggested}
              maxLength={80}
              className="rounded-md border border-rule bg-paper px-2.5 py-1.5 font-normal outline-none focus:border-ink"
            />
          </label>
          <button
            type="submit"
            disabled={pending}
            className="rounded-md bg-ink px-3 py-1.5 font-medium text-paper hover:bg-ink-deep disabled:opacity-80"
          >
            {pending ? "Bezig…" : "Bewaren"}
          </button>
        </form>
      )}

      {schedules.length === 0 ? (
        <p className="mt-2 text-ink-soft">
          {canGenerate ? "Bewaarde roosters verschijnen hier." : "Er is nog geen gepubliceerd rooster."}
        </p>
      ) : (
        <ul className="mt-3 flex flex-col gap-1">
          {schedules.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => props.onOpen(s)}
                aria-current={s.id === currentId}
                className={`flex w-full flex-col rounded-md px-3 py-2 text-left ${
                  s.id === currentId ? "bg-mist" : "hover:bg-mist/60"
                }`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="font-medium">{s.name}</span>
                  <StatusBadge status={s.status} />
                </span>
                <span className="text-xs text-ink-soft">
                  {dateFormat.format(new Date(s.createdAt))}
                  {s.createdBy ? `, ${s.createdBy}` : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {hasRoster && others.length > 0 && (canGenerate || canPublish) && (
        <label className="mt-3 flex flex-col gap-1 text-xs text-ink-soft">
          Vergelijk dit rooster met
          <select
            value=""
            onChange={(e) => {
              const other = others.find((s) => s.id === e.target.value);
              if (other) props.onCompare(other);
            }}
            className="rounded-md border border-rule bg-paper px-2.5 py-1.5 text-sm text-ink outline-none focus:border-ink"
          >
            <option value="">Kies een versie</option>
            {others.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {current && current.dataVersion !== dataVersion && (
        <p className="mt-3 rounded-md bg-alarm-bg px-3 py-2 text-xs leading-relaxed text-alarm">
          Deze versie is berekend met oudere gegevens. Bereken opnieuw om de laatste wijzigingen mee te nemen.
        </p>
      )}

      {current && (canPublish || canGenerate) && (
        <div className="mt-3 flex flex-col gap-3 border-t border-rule pt-3">
          {canPublish && publishBlocker(current.status, requireApproval) && (
            <p className="text-xs leading-relaxed text-ink-soft" data-publish-blocker>
              {publishBlocker(current.status, requireApproval)}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            {canPublish && publishable(current.status, requireApproval) && (
              <button
                type="button"
                disabled={pending}
                onClick={() => props.onPublish(current.id)}
                className="rounded-md bg-good px-3 py-1.5 font-medium text-paper disabled:opacity-80"
              >
                Publiceren
              </button>
            )}
            {canGenerate && current.status === "ter_goedkeuring" && (
              <button
                type="button"
                disabled={pending}
                onClick={() => props.onWithdraw(current.id)}
                className="font-medium underline underline-offset-2"
              >
                Aanvraag intrekken
              </button>
            )}
            {canGenerate && (
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  if (confirm(`"${current.name}" verwijderen?`)) props.onDelete(current.id);
                }}
                className="font-medium text-alarm underline underline-offset-2"
              >
                Verwijderen
              </button>
            )}
          </div>
        </div>
      )}

      {current && (canGenerate || canApprove) && (
        <div className="mt-3 flex flex-col gap-3 border-t border-rule pt-3" data-approval>
          <h3 className="font-semibold">Opmerkingen en goedkeuring</h3>
          {current.notes.length === 0 ? (
            <p className="text-xs leading-relaxed text-ink-soft">
              {canGenerate
                ? "Leg deze versie voor aan de directie, of schrijf er een opmerking bij voor je collega's."
                : "Nog geen opmerkingen bij deze versie."}
            </p>
          ) : (
            <ol className="flex flex-col gap-2.5" aria-label="Verloop van deze versie">
              {current.notes.map((note) => {
                const aboutName = note.about ? props.aboutName(note.about) : null;
                return (
                  <li key={note.id} data-note={note.kind} className="text-xs leading-relaxed">
                    <p className="text-ink-soft">
                      <span className="font-medium text-ink">{note.author ?? "Iemand"}</span> {kindLabels[note.kind]}
                      {note.about && aboutName && (
                        <>
                          {" bij "}
                          <button
                            type="button"
                            onClick={() => props.onGoto(note.about!)}
                            className="font-medium text-ink underline underline-offset-2"
                          >
                            {aboutName}
                          </button>
                        </>
                      )}
                      , {dateFormat.format(new Date(note.createdAt))}
                    </p>
                    {note.body && (
                      <p
                        className={`mt-1 rounded-md px-2.5 py-1.5 text-sm whitespace-pre-wrap ${
                          note.kind === "afgekeurd" ? "bg-alarm-bg" : note.kind === "goedgekeurd" ? "bg-good-bg" : "bg-mist"
                        }`}
                      >
                        {note.body}
                      </p>
                    )}
                  </li>
                );
              })}
            </ol>
          )}

          <div className="flex flex-col gap-2">
            <textarea
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setHint(null);
              }}
              rows={3}
              maxLength={maxCommentLength}
              aria-label="Opmerking"
              placeholder={
                canApprove && current.status === "ter_goedkeuring"
                  ? "Wat vind je van dit rooster? Verplicht als je afkeurt."
                  : canGenerate
                    ? "Schrijf een opmerking of een bericht voor de directie."
                    : "Schrijf een opmerking voor de roostermaker."
              }
              className="rounded-md border border-rule bg-paper px-2.5 py-1.5 outline-none focus:border-ink"
            />
            {lessonKey && props.about?.lessonName && (
              <label className="flex items-center gap-2 text-xs font-medium" data-about-lesson>
                <input
                  type="checkbox"
                  checked={withLesson}
                  onChange={(e) => setSkipLesson(e.target.checked ? null : lessonKey)}
                  className="accent-ink"
                />
                Gaat over {props.about.lessonName}
              </label>
            )}
            {props.about && !withLesson && (
              <label className="flex items-center gap-2 text-xs text-ink-soft">
                <input type="checkbox" checked={withAbout} onChange={(e) => setWithAbout(e.target.checked)} className="accent-ink" />
                Gaat over het rooster van {props.about.name}
              </label>
            )}
            {hint && (
              <p role="alert" className="text-xs text-alarm">
                {hint}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {canApprove && current.status === "ter_goedkeuring" && (
                <>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      props.onDecide(current.id, true, draft);
                      setDraft("");
                    }}
                    className="rounded-md bg-good px-3 py-1.5 font-medium text-paper disabled:opacity-80"
                  >
                    Goedkeuren
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      if (!draft.trim()) return setHint("Schrijf erbij waarom je dit rooster afkeurt.");
                      props.onDecide(current.id, false, draft);
                      setDraft("");
                    }}
                    className="rounded-md border border-alarm px-3 py-1.5 font-medium text-alarm disabled:opacity-80"
                  >
                    Afkeuren
                  </button>
                </>
              )}
              {canApprove && current.status === "goedgekeurd" && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    if (!draft.trim()) return setHint("Schrijf erbij waarom je de goedkeuring intrekt.");
                    props.onDecide(current.id, false, draft);
                    setDraft("");
                  }}
                  className="rounded-md border border-alarm px-3 py-1.5 font-medium text-alarm disabled:opacity-80"
                >
                  Goedkeuring intrekken
                </button>
              )}
              {canGenerate && nextStatus(current.status, "vragen") && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    props.onRequest(current.id, draft);
                    setDraft("");
                  }}
                  className="rounded-md bg-ink px-3 py-1.5 font-medium text-paper hover:bg-ink-deep disabled:opacity-80"
                >
                  {current.status === "afgekeurd" ? "Opnieuw goedkeuring vragen" : "Goedkeuring vragen"}
                </button>
              )}
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  if (!draft.trim()) return setHint("Schrijf eerst een opmerking.");
                  const about = props.about;
                  props.onComment(
                    current.id,
                    draft,
                    about && withLesson ? { view: about.view, id: about.id, lesson: about.lesson } : about && withAbout ? { view: about.view, id: about.id } : null,
                  );
                  setDraft("");
                  setWithAbout(false);
                }}
                className="rounded-md border border-rule px-3 py-1.5 font-medium hover:bg-mist disabled:opacity-80"
              >
                Opmerking plaatsen
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
