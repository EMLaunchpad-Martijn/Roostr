import type { CarePlan } from "./care";
import type { StagePlan } from "./stages";

/**
 * De sleutel waarmee Roostr dezelfde leerling herkent: zonder hoofdletters, spaties en punten. Zo horen "C.D.",
 * "CD" en "c. d." bij dezelfde leerling (in dezelfde klas). Blijft er niets over, dan telt de tekst zelf.
 */
export function studentKey(label: string): string {
  const plain = label.trim().toLowerCase();
  return plain.replace(/[\s.]+/g, "") || plain;
}

export type KnownStudent = { label: string; classId: string };

/**
 * Alle leerlingen die Roostr al kent uit Begeleiding (alleen wie in één klas zit, geen groepjes uit meer klassen),
 * Niet altijd op school en Stages: één keer per leerling en klas, met de schrijfwijze die eerst voorkomt.
 * Gesorteerd op initialen. `extra` zijn leerlingen die al op een andere plaats gevonden werden (komen eerst).
 * Voor de suggesties bij het invullen van de initialen.
 */
export function knownStudents(care: Pick<CarePlan, "items" | "away"> | null, stages: Pick<StagePlan, "placements"> | null, extra: KnownStudent[] = []): KnownStudent[] {
  const all: KnownStudent[] = [
    ...extra,
    ...(care?.items ?? []).filter((i) => i.classIds.length === 1).map((i) => ({ label: i.label, classId: i.classIds[0] })),
    ...(care?.away ?? []).map((a) => ({ label: a.label, classId: a.classId })),
    ...(stages?.placements ?? []).map((p) => ({ label: p.label, classId: p.classId })),
  ];
  const seen = new Map<string, KnownStudent>();
  for (const s of all) {
    const label = s.label.trim();
    if (!label) continue;
    const key = `${s.classId}#${studentKey(label)}`;
    if (!seen.has(key)) seen.set(key, { label, classId: s.classId });
  }
  return [...seen.values()].sort((a, b) => a.label.localeCompare(b.label, "nl", { sensitivity: "base" }) || a.classId.localeCompare(b.classId));
}

/**
 * Een leerling met bijna dezelfde initialen in dezelfde klas, maar anders geschreven (bv. "CD" naast "C.D."):
 * Roostr ziet ze als dezelfde leerling. Geeft de schrijfwijze die Roostr al kent, of niets.
 */
export function sameStudentWrittenOtherwise(known: KnownStudent[], label: string, classId: string): string | undefined {
  const trimmed = label.trim();
  if (!trimmed) return undefined;
  const match = known.find((s) => s.classId === classId && studentKey(s.label) === studentKey(trimmed));
  return match && match.label !== trimmed ? match.label : undefined;
}
