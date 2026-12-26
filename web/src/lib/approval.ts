// Goedkeuring van een roosterversie: de roostermaker vraagt ze aan, de directie
// (of een beheerder) keurt goed of af, en pas daarna kan de versie gepubliceerd
// worden als de school dat zo instelt. Alles zuivere functies, zonder database.

export type ScheduleStatus = "concept" | "ter_goedkeuring" | "goedgekeurd" | "afgekeurd" | "gepubliceerd" | "gepland";

export const statusLabels: Record<ScheduleStatus, string> = {
  concept: "Concept",
  ter_goedkeuring: "Wacht op goedkeuring",
  goedgekeurd: "Goedgekeurd",
  afgekeurd: "Afgekeurd",
  gepubliceerd: "Gepubliceerd",
  // Gepubliceerd vanaf een datum in de toekomst (een roosterwissel).
  gepland: "Gepland",
};

export type ApprovalAction = "vragen" | "intrekken" | "goedkeuren" | "afkeuren";

const transitions: Record<ApprovalAction, { from: ScheduleStatus[]; to: ScheduleStatus }> = {
  vragen: { from: ["concept", "afgekeurd"], to: "ter_goedkeuring" },
  intrekken: { from: ["ter_goedkeuring"], to: "concept" },
  goedkeuren: { from: ["ter_goedkeuring"], to: "goedgekeurd" },
  // Een goedkeuring kan nog ingetrokken worden zolang het rooster niet gepubliceerd is.
  afkeuren: { from: ["ter_goedkeuring", "goedgekeurd"], to: "afgekeurd" },
};

/** De nieuwe status na deze stap, of null als de stap nu niet kan. */
export function nextStatus(status: ScheduleStatus, action: ApprovalAction): ScheduleStatus | null {
  const rule = transitions[action];
  return rule.from.includes(status) ? rule.to : null;
}

/** Mag deze versie gepubliceerd worden? Met verplichte goedkeuring alleen na een akkoord. */
export function publishable(status: ScheduleStatus, requireApproval: boolean): boolean {
  if (status === "gepubliceerd") return false;
  // Een geplande versie was al publiceerbaar toen ze gepland werd.
  return requireApproval ? status === "goedgekeurd" || status === "gepland" : true;
}

/** Mag deze versie gepland worden vanaf een latere datum? Zoals publiceren, maar niet opnieuw voor een geplande versie. */
export function plannable(status: ScheduleStatus, requireApproval: boolean): boolean {
  return status !== "gepland" && publishable(status, requireApproval);
}

/**
 * Welk rooster geldt op een datum: een gepland rooster vanaf zijn datum, anders het gepubliceerde.
 * Voor de dagelijkse werking (vervangingen, Mijn dag, lokalen, het scherm, lessen tellen).
 */
export function scheduleOn<T extends { status: ScheduleStatus; validFrom?: string | null }>(list: T[], date: string): T | null {
  const planned = list.find((s) => s.status === "gepland" && s.validFrom && s.validFrom <= date);
  return planned ?? list.find((s) => s.status === "gepubliceerd") ?? null;
}

/** Waarom publiceren nu niet kan, in gewone taal; null als het wel kan. */
export function publishBlocker(status: ScheduleStatus, requireApproval: boolean): string | null {
  if (publishable(status, requireApproval) || status === "gepubliceerd") return null;
  if (status === "ter_goedkeuring") return "Deze versie wacht nog op goedkeuring van de directie.";
  if (status === "afgekeurd") return "De directie heeft deze versie afgekeurd. Pas het rooster aan en vraag opnieuw goedkeuring.";
  return "In deze school keurt de directie een rooster goed voor het gepubliceerd wordt. Vraag eerst goedkeuring.";
}

/** Wat een vervangen gepubliceerde versie wordt: goedgekeurd blijft goedgekeurd. */
export function statusAfterReplaced(wasApproved: boolean): ScheduleStatus {
  return wasApproved ? "goedgekeurd" : "concept";
}

export type CommentKind = "opmerking" | "gevraagd" | "ingetrokken" | "goedgekeurd" | "afgekeurd" | "gepubliceerd" | "gepland" | "niet_gepland";

export const kindLabels: Record<CommentKind, string> = {
  opmerking: "schreef een opmerking",
  gevraagd: "vroeg goedkeuring",
  ingetrokken: "trok de aanvraag in",
  goedgekeurd: "keurde goed",
  afgekeurd: "keurde af",
  gepubliceerd: "publiceerde dit rooster",
  gepland: "plande dit rooster",
  niet_gepland: "zette de planning van dit rooster stop",
};

export const maxCommentLength = 1000;

/** Een opmerking zonder witruimte rondom en zonder stuurtekens, of null als ze leeg of te lang is. */
export function cleanComment(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const text = input
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text.length > 0 && text.length <= maxCommentLength ? text : null;
}

/** Eén les in het rooster: de lesopdracht en het lesuur waarop ze in deze versie staat. */
export type CommentLesson = { lesson_id: string; day: number; period: number };

/**
 * Waarover een opmerking gaat: het weekrooster van één klas, leerkracht of lokaal,
 * en eventueel één les in dat rooster.
 */
export type CommentAbout = { view: "klas" | "leerkracht" | "lokaal"; id: string; lesson?: CommentLesson };

function cleanLesson(input: unknown): CommentLesson | null {
  if (!input || typeof input !== "object") return null;
  const { lesson_id, day, period } = input as { lesson_id?: unknown; day?: unknown; period?: unknown };
  if (typeof lesson_id !== "string" || lesson_id.length === 0 || lesson_id.length > 64) return null;
  if (!Number.isInteger(day) || (day as number) < 0 || (day as number) > 6) return null;
  if (!Number.isInteger(period) || (period as number) < 0 || (period as number) > 15) return null;
  return { lesson_id, day: day as number, period: period as number };
}

export function cleanAbout(input: unknown): CommentAbout | null {
  if (!input || typeof input !== "object") return null;
  const { view, id, lesson } = input as { view?: unknown; id?: unknown; lesson?: unknown };
  if (view !== "klas" && view !== "leerkracht" && view !== "lokaal") return null;
  if (typeof id !== "string" || id.length === 0 || id.length > 64) return null;
  const about: CommentAbout = { view, id };
  const cleaned = cleanLesson(lesson);
  if (cleaned) about.lesson = cleaned;
  return about;
}

/** Hoeveel opmerkingen er bij elke les staan, per sleutel "les@dag-uur". */
export function notedLessons(notes: { about: CommentAbout | null }[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const note of notes) {
    const lesson = note.about?.lesson;
    if (!lesson) continue;
    const key = `${lesson.lesson_id}@${lesson.day}-${lesson.period}`;
    out.set(key, (out.get(key) ?? 0) + 1);
  }
  return out;
}
