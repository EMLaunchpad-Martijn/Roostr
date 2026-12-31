// De plattegrond van een school: gebouwen, verdiepingen en de lokalen erin, in meters.
// Hetzelfde formaat voor elke school. Een lokaal op de plattegrond verwijst (room_id) naar een lokaal
// uit de schoolgegevens; gangen, trappen en het secretariaat staan er zonder verwijzing op.
import { z } from "zod";
import type { Placement, Room, School } from "./types";

export const placeKinds = [
  "klas",
  "vaklokaal",
  "atelier",
  "keuken",
  "sport",
  "refter",
  "kantoor",
  "sanitair",
  "gang",
  "trap",
  "overig",
] as const;
export type PlaceKind = (typeof placeKinds)[number];

export const placeKindLabels: Record<PlaceKind, string> = {
  klas: "Klaslokaal",
  vaklokaal: "Vaklokaal",
  atelier: "Atelier",
  keuken: "Keuken",
  sport: "Sport",
  refter: "Refter",
  kantoor: "Kantoor",
  sanitair: "Sanitair",
  gang: "Gang of hal",
  trap: "Trap of lift",
  overig: "Iets anders",
};

/** De kleur van elke soort ruimte, zacht genoeg om er tekst op te lezen. */
export const placeKindColors: Record<PlaceKind, string> = {
  klas: "#9fb8ec",
  vaklokaal: "#b5a6e6",
  atelier: "#f2b66d",
  keuken: "#ee9a82",
  sport: "#86c9a0",
  refter: "#f4d77c",
  kantoor: "#c9d3e8",
  sanitair: "#dfe4ea",
  gang: "#f1f3f7",
  trap: "#b8c1d1",
  overig: "#d9cfc7",
};

export const groundKinds = ["gras", "bos", "pad", "speelplaats", "parking", "moestuin", "sportveld", "straat"] as const;
export type GroundKind = (typeof groundKinds)[number];

/** Een ruimte op een verdieping. x en z tellen vanaf de linkerbovenhoek van het gebouw. */
export type PlanPlace = {
  id: string;
  label: string;
  kind: PlaceKind;
  room_id?: string | null;
  x: number;
  z: number;
  w: number;
  d: number;
};

export type PlanFloor = { level: number; name: string; places: PlanPlace[] };

/** Een gebouw. x en z tellen vanaf de linkerbovenhoek van het terrein; noord is boven. */
export type PlanBuilding = {
  id: string;
  name: string;
  campus?: string | null;
  x: number;
  z: number;
  w: number;
  d: number;
  floors: PlanFloor[];
};

/** Iets op het terrein buiten de gebouwen: gras, bos, een pad, de speelplaats, de parking, de straat. */
export type GroundArea = { id: string; kind: GroundKind; label?: string | null; campus?: string | null; x: number; z: number; w: number; d: number };

/** Een ingang, met een pijltje op de kaart. */
export type Entrance = { label: string; campus?: string | null; x: number; z: number };

export type SitePlan = {
  buildings: PlanBuilding[];
  ground: GroundArea[];
  entrances?: Entrance[];
  // Een schets die Roostr zelf maakte en die nog niet nagekeken is.
  draft?: boolean;
};

export const FLOOR_HEIGHT = 3.4;
const MAX_SIZE = 600;

// ---------------------------------------------------------------- vorm en controle

const id = z.string().min(1).max(64);
const metres = z.number().min(0).max(MAX_SIZE);
const size = z.number().min(0.5).max(MAX_SIZE);
const campus = z.string().trim().max(40).nullish();

export const sitePlanSchema = z.object({
  buildings: z
    .array(
      z.object({
        id,
        name: z.string().trim().min(1, "Een gebouw heeft een naam nodig.").max(60),
        campus,
        x: metres,
        z: metres,
        w: size,
        d: size,
        floors: z
          .array(
            z.object({
              level: z.number().int().min(-3).max(30),
              name: z.string().trim().min(1).max(40),
              places: z
                .array(
                  z.object({
                    id,
                    label: z.string().trim().max(60),
                    kind: z.enum(placeKinds),
                    room_id: id.nullish(),
                    x: metres,
                    z: metres,
                    w: size,
                    d: size,
                  }),
                )
                .max(300),
            }),
          )
          .min(1)
          .max(20),
      }),
    )
    .max(60),
  ground: z
    .array(z.object({ id, kind: z.enum(groundKinds), label: z.string().trim().max(60).nullish(), campus, x: metres, z: metres, w: size, d: size }))
    .max(200),
  entrances: z.array(z.object({ label: z.string().trim().max(60), campus, x: metres, z: metres })).max(20).optional(),
  draft: z.boolean().optional(),
});

/** Kijkt na of verwijzingen kloppen. Geeft een zin voor de gebruiker terug, of null als alles goed is. */
export function checkSitePlan(plan: SitePlan, rooms: Room[]): string | null {
  const roomIds = new Set(rooms.map((r) => r.id));
  const linked = new Set<string>();
  for (const b of plan.buildings) {
    const levels = new Set<number>();
    for (const f of b.floors) {
      if (levels.has(f.level)) return `${b.name} heeft twee keer dezelfde verdieping.`;
      levels.add(f.level);
      for (const p of f.places) {
        if (!p.room_id) continue;
        if (!roomIds.has(p.room_id)) return `Op de plattegrond staat een lokaal dat niet meer bestaat (${p.label || "zonder naam"}).`;
        if (linked.has(p.room_id)) {
          const name = rooms.find((r) => r.id === p.room_id)?.name ?? p.label;
          return `Lokaal ${name} staat twee keer op de plattegrond.`;
        }
        linked.add(p.room_id);
      }
    }
  }
  return null;
}

/** Haalt verwijzingen naar verwijderde lokalen weg (na het verwijderen van een lokaal). */
export function dropMissingRooms(plan: SitePlan, rooms: Room[]): SitePlan {
  const roomIds = new Set(rooms.map((r) => r.id));
  let changed = false;
  const buildings = plan.buildings.map((b) => ({
    ...b,
    floors: b.floors.map((f) => ({
      ...f,
      places: f.places.map((p) => {
        if (!p.room_id || roomIds.has(p.room_id)) return p;
        changed = true;
        return { ...p, room_id: null };
      }),
    })),
  }));
  return changed ? { ...plan, buildings } : plan;
}

// ---------------------------------------------------------------- opzoeken

export const floorName = (level: number): string =>
  level === 0 ? "Gelijkvloers" : level < 0 ? (level === -1 ? "Kelder" : `Kelder ${-level}`) : level === 1 ? "1ste verdieping" : `${level}de verdieping`;

export type RoomSpot = { building: PlanBuilding; floor: PlanFloor; place: PlanPlace };

/** Waar ligt elk lokaal? */
export function roomSpots(plan: SitePlan): Map<string, RoomSpot> {
  const spots = new Map<string, RoomSpot>();
  for (const building of plan.buildings)
    for (const floor of building.floors)
      for (const place of floor.places) if (place.room_id && !spots.has(place.room_id)) spots.set(place.room_id, { building, floor, place });
  return spots;
}

/** "Nieuwe gebouwen, 1ste verdieping" */
export function spotText(spot: RoomSpot): string {
  return spot.building.floors.length > 1 ? `${spot.building.name}, ${spot.floor.name.toLocaleLowerCase("nl")}` : spot.building.name;
}

/** De lokalen uit de gegevens die nog niet op de plattegrond staan. */
export function roomsNotOnPlan(plan: SitePlan, rooms: Room[]): Room[] {
  const spots = roomSpots(plan);
  return rooms.filter((r) => !spots.has(r.id));
}

/** De naam die je op de kaart ziet: die van het gekoppelde lokaal, anders het eigen opschrift. */
export function placeLabel(place: PlanPlace, rooms: Map<string, Room>): string {
  const room = place.room_id ? rooms.get(place.room_id) : undefined;
  return room?.name ?? place.label;
}

/** Alle verdiepingen die in de gebouwen (van deze campus) voorkomen, van laag naar hoog. */
export function levelsOf(plan: SitePlan, campusName?: string | null): number[] {
  const levels = new Set<number>();
  for (const b of buildingsOn(plan, campusName)) for (const f of b.floors) levels.add(f.level);
  return [...levels].sort((a, b) => a - b);
}

export function campusesOfPlan(plan: SitePlan): string[] {
  return [...new Set(plan.buildings.map((b) => b.campus).filter((c): c is string => !!c))].sort((a, b) => a.localeCompare(b, "nl"));
}

export function buildingsOn(plan: SitePlan, campusName?: string | null): PlanBuilding[] {
  if (!campusName) return plan.buildings;
  return plan.buildings.filter((b) => (b.campus || null) === campusName);
}

/** Hoe groot is het terrein (van deze campus)? Met wat marge rondom. */
export function siteBounds(plan: SitePlan, campusName?: string | null): { x: number; z: number; w: number; d: number } {
  const items = [
    ...buildingsOn(plan, campusName),
    ...plan.ground.filter((g) => !campusName || (g.campus || null) === campusName || !g.campus),
  ];
  if (items.length === 0) return { x: 0, z: 0, w: 60, d: 40 };
  const minX = Math.min(...items.map((i) => i.x));
  const minZ = Math.min(...items.map((i) => i.z));
  const maxX = Math.max(...items.map((i) => i.x + i.w));
  const maxZ = Math.max(...items.map((i) => i.z + i.d));
  return { x: minX, z: minZ, w: maxX - minX, d: maxZ - minZ };
}

// ---------------------------------------------------------------- bezetting

export type RoomUse = { lesson_id: string; subject: string; classes: string[]; teachers: string[] };

/** Wie zit er in welk lokaal op deze dag en dit lesuur? */
export function roomUse(school: Pick<School, "lessons" | "classes" | "teachers">, placements: Placement[], day: number, period: number): Map<string, RoomUse[]> {
  const lessons = new Map(school.lessons.map((l) => [l.id, l]));
  const classNames = new Map(school.classes.map((c) => [c.id, c.name]));
  const teacherNames = new Map(school.teachers.map((t) => [t.id, t.name]));
  const use = new Map<string, RoomUse[]>();
  for (const p of placements) {
    if (p.day !== day || p.period !== period || !p.room_id) continue;
    const lesson = lessons.get(p.lesson_id);
    if (!lesson) continue;
    const entry: RoomUse = {
      lesson_id: lesson.id,
      subject: lesson.subject,
      classes: lesson.class_ids.map((c) => classNames.get(c) ?? "?"),
      teachers: lesson.teacher_ids.map((t) => teacherNames.get(t) ?? "?"),
    };
    use.set(p.room_id, [...(use.get(p.room_id) ?? []), entry]);
  }
  return use;
}

// ---------------------------------------------------------------- automatisch tekenen

/** Welke soort ruimte past bij de soort lokaal uit de gegevens? */
export function kindForRoom(room: Pick<Room, "type" | "name">): PlaceKind {
  const t = `${room.type} ${room.name}`.toLocaleLowerCase("nl");
  if (/sport|turn|gym|\blo\b|lichamelijke/.test(t)) return "sport";
  if (/keuken|kook|horeca|voeding/.test(t)) return "keuken";
  if (/refter|eetzaal/.test(t)) return "refter";
  if (/atelier|techniek|werkplaats|hout|metaal|verpakking|serre|tuin|groen|onderhoud|lasse|bouw/.test(t)) return "atelier";
  if (room.type === "klas") return "klas";
  return "vaklokaal";
}

let counter = 0;
const pid = (prefix: string) => `${prefix}-${(++counter).toString(36)}${crypto.randomUUID().slice(0, 6)}`;

const ROOM_W = 8;
const ROOM_D = 7;
const HALL = 3;
const CORE = 4;

/**
 * Een gebouw met een gang in het midden en lokalen langs beide kanten, verdieping per verdieping.
 * Aan het begin van elke verdieping een trap en sanitair. `slots` vult op tot een mooi aantal lokalen.
 */
export function corridorBuilding(
  name: string,
  rooms: Room[],
  opts: { x: number; z: number; campus?: string | null; perRow?: number; minSlots?: number; maxFloors?: number; extraLabel?: string } = { x: 0, z: 0 },
): PlanBuilding {
  const total = Math.max(rooms.length, opts.minSlots ?? 0, 1);
  let perRow = opts.perRow ?? 6;
  const maxFloors = opts.maxFloors ?? 3;
  while (Math.ceil(total / (2 * perRow)) > maxFloors) perRow++;
  const floorsNeeded = Math.ceil(total / (2 * perRow));
  // Op één verdieping: niet langer dan nodig.
  if (floorsNeeded === 1) perRow = Math.max(2, Math.ceil(total / 2));
  const w = CORE + perRow * ROOM_W;
  const d = ROOM_D * 2 + HALL;
  const floors: PlanFloor[] = [];
  let next = 0;
  for (let level = 0; level < floorsNeeded; level++) {
    const places: PlanPlace[] = [
      { id: pid("p"), label: "Trap", kind: "trap", x: 0, z: 0, w: CORE, d: ROOM_D },
      { id: pid("p"), label: level === 0 ? "Inkom" : "Gang", kind: "gang", x: 0, z: ROOM_D, w, d: HALL },
      { id: pid("p"), label: "Sanitair", kind: "sanitair", x: 0, z: ROOM_D + HALL, w: CORE, d: ROOM_D },
    ];
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < perRow; i++) {
        if (next >= total) break;
        const room = rooms[next];
        places.push({
          id: pid("p"),
          label: room ? room.name : (opts.extraLabel ?? "Lokaal"),
          kind: room ? kindForRoom(room) : "klas",
          room_id: room?.id ?? null,
          x: CORE + i * ROOM_W,
          z: row === 0 ? 0 : ROOM_D + HALL,
          w: ROOM_W,
          d: ROOM_D,
        });
        next++;
      }
    }
    floors.push({ level, name: floorName(level), places });
  }
  return { id: pid("geb"), name, campus: opts.campus ?? null, x: opts.x, z: opts.z, w, d, floors };
}

/** Een hal of atelierblok op één verdieping: grote ruimtes naast elkaar. */
export function hallBuilding(
  name: string,
  rooms: Room[],
  opts: { x: number; z: number; campus?: string | null; roomW: number; roomD: number; kind: PlaceKind; extra?: { label: string; kind: PlaceKind; w: number }[] },
): PlanBuilding {
  const places: PlanPlace[] = [];
  let x = 0;
  for (const room of rooms) {
    places.push({ id: pid("p"), label: room.name, kind: kindForRoom(room), room_id: room.id, x, z: 0, w: opts.roomW, d: opts.roomD });
    x += opts.roomW;
  }
  for (const e of opts.extra ?? []) {
    places.push({ id: pid("p"), label: e.label, kind: e.kind, x, z: 0, w: e.w, d: opts.roomD });
    x += e.w;
  }
  if (places.length === 0) {
    places.push({ id: pid("p"), label: name, kind: opts.kind, x: 0, z: 0, w: opts.roomW, d: opts.roomD });
    x = opts.roomW;
  }
  return { id: pid("geb"), name, campus: opts.campus ?? null, x: opts.x, z: opts.z, w: x, d: opts.roomD, floors: [{ level: 0, name: floorName(0), places }] };
}

/**
 * Een eerste schets uit de lokalen van de school: per campus een hoofdgebouw met de klassen en
 * vaklokalen, een blok met de ateliers en een sporthal, rond een speelplaats. Te verfijnen in de editor.
 */
export function autoPlan(rooms: Room[]): SitePlan {
  const campuses = [...new Set(rooms.map((r) => r.campus || null))];
  const plan: SitePlan = { buildings: [], ground: [], entrances: [], draft: true };
  for (const campusName of campuses.length ? campuses : [null]) {
    const here = rooms.filter((r) => (r.campus || null) === campusName);
    const sport = here.filter((r) => kindForRoom(r) === "sport");
    const workshops = here.filter((r) => ["atelier", "keuken"].includes(kindForRoom(r)));
    const rest = here.filter((r) => !sport.includes(r) && !workshops.includes(r));
    const margin = 12;
    const main = corridorBuilding(campusName ? `Hoofdgebouw ${campusName}` : "Hoofdgebouw", rest, { x: margin, z: margin, campus: campusName, minSlots: 4 });
    const buildings = [main];
    let x = main.x + main.w + 10;
    if (workshops.length) {
      const block = hallBuilding("Ateliers", workshops, { x, z: margin, campus: campusName, roomW: 12, roomD: 10, kind: "atelier" });
      buildings.push(block);
      x = block.x + block.w + 10;
    }
    const yardZ = margin + main.d + 8;
    let yardW = Math.max(30, x - margin - 10);
    if (sport.length) {
      const hall = hallBuilding("Sporthal", sport, {
        x: margin,
        z: yardZ + 26,
        campus: campusName,
        roomW: 24,
        roomD: 16,
        kind: "sport",
        extra: [{ label: "Kleedkamers", kind: "sanitair", w: 8 }],
      });
      buildings.push(hall);
      yardW = Math.max(yardW, hall.w);
    }
    const right = Math.max(...buildings.map((b) => b.x + b.w), margin + yardW);
    const bottom = Math.max(...buildings.map((b) => b.z + b.d), yardZ + 20);
    plan.buildings.push(...buildings);
    plan.ground.push(
      { id: pid("g"), kind: "gras", campus: campusName, x: 0, z: 0, w: right + margin, d: bottom + margin },
      { id: pid("g"), kind: "speelplaats", label: "Speelplaats", campus: campusName, x: margin, z: yardZ, w: Math.min(yardW, right - margin), d: 18 },
      { id: pid("g"), kind: "straat", label: "Straat", campus: campusName, x: 0, z: bottom + margin, w: right + margin, d: 8 },
    );
    plan.entrances!.push({ label: "Ingang", campus: campusName, x: main.x + 2, z: main.z + main.d });
  }
  return plan;
}

/** Zet lokalen die nog niet op de plattegrond staan op een nieuwe verdieping van een nieuw gebouw. */
export function addMissingRooms(plan: SitePlan, rooms: Room[]): SitePlan {
  const missing = roomsNotOnPlan(plan, rooms);
  if (missing.length === 0) return plan;
  const b = siteBounds(plan);
  const building = corridorBuilding("Nieuw gebouw", missing, { x: b.x + b.w + 8, z: b.z + 8 });
  return { ...plan, buildings: [...plan.buildings, building] };
}

/** Koppelt open plaatsen op de plattegrond aan lokalen met dezelfde naam. */
export function linkByName(plan: SitePlan, rooms: Room[]): SitePlan {
  const free = new Map(roomsNotOnPlan(plan, rooms).map((r) => [norm(r.name), r]));
  if (free.size === 0) return plan;
  return {
    ...plan,
    buildings: plan.buildings.map((b) => ({
      ...b,
      floors: b.floors.map((f) => ({
        ...f,
        places: f.places.map((p) => {
          if (p.room_id || !p.label) return p;
          const room = free.get(norm(p.label));
          if (!room) return p;
          free.delete(norm(p.label));
          return { ...p, room_id: room.id };
        }),
      })),
    })),
  };
}

const norm = (s: string) => s.toLocaleLowerCase("nl").replace(/^lokaal\s+/, "").replace(/\s+/g, " ").trim();

/** Bomen in een stuk bos: altijd op dezelfde plaatsen, zodat het beeld niet verspringt. */
export function treesIn(area: GroundArea, spacing = 6): { x: number; z: number; s: number }[] {
  const trees: { x: number; z: number; s: number }[] = [];
  let seed = Math.round(area.x * 31 + area.z * 17 + area.w * 7 + area.d * 3) || 1;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let z = area.z + spacing / 2; z < area.z + area.d; z += spacing) {
    for (let x = area.x + spacing / 2; x < area.x + area.w; x += spacing) {
      trees.push({ x: x + (rand() - 0.5) * spacing * 0.8, z: z + (rand() - 0.5) * spacing * 0.8, s: 0.75 + rand() * 0.6 });
    }
  }
  return trees;
}
