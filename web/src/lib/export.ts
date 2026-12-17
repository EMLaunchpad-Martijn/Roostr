// Een rooster exporteren naar een bestand dat Excel meteen opent.
import type { SchoolData } from "./school-schema";
import type { Placement } from "./types";
import { usesWeeks } from "./weeks";

const cell = (value: string | number) => {
  const text = String(value);
  return /[;"\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

/**
 * Het rooster als CSV: één rij per les per lesuur, gesorteerd op dag en uur.
 * Met puntkomma's en een BOM, zodat Excel in België en Nederland de kolommen
 * en de accenten goed inleest.
 */
export function rosterCsv(school: SchoolData, placements: Placement[]): string {
  const lessons = new Map(school.lessons.map((l) => [l.id, l]));
  const teachers = new Map(school.teachers.map((t) => [t.id, t.name]));
  const classes = new Map(school.classes.map((c) => [c.id, c.name]));
  const rooms = new Map(school.rooms.map((r) => [r.id, r.name]));

  // De kolom Week staat er alleen bij als de school A- en B-weken gebruikt.
  const weeks = usesWeeks(school);
  const rows: (string | number)[][] = [["Dag", "Lesuur", "Tijd", "Vak", "Klas", "Leerkracht", "Lokaal", ...(weeks ? ["Week"] : [])]];
  const sorted = [...placements].sort(
    (a, b) => a.day - b.day || a.period - b.period || a.lesson_id.localeCompare(b.lesson_id),
  );
  for (const p of sorted) {
    const lesson = lessons.get(p.lesson_id);
    if (!lesson) continue;
    rows.push([
      school.grid.days[p.day] ?? "",
      p.period + 1,
      school.grid.periods[p.period] ?? "",
      lesson.subject,
      lesson.class_ids.map((id) => classes.get(id) ?? id).join(" + "),
      lesson.teacher_ids.map((id) => teachers.get(id) ?? id).join(", "),
      rooms.get(p.room_id) ?? "",
      ...(weeks ? [lesson.week ?? "elke week"] : []),
    ]);
  }
  return "\uFEFF" + rows.map((row) => row.map(cell).join(";")).join("\r\n") + "\r\n";
}

export function downloadText(filename: string, text: string, type = "text/csv;charset=utf-8") {
  downloadBlob(filename, new Blob([text], { type }));
}

/** Het liggende logo als bytes, voor in een Excel-werkmap. Lukt het ophalen niet, dan zonder logo. */
export async function fetchLogo(): Promise<Uint8Array | null> {
  try {
    const response = await fetch("/roostr-logo-liggend.png");
    return response.ok ? new Uint8Array(await response.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** "Demoschool De Linde – 1ste graad" -> "demoschool-de-linde-1ste-graad" */
export function fileSlug(name: string): string {
  return (
    name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "rooster"
  );
}
