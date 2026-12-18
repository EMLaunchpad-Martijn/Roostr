/**
 * Lesuren ruilen: een leerkracht vraagt een collega om op één dag twee lessen van dezelfde klas van uur
 * te wisselen (bv. om vroeger weg te kunnen). Aanvaardt de collega, dan komen de twee verschuivingen bij
 * die dag; de roostermaker ziet ze bij de vervangingen en kan ze terugzetten. Welke ruil kan, staat in
 * swapOptions (lesson-moves.ts).
 */
import { longDate } from "./holidays";
import type { SchoolData } from "./school-schema";
import type { LessonMove } from "./substitutions";

export type SwapStatus = "gevraagd" | "aanvaard" | "geweigerd" | "ingetrokken" | "vervallen" | "ongedaan";

export const swapStatusLabels: Record<SwapStatus, string> = {
  gevraagd: "Gevraagd",
  aanvaard: "Aanvaard",
  geweigerd: "Geweigerd",
  ingetrokken: "Ingetrokken",
  vervallen: "Kan niet meer",
  ongedaan: "Teruggezet",
};

export type LessonSwap = {
  id: string;
  date: string;
  fromTeacherId: string;
  fromLessonId: string;
  fromPeriod: number;
  toTeacherId: string;
  toLessonId: string;
  toPeriod: number;
  status: SwapStatus;
};

/** Hoogstens zoveel open vragen per leerkracht en dag. */
export const MAX_OPEN_SWAPS = 4;

const ord = (n: number) => `${n}${n === 1 || n === 8 || n >= 20 ? "ste" : "de"}`;

/** "Frans 1A (2de lesuur) met Nederlands (4de lesuur)". */
export function swapText(data: Pick<SchoolData, "lessons" | "classes">, swap: Pick<LessonSwap, "fromLessonId" | "fromPeriod" | "toLessonId" | "toPeriod">): string {
  const a = data.lessons.find((l) => l.id === swap.fromLessonId);
  const b = data.lessons.find((l) => l.id === swap.toLessonId);
  const classes = (a?.class_ids ?? []).map((c) => data.classes.find((k) => k.id === c)?.name ?? "?").join(", ");
  return `${a?.subject ?? "Les"} ${classes} (${ord(swap.fromPeriod + 1)} lesuur) met ${b?.subject ?? "les"} (${ord(swap.toPeriod + 1)} lesuur)`;
}

/** De tekst van de melding voor wie de vraag krijgt. */
export function swapAskedText(fromName: string, date: string, text: string): string {
  return `${fromName} vraagt om te ruilen op ${longDate(date)}: ${text}.`;
}

/** De tekst van de melding voor wie vroeg, na het antwoord. */
export function swapAnsweredText(toName: string, date: string, text: string, accepted: boolean): string {
  return accepted ? `${toName} ruilt met je op ${longDate(date)}: ${text}.` : `${toName} ruilt liever niet op ${longDate(date)}: ${text}.`;
}

/** Hoort deze verschuiving bij deze (aanvaarde) ruil? */
export function movesOfSwap(swap: Pick<LessonSwap, "fromLessonId" | "fromPeriod" | "toLessonId" | "toPeriod">, moves: LessonMove[]): LessonMove[] {
  return moves.filter(
    (m) =>
      (m.lessonId === swap.fromLessonId && m.from === swap.fromPeriod && m.to === swap.toPeriod && m.swap === swap.toLessonId) ||
      (m.lessonId === swap.toLessonId && m.from === swap.toPeriod && m.to === swap.fromPeriod && m.swap === swap.fromLessonId),
  );
}

/** Voor Mijn dag: een ruilvraag met haar tekst, de naam van de collega en of ze nu geldt. */
export type SwapView = LessonSwap & { text: string; otherName: string; incoming: boolean };

/**
 * De ruilvragen zoals een leerkracht ze ziet. Een aanvaarde ruil waarvan de verschuivingen niet meer bij de
 * dag staan (de roostermaker zette ze terug), heet "Teruggezet".
 */
export function swapViews(
  data: Pick<SchoolData, "lessons" | "classes" | "teachers">,
  swaps: LessonSwap[],
  teacherId: string,
  movesOn: (date: string) => LessonMove[],
): SwapView[] {
  const name = (id: string) => data.teachers.find((t) => t.id === id)?.name ?? "een collega";
  return swaps.map((s) => {
    const status: SwapStatus = s.status === "aanvaard" && movesOfSwap(s, movesOn(s.date)).length < 2 ? "ongedaan" : s.status;
    const incoming = s.toTeacherId === teacherId;
    return { ...s, status, incoming, text: swapText(data, s), otherName: name(incoming ? s.fromTeacherId : s.toTeacherId) };
  });
}
