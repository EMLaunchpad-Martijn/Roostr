// "Aan de slag": de stappen van een lege school tot een gepubliceerd rooster, en waar deze school staat.
import type { SchoolData } from "./school-schema";

export type GuideKey = "gegevens" | "nakijken" | "rooster" | "bewaren" | "publiceren";

export type GuideStep = {
  key: GuideKey;
  title: string;
  done: boolean;
  /** Wat er nu te doen is, voor de stap waar de school staat. */
  text: string;
  /** Het tabblad waar dat gebeurt. */
  tab: "gegevens" | "rooster";
};

export type GuideInput = {
  lessons: number;
  rooms: number;
  /** Hoeveel klassen er al zijn; alleen van belang zolang er geen lesopdrachten zijn. */
  classes?: number;
  /** Zijn er wijzigingen aan de gegevens die nog niet bewaard zijn? */
  dirty: boolean;
  /** Problemen in de bewaarde gegevens volgens de rekendienst; null zolang dat nog niet nagekeken is. */
  issues: number | null;
  /** Staat er een rooster op het scherm, en hoeveel regels overtreedt het? */
  hasRoster: boolean;
  conflicts: number;
  savedVersions: number;
  published: boolean;
  requireApproval: boolean;
};

/** De vijf stappen in volgorde. Een stap is pas klaar als de vorige dat ook zijn. */
export function guideSteps(input: GuideInput): GuideStep[] {
  const hasData = input.lessons > 0 && input.rooms > 0 && !input.dirty;
  const checked = hasData && input.issues === 0;
  const made = checked && input.hasRoster && input.conflicts === 0;
  const kept = input.savedVersions > 0;
  const steps: Omit<GuideStep, "done">[] = [
    {
      key: "gegevens",
      title: "Gegevens invoeren",
      tab: "gegevens",
      text:
        input.lessons === 0
          ? (input.classes ?? 0) === 0
            ? "Begin bij Gegevens met de lessentabel: typ je klassen en je vakken, vul per klas de lesuren in en kies wie het vak geeft. Heb je lijsten in Excel, dan kan je ze plakken of inlezen. Kijk ook de dagindeling na."
            : "Je klassen staan er. Vul nu in de lessentabel per klas de lesuren van elk vak in en kies wie het vak geeft. Een leerkracht kiezen mag ook later."
          : input.rooms === 0
            ? "Er zijn nog geen lokalen: elke les heeft een lokaal nodig. Voeg ze toe bij Gegevens, Lokalen, of geef daar elke klas in één keer een eigen klaslokaal."
            : "Bewaar je wijzigingen aan de gegevens. Daarna kijkt Roostr ze na.",
    },
    {
      key: "nakijken",
      title: "Gegevens nakijken",
      tab: "gegevens",
      text:
        input.issues === null
          ? "Roostr kijkt de gegevens na."
          : `Roostr vond ${input.issues === 1 ? "1 probleem" : `${input.issues} problemen`} in de gegevens, bijvoorbeeld een leerkracht met meer lesuren dan er in een week passen. Bovenaan bij Gegevens staat wat er scheelt.`,
    },
    {
      key: "rooster",
      title: "Rooster maken",
      tab: "rooster",
      text: input.hasRoster
        ? `Het rooster overtreedt nog ${input.conflicts === 1 ? "1 regel" : `${input.conflicts} regels`}. Bij Rooster staat welke: verplaats die lessen of laat opnieuw berekenen.`
        : "Laat Roostr bij Rooster een rooster berekenen. Heb je al een rooster in Untis of aSc, dan kan je dat ook overnemen.",
    },
    {
      key: "bewaren",
      title: "Rooster bewaren",
      tab: "rooster",
      text: "Tevreden? Geef het rooster bij Versies een naam en bewaar het. Zo kan je later vergelijken en terugkeren.",
    },
    {
      key: "publiceren",
      title: "Publiceren",
      tab: "rooster",
      text: input.requireApproval
        ? "Vraag bij Versies de goedkeuring van de directie en publiceer daarna het rooster. Leerkrachten zien alleen het gepubliceerde rooster."
        : "Publiceer een bewaarde versie bij Versies. Leerkrachten zien alleen het gepubliceerde rooster.",
    },
  ];
  // Wie al een gepubliceerd rooster heeft, is rond, ook als er intussen aan de gegevens gewerkt wordt.
  const done = input.published ? [true, true, true, true, true] : [hasData, checked, made || kept, kept, false];
  let open = true;
  return steps.map((step, i) => {
    open = open && done[i];
    return { ...step, done: open };
  });
}

/** De stap waar de school nu staat; null als alles klaar is. */
export const currentStep = (steps: GuideStep[]): GuideStep | null => steps.find((s) => !s.done) ?? null;

export type NextStepKey = "team" | "toezichten" | "begeleiding" | "stages";

export type NextStep = {
  key: NextStepKey;
  title: string;
  done: boolean;
  text: string;
  /** De pagina waar dat gebeurt, na /scholen/[id]. */
  path: "/team" | "/toezichten" | "/begeleiding" | "/stages";
  link: string;
};

export type NextInput = {
  /** Leerkrachten uit de gegevens met een gekoppeld account. */
  linkedTeachers: number;
  /** Ingevulde toezichten (plaats en pauze). */
  dutyAssignments: number;
  /** Begeleidingen van leerlingen. */
  careItems: number;
  /** Zijn er therapeuten of begeleiders in de gegevens? Alleen dan is begeleiding een stap. */
  hasCareStaff: boolean;
  /** Stages bij Stages; zonder telt de stap alleen als de school er een teken van heeft (zie stageHint). */
  stagePlacements?: number;
  hasStageHint?: boolean;
};

/**
 * Heeft de school stages? Een vak met "stage" in de naam, of een klas die een hele lesdag niet op school is
 * (zo staat een vaste stagedag in de gegevens; een zwemuur is maar een deel van de dag).
 */
export function stageHint(data: Pick<SchoolData, "lessons" | "classes" | "grid">): boolean {
  if (data.lessons.some((l) => /stage/i.test(l.subject))) return true;
  const closed = new Set(data.grid.closed.map((s) => `${s.day}-${s.period}`));
  return data.classes.some((c) =>
    data.grid.days.some((_, day) => {
      const open = data.grid.periods.map((_, p) => p).filter((p) => !closed.has(`${day}-${p}`));
      return open.length > 0 && open.every((p) => (c.unavailable ?? []).some((u) => u.day === day && u.period === p));
    }),
  );
}

/** Na het publiceren: wat een school daarna meestal nog regelt. Leeg betekent: niets meer te doen. */
export function nextSteps(input: NextInput): NextStep[] {
  const steps: NextStep[] = [
    {
      key: "team",
      title: "Collega's uitnodigen",
      done: input.linkedTeachers > 0,
      text: "Nodig je collega's uit. Een leerkracht met een account ziet het eigen rooster, geeft wensen door en ziet vervangingen en toezichten.",
      path: "/team",
      link: "Naar Team",
    },
    {
      key: "toezichten",
      title: "Toezichten verdelen",
      done: input.dutyAssignments > 0,
      text: "Kies de plaatsen voor toezicht (speelplaats, refter, poort) en laat Roostr ze eerlijk verdelen over wie die dag op school is.",
      path: "/toezichten",
      link: "Naar Toezichten",
    },
  ];
  if (input.hasCareStaff || input.careItems > 0) {
    steps.push({
      key: "begeleiding",
      title: "Begeleiding inplannen",
      done: input.careItems > 0,
      text: "Haalt een therapeut of begeleider leerlingen uit de klas (kine, logopedie, zorg)? Plan die uren in, zonder lessen die ze niet mogen missen.",
      path: "/begeleiding",
      link: "Naar Begeleiding",
    });
  }
  if (input.hasStageHint || (input.stagePlacements ?? 0) > 0) {
    steps.push({
      key: "stages",
      title: "Stages en stagebezoeken",
      done: (input.stagePlacements ?? 0) > 0,
      text: "Zet bij Stages wie waar stage loopt. Roostr stelt stagebezoeken voor op momenten dat de begeleider vrij is, en de begeleiding van die leerling valt op een stagedag weg.",
      path: "/stages",
      link: "Naar Stages",
    });
  }
  return steps;
}
