import data from "@/data/demo-school.json";
import buso from "@/data/demo-buso.json";
import type { CarePlan } from "./care";
import { addDays, isoDate, parseIsoDate } from "./holidays";
import type { StagePlan } from "./stages";
import type { School } from "./types";

// Een verzonnen school (1ste graad, 4 klassen) om Roostr mee uit te proberen.
export const demoSchool = data as School;

// Een verzonnen BuSO-school (opleidingsvorm 3, 4 klassen): ateliers in blokken van vier lesuren, een opvoeder bij
// sociale vaardigheden, therapeuten zonder lessen (voor de begeleiding) en een klas die op donderdag op stage is.
export const demoBuso = buso as unknown as School;

export type DemoKind = "secundair" | "buso";
export const demoKinds: DemoKind[] = ["secundair", "buso"];

/**
 * Begeleiding en stages om mee te beginnen in de BuSO-demo, zodat Begeleiding en Stages niet leeg zijn. Verzonnen
 * initialen; nog geen uren of bezoeken (die plant Roostr pas met een gepubliceerd rooster). De stages beginnen
 * over twee weken op donderdag (de stagedag van 3VZ) en duren acht weken.
 */
export function demoBusoPlans(today: string): { care: CarePlan; stages: StagePlan } {
  const date = parseIsoDate(today) ?? new Date();
  // De maandag van de week na volgende week.
  const monday = addDays(date, 14 - ((date.getUTCDay() + 6) % 7));
  const start = isoDate(addDays(monday, 3));
  const end = isoDate(addDays(monday, 3 + 7 * 7));
  return {
    care: {
      items: [
        { id: "demo-k1", staffId: "kine", label: "A.B.", classIds: ["1a"], sessions: 2, avoid: ["Zwemmen"], roomId: "kinelokaal" },
        { id: "demo-k2", staffId: "logo", label: "C.D.", classIds: ["2vz"], sessions: 1, avoid: [] },
        { id: "demo-k3", staffId: "kine", label: "E.F.", classIds: ["3vz"], sessions: 1, avoid: [], roomId: "kinelokaal" },
        // Hippotherapie: telkens twee lesuren na elkaar, alleen tijdens de periode van de stages.
        { id: "demo-k4", staffId: "kine", label: "I.J.", classIds: ["2gr"], sessions: 1, avoid: [], pair: true, from: start, until: end },
      ],
      slots: [],
      // C.D. gaat op maandagvoormiddag naar het revalidatiecentrum: geen logo op die uren.
      away: [{ id: "demo-n1", label: "C.D.", classId: "2vz", slots: [{ day: 0, period: 0 }, { day: 0, period: 1 }, { day: 0, period: 2 }] }],
    },
    stages: {
      placements: [
        { id: "demo-s1", label: "E.F.", classId: "3vz", place: "Woonzorgcentrum Zonnehof", town: "Lier", start, end, weekdays: [3], mentorId: "goossens", visits: 2, length: 2 },
        { id: "demo-s2", label: "G.H.", classId: "3vz", place: "Kinderdagverblijf Pluim", town: "Lier", start, end, weekdays: [3], mentorId: "goossens", visits: 2, length: 2 },
      ],
      visits: [],
    },
  };
}
