/**
 * De rondleiding voor wie net een account heeft: een paar korte stappen die uitleggen hoe Roostr werkt. Wie zelf een
 * school begint, krijgt de weg van een lege school naar een gepubliceerd rooster; wie een rooster maakt in een school
 * die al bestaat, krijgt dezelfde weg zonder het aanmaken; een collega (leerkracht, directie, begeleider) krijgt wat
 * die zelf met Roostr doet.
 */
import { can, type RoleName } from "./permissions";

export type TutorialKind = "nieuw" | "roostermaker" | "collega";
export type TutorialStep = { title: string; text: string };

/** Rollen per school, zoals Better Auth ze bewaart (meer rollen met een komma ertussen). */
export function tutorialKind(roles: string[]): TutorialKind {
  if (roles.length === 0) return "nieuw";
  const all = roles.flatMap((r) => r.split(",").map((x) => x.trim()));
  return all.some((r) => can(r as RoleName, "rooster", "berekenen")) ? "roostermaker" : "collega";
}

const data: TutorialStep = {
  title: "Je gegevens invoeren",
  text: "Bij Gegevens vul je de lessentabel in: per klas de vakken, hoeveel lesuren en wie ze geeft. Staat je lessentabel al in Excel? Plak ze dan in één keer. Daarna duid je aan wanneer leerkrachten en lokalen niet beschikbaar zijn.",
};
const compute: TutorialStep = {
  title: "Het rooster laten berekenen",
  text: "Met Rooster maken puzzelt Roostr een rooster dat alle regels volgt: geen dubbele lessen, niet op uren waarop iemand niet kan. Bij Voorkeuren kies je wat het zwaarst weegt, zoals weinig springuren. Een les verplaatsen kan je zelf, met de muis.",
};
const publish: TutorialStep = {
  title: "Bewaren, publiceren en je team uitnodigen",
  text: "Tevreden? Bewaar het rooster, laat het eventueel goedkeuren door de directie en publiceer het. Nodig bij Team je collega's uit: zij zien dan hun eigen rooster, geven wensen door en zien hun vervangingen.",
};
const help: TutorialStep = {
  title: "Hulp als je ze nodig hebt",
  text: "De gids Aan de slag bovenaan je rooster zegt telkens wat de volgende stap is. Bij Hulp vind je uitleg over elk onderdeel. Staat de assistent aan, dan beantwoordt die ook vragen over je rooster.",
};

const steps: Record<TutorialKind, TutorialStep[]> = {
  nieuw: [
    {
      title: "Welkom bij Roostr",
      text: "Met Roostr maak je samen het lessenrooster van je school en plan je de dagelijkse werking: vervangingen, toezichten, begeleiding. In zes korte stappen zie je hoe het werkt.",
    },
    {
      title: "Je school aanmaken",
      text: "Rechts maak je je school aan. Roostr vraagt meteen hoeveel lesuren je hebt, of de woensdagnamiddag vrij is, welke klassen er zijn en of de Vlaamse vakanties erin moeten. Eerst rondkijken? Kies dan de demoschool.",
    },
    data,
    compute,
    publish,
    help,
  ],
  roostermaker: [
    {
      title: "Welkom bij Roostr",
      text: "Je maakt mee het rooster van je school. In vijf korte stappen zie je hoe je van de gegevens tot een gepubliceerd rooster komt.",
    },
    data,
    compute,
    publish,
    help,
  ],
  collega: [
    {
      title: "Welkom bij Roostr",
      text: "Je school maakt haar rooster met Roostr. In vijf korte stappen zie je wat je er zelf mee doet.",
    },
    {
      title: "Je eigen dag en week",
      text: "Bij Mijn dag zie je je lessen van vandaag, met vervangingen, toezichten en wie er niet in je les is. Mijn week toont de hele week. Je rooster kan ook in je eigen agenda, zoals Outlook of je telefoon.",
    },
    {
      title: "Je wensen doorgeven",
      text: "Kan je op bepaalde uren niet, of liever niet? Geef het door met de knop Mijn wensen doorgeven bij je rooster. De roostermaker houdt er rekening mee bij het volgende rooster.",
    },
    {
      title: "Meldingen en je telefoon",
      text: "Krijg je een vervanging of verandert je rooster, dan zie je dat bij Meldingen, het belletje bovenaan. Zet je meldingen aan op je telefoon, of zet Roostr als app op je startscherm.",
    },
    {
      title: "Hulp als je ze nodig hebt",
      text: "Bij Hulp vind je uitleg over elk onderdeel. Met vragen over het rooster zelf kan je terecht bij de roostermaker van je school.",
    },
  ],
};

export const tutorialSteps = (kind: TutorialKind): TutorialStep[] => steps[kind];
