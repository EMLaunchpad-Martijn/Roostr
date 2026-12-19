// Keuzevakken indelen in blokken. De school plakt per leerling de klas en de gekozen vakken; Roostr verdeelt de
// keuzevakken over zo weinig mogelijk blokken zodat geen enkele leerling twee keuzes in hetzelfde blok heeft. Elk blok
// wordt een cluster: die lessen staan altijd tegelijk. Een te grote groep wordt in gelijke groepen gesplitst.
// De keuzes van de leerlingen worden niet bewaard: alleen de lesopdrachten die eruit volgen (vak, klassen, grootte).
import { newId } from "./school-edit";
import type { SchoolData } from "./school-schema";
import type { Lesson } from "./types";

export type StudentChoice = { code: string; classId: string; choices: string[] };

export type ParsedChoices = { students: StudentChoice[]; unknownClasses: string[]; skipped: number };

export type OptionGroup = { subject: string; part: number; parts: number; students: string[]; classIds: string[] };

export type OptionBlocks = {
  blocks: OptionGroup[][];
  // Per blok: hoeveel leerlingen er niets hebben (dat wordt voor hen een vrij uur).
  idle: number[];
  students: number;
};

export const MAX_STUDENTS = 2000;
export const MAX_GROUP = 200;

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Leest de geplakte tabel: per rij een leerling (code of initialen), de klas en de gekozen vakken, elk in een eigen
 * kolom of samen in één cel gescheiden door komma's of plustekens. Een kopregel met "klas" wordt overgeslagen.
 */
export function parseChoices(data: Pick<SchoolData, "classes">, rows: string[][]): ParsedChoices {
  const byName = new Map(data.classes.map((c) => [norm(c.name), c.id]));
  const unknown = new Set<string>();
  const students: StudentChoice[] = [];
  let skipped = 0;
  rows.forEach((row, i) => {
    const cells = row.map((c) => c.trim());
    if (cells.every((c) => !c)) return;
    if (i === 0 && cells.some((c) => /^klas/i.test(c))) return;
    const [code, klas, ...rest] = cells;
    const choices = [...new Map(rest.flatMap((c) => c.split(/[,+;]/)).map((c) => c.trim()).filter(Boolean).map((c) => [norm(c), c])).values()];
    if (!code || !klas || choices.length === 0) {
      skipped++;
      return;
    }
    const classId = byName.get(norm(klas));
    if (!classId) {
      unknown.add(klas);
      skipped++;
      return;
    }
    if (students.length < MAX_STUDENTS) students.push({ code, classId, choices });
  });
  return { students, unknownClasses: [...unknown].sort((a, b) => a.localeCompare(b, "nl", { numeric: true })), skipped };
}

/**
 * Verdeelt de keuzevakken over blokken. Een vak met meer leerlingen dan `maxGroup` wordt in gelijke groepen gesplitst
 * (leerlingen van dezelfde klas zoveel mogelijk samen). Twee groepen met een gemeenschappelijke leerling komen nooit
 * in hetzelfde blok; daarbinnen zo weinig mogelijk blokken (de groep met de meeste botsingen eerst).
 */
export function buildBlocks(data: Pick<SchoolData, "classes">, students: StudentChoice[], maxGroup: number): OptionBlocks {
  const size = Math.max(1, Math.min(MAX_GROUP, Math.floor(maxGroup)));
  const classOrder = new Map(data.classes.map((c, i) => [c.id, i]));
  const options = new Map<string, { subject: string; students: StudentChoice[] }>();
  for (const s of students)
    for (const choice of s.choices) {
      const k = norm(choice);
      const option = options.get(k) ?? { subject: choice.trim(), students: [] };
      option.students.push(s);
      options.set(k, option);
    }
  const groups: OptionGroup[] = [];
  for (const option of [...options.values()].sort((a, b) => a.subject.localeCompare(b.subject, "nl"))) {
    const list = [...option.students].sort((a, b) => (classOrder.get(a.classId) ?? 0) - (classOrder.get(b.classId) ?? 0) || a.code.localeCompare(b.code, "nl"));
    const parts = Math.ceil(list.length / size);
    for (let p = 0; p < parts; p++) {
      // Gelijke groepen: de eerste groepen krijgen er zo nodig één meer.
      const from = Math.floor((p * list.length) / parts);
      const to = Math.floor(((p + 1) * list.length) / parts);
      const members = list.slice(from, to);
      groups.push({
        subject: option.subject,
        part: p + 1,
        parts,
        students: members.map((m) => m.code),
        classIds: [...new Set(members.map((m) => m.classId))].sort((a, b) => (classOrder.get(a) ?? 0) - (classOrder.get(b) ?? 0)),
      });
    }
  }
  // Botsingen: twee groepen met een gemeenschappelijke leerling.
  const sets = groups.map((g) => new Set(g.students));
  const clash = (a: number, b: number) => groups[a].students.some((s) => sets[b].has(s));
  const neighbours = groups.map((_, a) => groups.map((_, b) => b).filter((b) => b !== a && clash(a, b)));
  // DSatur: telkens de groep met de meeste verschillende blokken bij de buren, dan de meeste buren.
  const color = new Array<number>(groups.length).fill(-1);
  for (let step = 0; step < groups.length; step++) {
    let pick = -1;
    let best = [-1, -1];
    for (let g = 0; g < groups.length; g++) {
      if (color[g] !== -1) continue;
      const saturation = new Set(neighbours[g].map((n) => color[n]).filter((c) => c !== -1)).size;
      if (saturation > best[0] || (saturation === best[0] && neighbours[g].length > best[1])) {
        best = [saturation, neighbours[g].length];
        pick = g;
      }
    }
    const used = new Set(neighbours[pick].map((n) => color[n]));
    let c = 0;
    while (used.has(c)) c++;
    color[pick] = c;
  }
  const count = groups.length === 0 ? 0 : Math.max(...color) + 1;
  const blocks: OptionGroup[][] = Array.from({ length: count }, () => []);
  groups.forEach((g, i) => blocks[color[i]].push(g));
  const idle = blocks.map((block) => {
    const busy = new Set(block.flatMap((g) => g.students));
    return students.filter((s) => !busy.has(s.code)).length;
  });
  return { blocks, idle, students: students.length };
}

export const groupLabel = (g: Pick<OptionGroup, "subject" | "part" | "parts">) => (g.parts > 1 ? `${g.subject} (groep ${g.part})` : g.subject);

/**
 * Zet de blokken als lesopdrachten in de gegevens: per groep een lesopdracht zonder leerkracht, met de klassen van
 * haar leerlingen, de grootte van de groep en het blok als cluster ("Keuzeblok 1", of een volgend nummer als die naam
 * al bestaat). `hours` geeft per blok het aantal lesuren per week.
 */
export function applyBlocks(data: SchoolData, result: OptionBlocks, hours: number[]): { data: SchoolData; added: number; clusters: string[] } {
  const taken = new Set(data.lessons.map((l) => l.cluster).filter(Boolean));
  const clusters: string[] = [];
  let n = 1;
  for (let i = 0; i < result.blocks.length; i++) {
    while (taken.has(`Keuzeblok ${n}`)) n++;
    clusters.push(`Keuzeblok ${n}`);
    taken.add(`Keuzeblok ${n}`);
  }
  const lessons: Lesson[] = result.blocks.flatMap((block, i) =>
    block.map((g) => ({
      id: newId("les"),
      subject: g.subject,
      teacher_ids: [],
      class_ids: g.classIds.slice(0, 20),
      hours: Math.max(1, Math.min(40, Math.floor(hours[i] ?? 2))),
      room_type: "klas",
      size: g.students.length,
      cluster: clusters[i],
    })),
  );
  return { data: { ...data, lessons: [...data.lessons, ...lessons] }, added: lessons.length, clusters };
}
