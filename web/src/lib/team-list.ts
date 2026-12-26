import { isNotStaff, parseTable } from "./import";
import { suggestTeacher } from "./wishes";
import type { Teacher } from "./types";

/** Eén collega uit een geplakte lijst: naam, e-mailadres en (als de naam past) de leerkracht in de gegevens. */
export type TeamListRow = { line: number; name: string; email: string; teacherId: string | null };
export type TeamList = { rows: TeamListRow[]; skipped: { line: number; reason: string }[]; notStaff: number };

export const MAX_TEAM_LIST = 200;

const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
/** Een e-mailadres in een cel, ook als "Naam <adres>" of "mailto:adres". */
const emailIn = (cell: string): string | null => {
  const inner = cell.match(/<([^<>]+)>/)?.[1] ?? cell;
  const clean = inner.replace(/^mailto:/i, "").trim().toLowerCase();
  return EMAIL.test(clean) ? clean : null;
};

const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const header = {
  voornaam: ["voornaam", "voornamen", "roepnaam", "first name"],
  naam: ["naam", "achternaam", "familienaam", "volledige naam", "name", "last name", "leerkracht", "collega"],
  email: ["e mail", "email", "e mailadres", "emailadres", "mail", "e mail adres"],
  rol: ["rol", "basisrol", "functie", "rollen", "ambt"],
};
const columnOf = (cells: string[], names: string[]) => cells.findIndex((c) => names.includes(plain(c)));

/** Cellen die een rol of functie zijn, geen naam (zonder kopregel). */
const ROLE_WORDS = /^(leerkracht|leraar|lerares|personeel|directie|directeur|directrice|zorg|zorgcoordinator|secretariaat|beleid|ondersteunend personeel|onderwijzend personeel|opvoeder|begeleider|kinesist|logopedist|beheerder)$/i;

/**
 * Leest een lijst met namen en e-mailadressen, bv. geplakt uit Excel of uit een gebruikerslijst van het
 * schoolplatform. Met een kopregel tellen de kolommen Voornaam, Naam, E-mail en Rol; zonder kopregel is
 * de cel met een @ het adres en de rest de naam. Leerlingen en ouders slaat het over.
 */
export function parseTeamList(text: string, teachers: Pick<Teacher, "id" | "name">[]): TeamList {
  const table = parseTable(text);
  const rows: TeamListRow[] = [];
  const skipped: TeamList["skipped"] = [];
  let notStaff = 0;
  if (table.length === 0) return { rows, skipped, notStaff };

  const first = table[0];
  const hasHeader = !first.some((c) => emailIn(c)) && columnOf(first, header.email) >= 0;
  const col = hasHeader
    ? {
        voornaam: columnOf(first, header.voornaam),
        naam: columnOf(first, header.naam),
        email: columnOf(first, header.email),
        rol: columnOf(first, header.rol),
      }
    : null;
  const seen = new Set<string>();
  const taken = new Set<string>();

  table.slice(hasHeader ? 1 : 0).forEach((cells, i) => {
    const line = i + (hasHeader ? 2 : 1);
    const role = col && col.rol >= 0 ? (cells[col.rol] ?? "") : (cells.find((c) => isNotStaff(c)) ?? "");
    if (role && isNotStaff(role)) {
      notStaff++;
      return;
    }
    const email = col ? emailIn(cells[col.email] ?? "") : (cells.map(emailIn).find((e) => e) ?? null);
    let name: string;
    if (col) {
      const first = col.voornaam >= 0 ? (cells[col.voornaam] ?? "") : "";
      const last = col.naam >= 0 ? (cells[col.naam] ?? "") : "";
      name = `${first} ${last}`.trim();
    } else {
      name = cells
        .filter((c) => c && !emailIn(c) && !ROLE_WORDS.test(c.trim()))
        .join(" ")
        .trim();
    }
    // "Naam <adres>" in één cel: de naam staat voor het adres.
    if (!name) {
      const cell = cells.find((c) => /<[^<>]+@[^<>]+>/.test(c));
      if (cell) name = cell.replace(/<[^<>]*>/, "").replace(/["']/g, "").trim();
    }
    if (!email) return skipped.push({ line, reason: name ? `${name}: geen e-mailadres` : "geen e-mailadres" });
    if (seen.has(email)) return skipped.push({ line, reason: `${email} staat er al` });
    if (rows.length >= MAX_TEAM_LIST) return skipped.push({ line, reason: `meer dan ${MAX_TEAM_LIST} collega's in één keer` });
    seen.add(email);
    // Een leerkracht hoort bij één account: past een tweede naam ook, dan kiest de roostermaker zelf.
    const suggested = name ? suggestTeacher(name, teachers) : null;
    const teacherId = suggested && !taken.has(suggested) ? suggested : null;
    if (teacherId) taken.add(teacherId);
    rows.push({ line, name: name || email, email, teacherId });
  });
  return { rows, skipped, notStaff };
}
