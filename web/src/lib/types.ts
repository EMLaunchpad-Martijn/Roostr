// Dezelfde vorm als het gegevensmodel van de solver (solver/roostr_solver/models.py).
import type { SitePlan } from "./site-plan";
import type { Weights } from "./weights";

export type Slot = { day: number; period: number };

export type StaffRole = "leerkracht" | "begeleider" | "therapeut";
export type Wish = { slot: Slot; weight: number };

export type TimeGrid = {
  days: string[];
  periods: string[];
  closed: Slot[];
  // Na welke lesuren een pauze of de middag valt. Een blokuur loopt nooit over de middag.
  breaks_after?: number[];
  lunch_after?: number;
  // Verspringende middagpauze: de lesuren waarin ze kan vallen (minstens twee). Elke klas en leerkracht houdt er elke
  // dag één van vrij, en dat lesuur telt niet als springuur. Dan is er meestal geen vaste lunch_after.
  lunch_window?: number[];
  // Een dag (jjjj-mm-dd) in een A-week, voor scholen met A- en B-weken. Zonder: de week van 1 september.
  a_week_start?: string | null;
  // Vakanties en lesvrije dagen: de agenda slaat ze over.
  holidays?: Holiday[];
  // Aan: weken zonder lesdag tellen niet mee in de afwisseling van week A en week B.
  ab_skip_holidays?: boolean;
  // Voor scholen met campussen: van campus wisselen kan over de middag, en met dit aan ook in een korte pauze.
  campus_switch_in_break?: boolean;
};

/** Een halve dag: de lesuren tot en met de middagpauze, of die erna. */
export type DayPart = "voormiddag" | "namiddag";

/**
 * Een vakantie of lesvrije dag, van `start` tot en met `end` (jjjj-mm-dd). Met `part` is op die
 * dagen alleen de voormiddag of de namiddag vrij. Met `class_ids` geldt het alleen voor die klassen
 * (een uitstap, stage of examenperiode van een deel van de school); de rest heeft gewoon les.
 */
export type Holiday = {
  name: string;
  start: string;
  end: string;
  part?: DayPart | null;
  class_ids?: string[] | null;
  // Alleen op deze weekdagen (0 = maandag), bv. elke donderdag stage van januari tot maart. Leeg: elke dag.
  weekdays?: number[] | null;
};

export type Teacher = {
  id: string;
  name: string;
  unavailable: Slot[];
  wishes: Wish[];
  max_periods_per_day?: number | null;
  // Op hoogstens zoveel dagen les (deeltijdse leerkrachten).
  max_days_per_week?: number | null;
  // Op een dag met les minstens zoveel lesuren (harde regel): niet voor één of twee lesuren naar school.
  min_periods_per_day?: number | null;
  // Hoogstens zoveel lesuren na elkaar (harde regel); de middagpauze onderbreekt, een korte pauze niet.
  max_consecutive?: number | null;
  // Liefst minstens zoveel halve dagen per week zonder les (zachte regel); halve dagen waarop de school dicht is, tellen niet.
  free_half_days?: number | null;
  // Het eigen lokaal (vaklokaal): lessen staan daar liefst, als het lokaal past.
  home_room_id?: string | null;
  // De opdracht: hoeveel lesuren per week deze leerkracht hoort te geven. Alleen om na te kijken; de solver gebruikt het niet.
  target_hours?: number | null;
  // Wat dit personeelslid doet. Leeg = leerkracht. Een begeleider of therapeut staat vaak samen met een leerkracht in de klas.
  role?: StaffRole | null;
  // De afkorting of roostercode (bv. PEE), voor de export naar Untis en schoolplatformen. Leeg = afgeleid uit de naam.
  code?: string | null;
};

export type SchoolClass = {
  id: string;
  name: string;
  size: number;
  max_periods_per_day?: number | null;
  // Het vaste lokaal van de klas: lessen staan daar liefst, als het lokaal past.
  home_room_id?: string | null;
  // De campus waar de klas les heeft: haar lessen krijgen een lokaal op die campus als daar een passend is.
  campus?: string | null;
  // Lesuren waarop de klas niet op school is (stage, zwemmen elders): dan geen les, en geen springuur.
  unavailable?: Slot[];
  // Lesuren waarop de klas liever geen les heeft (zachte regel, telt als een wens).
  wishes?: Wish[];
  // De klastitularis (een leerkracht): elke lesdag begint liefst met een les van hem of haar (Weights.titular_first).
  titular_id?: string | null;
  // Busvervoer (harde regel): elke dag les van het eerste tot het laatste lesuur waarop de klas op school is.
  full_days?: boolean;
};

// campus: de vestiging waar het lokaal ligt; leeg als de school maar één campus heeft.
export type Room = {
  id: string;
  name: string;
  type: string;
  capacity: number;
  campus?: string | null;
  // Lesuren waarop het lokaal elke week niet beschikbaar is (bv. een sporthal die de gemeente dan gebruikt). Harde regel.
  unavailable?: Slot[];
};

export type Lesson = {
  id: string;
  subject: string;
  teacher_ids: string[];
  class_ids: string[];
  hours: number;
  room_type: string;
  room_ids?: string[] | null;
  size?: number | null;
  max_per_day?: number | null;
  // Aantal blokuren: twee lesuren na elkaar in hetzelfde lokaal.
  double_periods?: number;
  // Hoeveel lesuren elk blok telt: 2 (blokuur, standaard), 3 of 4.
  block_size?: number;
  // De blokken staan per twee op dezelfde dag (een hele praktijkdag: voormiddag en namiddag). Even aantal blokken.
  blocks_same_day?: boolean;
  cluster?: string | null;
  // Alleen in de A-week of de B-week; leeg = elke week. `hours` is het aantal uren in zo'n week.
  week?: "A" | "B" | null;
  // Deel van de dag: een voorkeur (voormiddag, namiddag) of een harde regel (enkel_…). Zie moments.ts.
  moment?: LessonMoment | null;
  // Lesuren (index, op elke dag) waarop de les nooit staat, bv. LO niet meteen na de middag. Harde regel.
  not_periods?: number[];
  // Dagen (index) waarop de les nooit staat, bv. zwemmen niet op maandag. Harde regel.
  not_days?: number[];
  // Lessen van dezelfde klas met dezelfde naam hier (bv. "sport" bij LO en zwemmen) staan nooit op dezelfde dag. Harde regel.
  day_group?: string | null;
};

export type LessonMoment = "voormiddag" | "namiddag" | "enkel_voormiddag" | "enkel_namiddag";

export type Pin = { lesson_id: string; slot: Slot; room_id?: string | null };

export type School = {
  name: string;
  grid: TimeGrid;
  teachers: Teacher[];
  classes: SchoolClass[];
  rooms: Room[];
  lessons: Lesson[];
  // Strafpunten per zachte regel, als de school ze zelf koos (zie weights.ts).
  weights?: Partial<Weights> | null;
  // De plattegrond van de school (gebouwen, verdiepingen, lokalen). Alleen voor de webapp, niet voor de solver.
  site?: SitePlan | null;
};

export type Problem = Omit<School, "name" | "site"> & {
  pins: Pin[];
  // Het vorige rooster: de solver wijzigt er dan zo weinig mogelijk aan.
  previous?: Placement[];
  time_limit_s?: number;
};

export type Status = "optimaal" | "goed" | "onmogelijk" | "geen_oplossing_gevonden" | "ongeldige_gegevens";

/** Eén regel uit een groep regels die niet samen kunnen. `enough`: lukt het rooster als je alleen deze loslaat? */
export type RuleCheck = { code: string; message: string; refs: string[]; slot?: Slot | null; enough: boolean | null };
export type Issue = { code: string; message: string; refs: string[]; slot?: Slot | null; rules?: RuleCheck[] };

export type Placement = { lesson_id: string; day: number; period: number; room_id: string };

export type Score = {
  penalty: number;
  class_gaps: number;
  class_late_starts: number;
  teacher_gaps: number;
  spread: number;
  // Bovenop spread: lesuren die het derde of een later uur van een vak op één dag zijn.
  spread_heavy?: number;
  wishes_broken: number;
  // Lesuren die niet in het eigen lokaal van de leerkracht of de klas staan.
  room_misses: number;
  // Dagen waarop een leerkracht maar één lesuur heeft.
  single_days?: number;
  // Vrije halve dagen die leerkrachten vroegen en niet krijgen.
  free_half_days_missing?: number;
  // Springuren boven de vier per week voor één leerkracht (alleen geteld als de school dat laat meetellen).
  many_gaps?: number;
  // Keren dat een les van 2 of 3 lesuren per week op twee dagen na elkaar staat.
  next_days?: number;
  // Extra lesuren van de dag waarop een vak in de week staat (een vak liefst elke dag op hetzelfde lesuur).
  period_changes?: number;
  // Lesdagen waarop een klas niet begint met een les van haar klastitularis.
  titular_misses?: number;
  // Verplaatsingen: elke extra campus waar een leerkracht op één dag les geeft.
  campus_trips?: number;
  // Lesuren van een les met een voorkeur voor de voormiddag of namiddag die in het andere deel staan.
  moment_misses?: number;
  // Lesuren die verschoven zijn tegenover het vorige rooster (alleen na herberekenen).
  changes?: number;
};

export type Solution = {
  status: Status;
  placements: Placement[];
  score: Score | null;
  issues: Issue[];
  wall_time_s: number;
  /** Hoeveel processors de berekening gemiddeld kreeg (zie cpu_used in solver/models.py); leeg als niet gemeten. */
  cpu_used?: number | null;
};

/** De stand van een berekening op de achtergrond. */
export type JobStatus = {
  id: string;
  state: "wacht" | "bezig" | "klaar";
  elapsed_s: number;
  time_limit_s: number;
  // Strafpunten van het beste rooster tot nu toe, als er al een is.
  best_penalty: number | null;
  solutions: number;
  solution: Solution | null;
};
