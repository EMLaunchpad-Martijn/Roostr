// Overstappen van aSc Timetables: het XML-exportbestand omzetten naar de lijsten van Roostr.
// aSc publiceert geen beschrijving van dat bestand. De namen van de elementen en attributen
// hieronder (lesson, classids, periodspercard …) zijn die van de export "aSc Timetables XML";
// er is niet getest met een echt exportbestand van een school.
import { guessRoomType } from "./import";
import { roomTypeLabels } from "./school-edit";
import type { Card } from "./roster-import";
import type { ForeignSchool } from "./school-files";
import type { WorkbookSheet } from "./xlsx-read";

type Attrs = Record<string, string>;

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] !== "#") return entities[name.toLowerCase()] ?? whole;
    const code = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });

/**
 * Alle elementen van een XML-bestand met hun attributen, in volgorde. Genoeg voor de export van aSc,
 * waar alle gegevens in attributen staan; tekst tussen elementen en commentaar tellen niet mee.
 */
export function xmlElements(xml: string): { name: string; attrs: Attrs }[] {
  const out: { name: string; attrs: Attrs }[] = [];
  const tag = /<([A-Za-z_][\w.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*\/?>/g;
  const attr = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  for (const m of xml.replace(/<!--[\s\S]*?-->/g, "").matchAll(tag)) {
    const attrs: Attrs = {};
    for (const a of m[2].matchAll(attr)) attrs[a[1].toLowerCase()] = decode(a[2] ?? a[3] ?? "").trim();
    out.push({ name: m[1].toLowerCase(), attrs });
  }
  return out;
}

/** Is dit het exportbestand van aSc Timetables? */
export const looksLikeAsc = (text: string): boolean => /<timetable[\s>]/i.test(text.slice(0, 4000)) || /<lesson\s[^>]*subjectid=/i.test(text);

const safe = (name: string) => name.replace(/[+&/,]/g, "-").replace(/\s+/g, " ").trim();
const ids = (raw: string | undefined) =>
  (raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
const num = (raw: string | undefined): number => {
  const n = Number((raw ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
const typeLabel = (type: string) => roomTypeLabels[type] ?? type;

/** Geeft elk id een naam die maar één keer voorkomt: bij dubbels komt de afkorting erachter. */
function uniqueNames(items: { id: string; name: string; short: string }[]): Map<string, string> {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(item.name.toLowerCase(), (counts.get(item.name.toLowerCase()) ?? 0) + 1);
  return new Map(items.map((item) => [item.id, counts.get(item.name.toLowerCase())! > 1 && item.short && item.short !== item.name ? `${item.name} (${item.short})` : item.name]));
}

/**
 * Zet het XML-bestand van aSc Timetables om naar tabellen met de kolomnamen van Roostr.
 * `periods`: het aantal lesuren per dag in Roostr, om te melden als aSc er meer heeft.
 */
export function ascSchool(xml: string, fileName: string, periods: number): ForeignSchool {
  const all = xmlElements(xml);
  const of = (name: string) => all.filter((e) => e.name === name).map((e) => e.attrs);
  const notes: string[] = [];
  const sheets: WorkbookSheet[] = [];
  const named = (a: Attrs) => safe(a.name || a.short || a.id || "");

  // Lokalen, met het gebouw als campus zodra er meer dan één gebouw gebruikt wordt.
  const buildings = new Map(of("building").map((b) => [b.id, safe(b.name || b.short || "")]));
  const rooms = of("classroom").filter((r) => r.id);
  const roomName = uniqueNames(rooms.map((r) => ({ id: r.id, name: named(r), short: safe(r.short ?? "") })));
  const usedBuildings = new Set(rooms.map((r) => buildings.get(r.buildingid ?? "")).filter(Boolean));
  const campus = (r: Attrs) => (usedBuildings.size > 1 ? (buildings.get(r.buildingid ?? "") ?? "") : "");
  if (rooms.length > 0) {
    sheets.push({
      name: "Lokalen (classrooms)",
      rows: [
        ["Lokaal", "Soort", "Plaatsen", "Campus"],
        ...rooms.map((r) => [roomName.get(r.id)!, typeLabel(guessRoomType(r.name ?? "", r.short ?? "")), num(r.capacity) > 0 ? String(Math.round(num(r.capacity))) : "", campus(r)]),
      ],
      rowNames: ["", ...rooms.map((r) => `lokaal ${r.short || r.name || r.id}`)],
    });
  }

  // Klassen: het eerste eigen lokaal wordt het vaste lokaal; het aantal leerlingen staat bij de groep "hele klas".
  const classes = of("class").filter((c) => c.id);
  const className = uniqueNames(classes.map((c) => ({ id: c.id, name: safe(c.short || c.name || c.id), short: "" })));
  const groups = new Map(of("group").filter((g) => g.id).map((g) => [g.id, g]));
  const classSize = new Map<string, number>();
  for (const g of groups.values()) if (g.entireclass === "1" && num(g.studentcount) > 0) classSize.set(g.classid, Math.round(num(g.studentcount)));
  if (classes.length > 0) {
    sheets.push({
      name: "Klassen (classes)",
      rows: [
        ["Klas", "Leerlingen", "Vast lokaal"],
        ...classes.map((c) => [className.get(c.id)!, classSize.has(c.id) ? String(classSize.get(c.id)) : "", roomName.get(ids(c.classroomids ?? c.classroomid)[0] ?? "") ?? ""]),
      ],
      rowNames: ["", ...classes.map((c) => `klas ${c.short || c.name || c.id}`)],
    });
  }

  const teachers = of("teacher").filter((t) => t.id);
  const teacherName = uniqueNames(
    teachers.map((t) => ({ id: t.id, name: safe(t.name || [t.firstname, t.lastname].filter(Boolean).join(" ") || t.short || t.id), short: safe(t.short ?? "") })),
  );
  if (teachers.length > 0) {
    sheets.push({
      name: "Leerkrachten (teachers)",
      rows: [["Naam"], ...teachers.map((t) => [teacherName.get(t.id)!])],
      rowNames: ["", ...teachers.map((t) => `leerkracht ${t.short || t.name || t.id}`)],
    });
  }

  const subjects = new Map(of("subject").map((s) => [s.id, (s.name || s.short || "").replace(/\s+/g, " ").trim()]));
  const weeks = new Map(of("weeksdef").map((w) => [w.id, w.weeks ?? ""]));
  const days = new Map(of("daysdef").map((d) => [d.id, d.days ?? ""]));
  /** Mag de les maar op sommige dagen? Elke dag komt dan niet voor in de lijst van dagen. */
  const restrictedDays = (id: string | undefined): boolean => {
    const masks = ids(days.get(id ?? ""));
    if (masks.length === 0) return false;
    const width = Math.max(...masks.map((m) => m.length));
    return Array.from({ length: width }, (_, i) => masks.some((m) => m[i] === "1")).includes(false);
  };

  // Lesopdrachten. In aSc is "één keer per week 2 lesuren na elkaar" een eigen les naast de losse lesuren
  // van hetzelfde vak: Roostr maakt daar één lesopdracht met blokken van.
  type Merged = {
    first: Attrs;
    subject: string;
    classIds: string[];
    teacherIds: string[];
    groupIds: string[];
    roomIds: string[];
    week: "A" | "B" | "";
    hours: number;
    blocks: number;
    size: number;
  };
  const merged = new Map<string, Merged>();
  let unknownWeeks = 0;
  let dayBound = 0;
  let empty = 0;
  let fractions = 0;
  let long = 0;
  for (const l of of("lesson")) {
    const perWeek = num(l.periodsperweek);
    const perCard = Math.max(1, Math.round(num(l.periodspercard) || 1));
    if (perWeek <= 0) {
      empty++;
      continue;
    }
    if (!Number.isInteger(perWeek)) fractions++;
    const hours = Math.max(1, Math.round(perWeek));
    const mask = weeks.get(l.weeksdefid ?? "") ?? "";
    const week = mask === "10" ? "A" : mask === "01" ? "B" : "";
    if (!week && mask.includes("0")) unknownWeeks++;
    if (restrictedDays(l.daysdefid)) dayBound++;
    if (perCard > 4) long++;
    const size = perCard >= 2 && perCard <= 4 ? perCard : 0;
    const classIds = ids(l.classids ?? l.classid);
    const teacherIds = ids(l.teacherids ?? l.teacherid);
    const groupIds = ids(l.groupids ?? l.groupid);
    const base = [l.subjectid ?? "", [...classIds].sort().join(","), [...groupIds].sort().join(","), [...teacherIds].sort().join(","), week].join("|");
    // Samenvoegen kan met losse lesuren en met blokken van dezelfde lengte.
    const sameKey = [...merged.keys()].find((k) => k.startsWith(`${base}|`) && (size === 0 || merged.get(k)!.size === 0 || merged.get(k)!.size === size));
    const target = sameKey ? merged.get(sameKey)! : null;
    if (target) {
      target.hours += hours;
      if (size > 0) {
        target.size = size;
        target.blocks += Math.floor(hours / size);
      }
      for (const id of ids(l.classroomids ?? l.classroomid)) if (!target.roomIds.includes(id)) target.roomIds.push(id);
    } else {
      merged.set(`${base}|${merged.size}`, {
        first: l,
        subject: subjects.get(l.subjectid ?? "") ?? "",
        classIds,
        teacherIds,
        groupIds,
        roomIds: ids(l.classroomids ?? l.classroomid),
        week,
        hours,
        blocks: size > 0 ? Math.floor(hours / size) : 0,
        size,
      });
    }
  }

  // Deelgroepen (jongens en meisjes, groep 1 en groep 2): Roostr kent alleen hele klassen. Lessen van
  // verschillende groepen uit dezelfde verdeling, met evenveel uren, komen samen in een cluster en staan
  // dus tegelijk. Zo telt de klas die uren maar één keer.
  const clusterOf = new Map<Merged, string>();
  // Hoeveel groepen er in de cluster van een les zitten: zonder aantal per groep worden de leerlingen gelijk verdeeld.
  const clusterParts = new Map<Merged, number>();
  const partial = (m: Merged) => m.groupIds.some((id) => groups.has(id) && groups.get(id)!.entireclass !== "1");
  const buckets = new Map<string, Merged[][]>();
  let alone = 0;
  for (const m of merged.values()) {
    if (!partial(m)) continue;
    const division = groups.get(m.groupIds.find((id) => groups.get(id)?.entireclass !== "1") ?? "")?.divisiontag ?? "";
    const bucketKey = [[...m.classIds].sort().join(","), division, m.hours, m.blocks, m.size, m.week].join("|");
    const sets = buckets.get(bucketKey) ?? [];
    buckets.set(bucketKey, sets);
    const fits = sets.find((set) => set.every((other) => !other.groupIds.some((id) => m.groupIds.includes(id))));
    if (fits) fits.push(m);
    else sets.push([m]);
  }
  let clusters = 0;
  for (const sets of buckets.values()) {
    for (const set of sets) {
      if (set.length < 2) {
        alone++;
        continue;
      }
      clusters++;
      const label = `Groepen ${clusters} ${set[0].classIds.map((id) => className.get(id) ?? "").join("-")}`.trim().slice(0, 40).trim();
      for (const m of set) {
        clusterOf.set(m, label);
        clusterParts.set(m, set.length);
      }
    }
  }

  const lessonRows = [...merged.values()].map((m) => {
    const groupSize = m.groupIds.map((id) => num(groups.get(id)?.studentcount));
    const counted = partial(m) && groupSize.length > 0 && groupSize.every((n) => n > 0);
    const wholeClasses = m.classIds.reduce((sum, id) => sum + (classSize.get(id) ?? 20), 0);
    const students = counted ? groupSize.reduce((a, b) => a + b, 0) : clusterParts.has(m) ? Math.ceil(wholeClasses / clusterParts.get(m)!) : 0;
    return [
      m.subject,
      m.teacherIds.map((id) => teacherName.get(id) ?? "").filter(Boolean).join(" + "),
      m.classIds.map((id) => className.get(id) ?? "").filter(Boolean).join(" + "),
      String(m.hours),
      m.blocks > 0 ? (m.size === 2 ? String(m.blocks) : `${m.blocks}x${m.size}`) : "",
      clusterOf.get(m) ?? "",
      m.roomIds.map((id) => roomName.get(id) ?? "").filter(Boolean).join(" + "),
      students > 0 ? String(Math.round(students)) : "",
      m.week,
    ];
  });
  if (merged.size > 0) {
    sheets.push({
      name: "Lesopdrachten (lessons)",
      rows: [["Vak", "Leerkracht", "Klas", "Uren", "Blokuren", "Cluster", "Vast lokaal", "Leerlingen", "Week"], ...lessonRows],
      rowNames: ["", ...[...merged.values()].map((m) => `les ${m.first.id || m.subject}`)],
    });
  }

  const lessons = (n: number) => (n === 1 ? "1 les" : `${n} lessen`);
  if (clusters > 0)
    notes.push(
      `Lessen voor een deel van de klas (bv. jongens en meisjes, of twee taalgroepen) staan in ${clusters === 1 ? "1 cluster" : `${clusters} clusters`}: de groepen van één verdeling met evenveel uren krijgen altijd tegelijk les. Staat er in aSc geen aantal leerlingen bij een groep, dan verdeelt Roostr de klas gelijk over de groepen. Kijk na of dat klopt.`,
    );
  if (alone > 0) notes.push(`${lessons(alone)} voor een deel van de klas ${alone === 1 ? "heeft" : "hebben"} geen les van een andere groep ernaast. Roostr houdt daar de hele klas voor vrij.`);
  if (empty > 0) notes.push(`${lessons(empty)} zonder lesuren per week ${empty === 1 ? "is" : "zijn"} weggelaten.`);
  if (fractions > 0) notes.push(`${lessons(fractions)} ${fractions === 1 ? "heeft" : "hebben"} geen heel aantal lesuren per week. Roostr rondt af: kijk die uren na.`);
  if (long > 0) notes.push(`${lessons(long)} ${long === 1 ? "duurt" : "duren"} langer dan vier lesuren na elkaar. Een blok in Roostr telt hoogstens vier lesuren: die lessen staan er zonder blok in.`);
  if (unknownWeeks > 0) notes.push(`${lessons(unknownWeeks)} ${unknownWeeks === 1 ? "staat" : "staan"} niet elke week, in een beurtrol die Roostr niet kent (Roostr kent week A en week B). ${unknownWeeks === 1 ? "Ze is" : "Ze zijn"} ingelezen als les van elke week.`);
  if (dayBound > 0) notes.push(`${lessons(dayBound)} ${dayBound === 1 ? "mag" : "mogen"} in aSc maar op bepaalde dagen. Roostr neemt dat niet over: zet zo'n les na het berekenen zelf vast, of geef de leerkracht beschikbaarheid.`);
  const ascPeriods = of("period").length;
  if (ascPeriods > 0 && ascPeriods !== periods)
    notes.push(`aSc telt ${ascPeriods} lesuren per dag, de dagindeling in Roostr ${periods}. Pas de dagindeling aan voor je een rooster berekent.`);
  // Het rooster: een kaart per keer dat een les staat. `days` en `weeks` zijn een rij van nullen met één 1
  // (dag 2 van 5 is "01000"); een kaart van een les met twee lesuren na elkaar telt voor beide lesuren.
  const periodIndex = new Map(of("period").map((p, i) => [p.period ?? String(i + 1), i]));
  const rawLessons = new Map(of("lesson").filter((l) => l.id).map((l) => [l.id, l]));
  const cards: Card[] = [];
  for (const c of of("card")) {
    const lesson = rawLessons.get(c.lessonid ?? "");
    const day = (days.get(c.days ?? "") ?? c.days ?? "").split(",")[0].indexOf("1");
    const first = periodIndex.get(c.period ?? "") ?? Math.round(num(c.period)) - 1;
    if (!lesson || day < 0 || first < 0) continue;
    const mask = weeks.get(c.weeks ?? "") ?? c.weeks ?? "";
    const length = Math.max(1, Math.round(num(lesson.periodspercard) || 1));
    for (let i = 0; i < length; i++) {
      cards.push({
        subject: subjects.get(lesson.subjectid ?? "") ?? "",
        teachers: ids(lesson.teacherids ?? lesson.teacherid).map((id) => teacherName.get(id) ?? "").filter(Boolean),
        classes: ids(lesson.classids ?? lesson.classid).map((id) => className.get(id) ?? "").filter(Boolean),
        room: roomName.get(ids(c.classroomids ?? c.classroomid)[0] ?? "") ?? "",
        day,
        period: first + i,
        week: mask === "10" ? "A" : mask === "01" ? "B" : null,
      });
    }
  }
  if (of("card").length > 0)
    notes.push("In het bestand staat ook het rooster dat aSc maakte. Dat komt niet mee met de gegevens: je neemt het over bij Rooster, met “Rooster overnemen”, of laat Roostr een nieuw rooster berekenen.");
  notes.push("Roostr leest uit dit bestand geen afwezigheden van leerkrachten. Vul ze in bij Leerkrachten, of lees ze in uit Excel.");
  if (lessonRows.some((r) => !r[6]))
    notes.push("Een les zonder lokalen in aSc krijgt als soort lokaal “Klaslokaal”. Kijk na welke vakken een labo, een sporthal of een ander lokaal nodig hebben.");

  return { program: "aSc Timetables", sheets, notes, ignored: sheets.length === 0 ? [fileName] : [], cards };
}
