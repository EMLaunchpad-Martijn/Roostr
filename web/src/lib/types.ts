// Dezelfde vorm als het gegevensmodel van de solver (solver/roostr_solver/models.py).

export type Slot = { day: number; period: number };
export type Wish = { slot: Slot; weight: number };

export type TimeGrid = {
  days: string[];
  periods: string[];
  closed: Slot[];
  // Alleen voor de weergave: na welke lesuren een pauze of de middag valt.
  breaks_after?: number[];
  lunch_after?: number;
};

export type Teacher = {
  id: string;
  name: string;
  unavailable: Slot[];
  wishes: Wish[];
  max_periods_per_day?: number | null;
};

export type SchoolClass = { id: string; name: string; size: number };

export type Room = { id: string; name: string; type: string; capacity: number };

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
  cluster?: string | null;
};

export type Pin = { lesson_id: string; slot: Slot; room_id?: string | null };

export type School = {
  name: string;
  grid: TimeGrid;
  teachers: Teacher[];
  classes: SchoolClass[];
  rooms: Room[];
  lessons: Lesson[];
};

export type Problem = Omit<School, "name"> & { pins: Pin[]; time_limit_s?: number };

export type Status = "optimaal" | "goed" | "onmogelijk" | "geen_oplossing_gevonden" | "ongeldige_gegevens";

export type Issue = { code: string; message: string; refs: string[] };

export type Placement = { lesson_id: string; day: number; period: number; room_id: string };

export type Score = {
  penalty: number;
  class_gaps: number;
  class_late_starts: number;
  teacher_gaps: number;
  spread: number;
  wishes_broken: number;
};

export type Solution = {
  status: Status;
  placements: Placement[];
  score: Score | null;
  issues: Issue[];
  wall_time_s: number;
};
