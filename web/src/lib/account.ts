// Wat er met de scholen van iemand gebeurt als die zijn of haar account verwijdert.

export type ExitMembership = {
  schoolId: string;
  schoolName: string;
  /** Is deze gebruiker beheerder van de school? */
  admin: boolean;
  /** Andere leden van de school, en hoeveel daarvan beheerder zijn. */
  otherMembers: number;
  otherAdmins: number;
};

export type AccountExit = {
  /** Scholen waar deze gebruiker de enige beheerder is en nog collega's meewerken: eerst overdragen of verwijderen. */
  blocked: ExitMembership[];
  /** Scholen waar niemand anders aan meewerkt: die verdwijnen samen met het account. */
  removed: ExitMembership[];
  /** Scholen die blijven bestaan: de gebruiker verdwijnt er alleen uit de ledenlijst. */
  left: ExitMembership[];
};

export function accountExit(memberships: ExitMembership[]): AccountExit {
  const exit: AccountExit = { blocked: [], removed: [], left: [] };
  for (const m of memberships) {
    if (m.otherMembers === 0) exit.removed.push(m);
    else if (m.admin && m.otherAdmins === 0) exit.blocked.push(m);
    else exit.left.push(m);
  }
  return exit;
}

const listNames = (names: string[]) => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} en ${names.at(-1)}`);

/** Waarom het account nog niet weg kan, in gewone taal. Leeg als niets het tegenhoudt. */
export function exitBlockMessage(blocked: ExitMembership[]): string {
  if (blocked.length === 0) return "";
  const names = listNames(blocked.map((m) => m.schoolName));
  return blocked.length === 1
    ? `Je bent de enige beheerder van ${names}. Maak eerst een collega beheerder op de teampagina, of verwijder de school.`
    : `Je bent de enige beheerder van ${names}. Maak in elke school eerst een collega beheerder, of verwijder de school.`;
}

/** Een school verlaten kan niet als enige beheerder: dan kan niemand ze nog beheren. */
export function canLeave(m: Pick<ExitMembership, "admin" | "otherAdmins" | "otherMembers">): boolean {
  return m.otherMembers > 0 && (!m.admin || m.otherAdmins > 0);
}
