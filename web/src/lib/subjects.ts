// Kleur per vakgroep, zodat je een rooster in één oogopslag leest. De tekstkleur haalt een contrast van
// minstens 5:1 op de achtergrond (WCAG AA vraagt 4.5:1), ook tijdens het invliegen van een les.
type Tone = { bg: string; edge: string };

const groups: Record<string, Tone> = {
  talen: { bg: "#E6ECFB", edge: "#2F4FB8" },
  exact: { bg: "#E2F3F0", edge: "#146457" },
  mens: { bg: "#F4ECDF", edge: "#7D5011" },
  kunst: { bg: "#F8E7EE", edge: "#9C2F5C" },
  beweging: { bg: "#FFF3D1", edge: "#875A12" },
  levensbeschouwing: { bg: "#EEE9F8", edge: "#6447A8" },
};

const subjectGroup: Record<string, keyof typeof groups> = {
  Nederlands: "talen",
  Frans: "talen",
  Engels: "talen",
  Latijn: "talen",
  Wiskunde: "exact",
  Natuurwetenschappen: "exact",
  Techniek: "exact",
  STEM: "exact",
  ICT: "exact",
  Geschiedenis: "mens",
  Aardrijkskunde: "mens",
  "Mens & samenleving": "mens",
  Muziek: "kunst",
  Beeld: "kunst",
  LO: "beweging",
  Godsdienst: "levensbeschouwing",
};

export function subjectTone(subject: string): Tone {
  return groups[subjectGroup[subject] ?? "levensbeschouwing"];
}

// "Mevr. Peeters" -> "Peeters"
export function shortName(name: string): string {
  return name.replace(/^(Mevr\.|Dhr\.|Juf|Meester)\s+/, "");
}
