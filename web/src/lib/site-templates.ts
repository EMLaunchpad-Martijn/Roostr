// Kant-en-klare plattegronden voor scholen die we kennen. Elke school krijgt een eigen functie die
// uit de lokalen van die school een plattegrond maakt; wat niet op een vaste plaats past, komt in
// de klasvleugel. Nieuwe scholen: voeg een functie toe aan `siteTemplates`.
import {
  corridorBuilding,
  floorName,
  kindForRoom,
  type GroundArea,
  type PlaceKind,
  type PlanBuilding,
  type PlanPlace,
  type SitePlan,
} from "./site-plan";
import type { Room } from "./types";

export type SiteTemplate = {
  key: string;
  name: string;
  // Een zin over waar het model op steunt.
  source: string;
  // Past dit model bij een school met deze naam?
  matches: (schoolName: string) => boolean;
  build: (rooms: Room[]) => SitePlan;
};

type Slot = { label: string; kind: PlaceKind; x: number; z: number; w: number; d: number; match?: RegExp };

let n = 0;
const sid = (p: string) => `${p}-wl${(++n).toString(36)}${crypto.randomUUID().slice(0, 4)}`;

type Def = { name: string; x: number; z: number; w: number; d: number; floors: Slot[][] };

const isGeneric = (s: Slot) => !s.match || s.match.source === ".";

/**
 * Vult de vaste ruimtes met lokalen van de school: eerst de ruimtes met een herkenbare naam
 * (keuken, verpakking, sporthal), daarna de gewone klaslokalen met wat overblijft.
 */
function place(defs: Def[], free: Room[]): PlanBuilding[] {
  const chosen = new Map<Slot, Room>();
  for (const pass of [false, true]) {
    for (const def of defs)
      for (const slots of def.floors)
        for (const s of slots) {
          if (!s.match || isGeneric(s) !== pass) continue;
          const i = free.findIndex((r) => s.match!.test(`${r.name} ${r.type}`.toLocaleLowerCase("nl")));
          if (i >= 0) chosen.set(s, free.splice(i, 1)[0]);
        }
  }
  return defs.map((def) => ({
    id: sid("geb"),
    name: def.name,
    x: def.x,
    z: def.z,
    w: def.w,
    d: def.d,
    floors: def.floors.map((slots, level) => ({
      level,
      name: floorName(level),
      places: slots.map((s): PlanPlace => {
        const room = chosen.get(s);
        const kind = room && s.kind === "klas" ? kindForRoom(room) : s.kind;
        return { id: sid("p"), label: room?.name ?? s.label, kind, room_id: room?.id ?? null, x: s.x, z: s.z, w: s.w, d: s.d };
      }),
    })),
  }));
}

const building = (name: string, x: number, z: number, w: number, d: number, floors: Slot[][]): Def => ({ name, x, z, w, d, floors });

/**
 * BuSO Woudlucht, Prosperdreef 3 in Heverlee: een campus in het groen tegen het Heverleebos.
 * Wat vaststaat (website van de school): het secretariaat als centrale plek, een grootkeuken die
 * elke dag kookt, het atelier verpakking, de tuinbouwopleiding die groenten kweekt voor de keuken,
 * LO, de nieuwe gebouwen voor de verschillende doelgroepen en de bezoekersingang aan de Prosperdreef.
 * De ligging van de gebouwen is een schets: na te kijken met iemand van de school.
 */
function woudlucht(rooms: Room[]): SitePlan {
  const free = [...rooms];

  // Het hoofdgebouw aan de Prosperdreef: onthaal, secretariaat, refter en grootkeuken.
  const main = building(
    "Hoofdgebouw",
    46,
    84,
    48,
    17,
    [
      [
        { label: "Onthaal", kind: "gang", x: 0, z: 10, w: 8, d: 7 },
        { label: "Secretariaat", kind: "kantoor", x: 0, z: 0, w: 8, d: 10, match: /secretariaat|onthaal/ },
        { label: "Directie", kind: "kantoor", x: 8, z: 0, w: 6, d: 7, match: /directie/ },
        { label: "Zorgteam", kind: "kantoor", x: 14, z: 0, w: 6, d: 7, match: /zorg|clb|leerlingbegeleiding/ },
        { label: "Leraarskamer", kind: "kantoor", x: 20, z: 0, w: 8, d: 7, match: /leraarskamer|personeel/ },
        { label: "Gang", kind: "gang", x: 8, z: 7, w: 40, d: 3 },
        { label: "Refter", kind: "refter", x: 8, z: 10, w: 20, d: 7, match: /refter|eetzaal/ },
        { label: "Grootkeuken", kind: "keuken", x: 28, z: 0, w: 14, d: 7, match: /grootkeuken|horeca/ },
        { label: "Sanitair", kind: "sanitair", x: 42, z: 0, w: 6, d: 7 },
        { label: "Trap", kind: "trap", x: 44, z: 10, w: 4, d: 7 },
        { label: "Berging keuken", kind: "overig", x: 28, z: 10, w: 16, d: 7 },
      ],
      [
        { label: "Trap", kind: "trap", x: 44, z: 10, w: 4, d: 7 },
        { label: "Gang", kind: "gang", x: 0, z: 7, w: 48, d: 3 },
        { label: "Sanitair", kind: "sanitair", x: 42, z: 0, w: 6, d: 7 },
        { label: "Vergaderzaal", kind: "kantoor", x: 0, z: 0, w: 10, d: 7, match: /vergader/ },
        { label: "Computerklas", kind: "vaklokaal", x: 10, z: 0, w: 10, d: 7, match: /computer|ict|pc/ },
        { label: "Klaslokaal", kind: "klas", x: 20, z: 0, w: 11, d: 7, match: /./ },
        { label: "Klaslokaal", kind: "klas", x: 31, z: 0, w: 11, d: 7, match: /./ },
        { label: "Klaslokaal", kind: "klas", x: 0, z: 10, w: 11, d: 7, match: /./ },
        { label: "Klaslokaal", kind: "klas", x: 11, z: 10, w: 11, d: 7, match: /./ },
        { label: "Klaslokaal", kind: "klas", x: 22, z: 10, w: 11, d: 7, match: /./ },
        { label: "Klaslokaal", kind: "klas", x: 33, z: 10, w: 11, d: 7, match: /./ },
      ],
    ],
  );

  // De ateliers en de praktijkruimtes, dicht bij de laadkade.
  const workshops = building(
    "Ateliers",
    104,
    54,
    40,
    26,
    [
      [
        { label: "Atelier verpakking", kind: "atelier", x: 0, z: 0, w: 20, d: 12, match: /verpak/ },
        { label: "Atelier onderhoud", kind: "atelier", x: 20, z: 0, w: 20, d: 12, match: /onderhoud|schoonmaak|poets/ },
        { label: "Gang", kind: "gang", x: 0, z: 12, w: 40, d: 3 },
        { label: "Atelier hout", kind: "atelier", x: 0, z: 15, w: 14, d: 11, match: /hout|schrijnwerk|meubel/ },
        { label: "Atelier", kind: "atelier", x: 14, z: 15, w: 14, d: 11, match: /atelier|techniek|metaal|werkplaats|\bbouw|\blassen\b/ },
        { label: "Leskeuken", kind: "keuken", x: 28, z: 15, w: 12, d: 11, match: /keuken|kook|voeding|horeca/ },
      ],
    ],
  );

  // Sporthal met kleedkamers.
  const sport = building(
    "Sporthal",
    6,
    34,
    30,
    34,
    [
      [
        { label: "Sporthal", kind: "sport", x: 0, z: 0, w: 30, d: 24, match: /sport|turn|gym|\blo\b|lichamelijke/ },
        { label: "Kleedkamers", kind: "sanitair", x: 0, z: 24, w: 12, d: 10 },
        { label: "Turnzaal", kind: "sport", x: 12, z: 24, w: 18, d: 10, match: /sport|turn|gym|\blo\b|lichamelijke|bewegings/ },
      ],
    ],
  );

  // Serres voor tuinbouw.
  const greenhouse = building(
    "Serres",
    112,
    14,
    28,
    12,
    [
      [
        { label: "Serre", kind: "atelier", x: 0, z: 0, w: 16, d: 12, match: /serre|tuin|groen|plant/ },
        { label: "Tuinberging", kind: "atelier", x: 16, z: 0, w: 12, d: 12, match: /serre|tuin|groen|plant/ },
      ],
    ],
  );

  const [main_, workshops_, sport_, greenhouse_] = place([main, workshops, sport, greenhouse], free);

  // De nieuwe gebouwen met de klassen van OV1, OV2 en OV3: alles wat nog geen plaats heeft.
  const classes = corridorBuilding("Nieuwe gebouwen", free.splice(0), { x: 46, z: 20, perRow: 5, minSlots: 16, maxFloors: 4, extraLabel: "Klaslokaal" });

  const ground: GroundArea[] = [
    { id: sid("g"), kind: "gras", x: 0, z: 0, w: 150, d: 118 },
    { id: sid("g"), kind: "bos", label: "Heverleebos", x: 0, z: 0, w: 150, d: 10 },
    { id: sid("g"), kind: "bos", x: 0, z: 10, w: 40, d: 22 },
    { id: sid("g"), kind: "bos", x: 144, z: 10, w: 6, d: 96 },
    { id: sid("g"), kind: "bos", x: 0, z: 70, w: 40, d: 36 },
    { id: sid("g"), kind: "moestuin", label: "Moestuin", x: 106, z: 28, w: 36, d: 20 },
    { id: sid("g"), kind: "speelplaats", label: "Speelplaats", x: 46, z: 44, w: 52, d: 32 },
    { id: sid("g"), kind: "sportveld", label: "Sportveld", x: 104, z: 84, w: 38, d: 20 },
    { id: sid("g"), kind: "pad", x: 66, z: 76, w: 6, d: 8 },
    { id: sid("g"), kind: "pad", x: 40, z: 106, w: 104, d: 3 },
    { id: sid("g"), kind: "parking", label: "Parking", x: 0, z: 106, w: 40, d: 12 },
    { id: sid("g"), kind: "straat", label: "Prosperdreef", x: 0, z: 118, w: 150, d: 9 },
  ];

  return {
    buildings: [main_, classes, workshops_, sport_, greenhouse_],
    ground,
    entrances: [
      { label: "Ingang bezoekers (Prosperdreef)", x: 50, z: 101 },
      { label: "Ingang speelplaats", x: 69, z: 76 },
    ],
    draft: true,
  };
}

export const siteTemplates: SiteTemplate[] = [
  {
    key: "woudlucht",
    name: "BuSO Woudlucht (Heverlee)",
    source:
      "Gebaseerd op wat de school zelf vertelt: secretariaat, grootkeuken, atelier verpakking, tuinbouw, sport en de nieuwe gebouwen, in het groen aan de Prosperdreef. De ligging is een schets die je in de editor juist zet.",
    matches: (name) => /woudlucht/i.test(name),
    build: woudlucht,
  },
];

/** Het model dat bij deze school past, als we er een hebben. */
export const templateFor = (schoolName: string): SiteTemplate | undefined => siteTemplates.find((t) => t.matches(schoolName));
