// Hulpjes voor tweestapsverificatie: het geheim uit de otpauth-link halen, het leesbaar tonen,
// de reservecodes als tekstbestand en de QR-code als één SVG-pad. Zonder netwerk of database.

/** Het geheim (base32) uit een otpauth://totp/...?secret=... link, of null. */
export function totpSecretOf(uri: string): string | null {
  try {
    const url = new URL(uri);
    if (url.protocol !== "otpauth:") return null;
    const secret = url.searchParams.get("secret");
    return secret && /^[A-Z2-7]+=*$/i.test(secret) ? secret.toUpperCase().replace(/=+$/, "") : null;
  } catch {
    return null;
  }
}

/** Het geheim in groepjes van vier, om over te typen in een app zonder camera. */
export function groupSecret(secret: string): string {
  return (secret.match(/.{1,4}/g) ?? []).join(" ");
}

/** Wat de gebruiker typt als code uit de app: spaties en streepjes weg (zes cijfers). Niet voor reservecodes: daar telt het streepje. */
export function cleanCode(input: string): string {
  return input.replace(/[\s-]/g, "");
}

export function looksLikeAppCode(input: string): boolean {
  return /^\d{6}$/.test(cleanCode(input));
}

/** De reservecodes als tekstbestand om te bewaren of af te drukken. */
export function backupCodesText(codes: string[], email: string, date: string): string {
  return [
    "Reservecodes voor Roostr",
    `Account: ${email}`,
    `Gemaakt op: ${date}`,
    "",
    "Heb je je telefoon niet bij? Meld je aan met een van deze codes in plaats van de code uit je app.",
    "Elke code werkt één keer. Maak je nieuwe codes, dan werken deze niet meer.",
    "",
    ...codes,
    "",
  ].join("\r\n");
}

/**
 * Een SVG-pad voor een QR-matrix: elke rij donkere vakjes na elkaar wordt één rechthoek.
 * `matrix[y][x]` is true voor een donker vakje.
 */
export function qrPath(matrix: boolean[][]): string {
  const parts: string[] = [];
  matrix.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (!row[x]) {
        x++;
        continue;
      }
      let end = x;
      while (end < row.length && row[end]) end++;
      parts.push(`M${x} ${y}h${end - x}v1h-${end - x}z`);
      x = end;
    }
  });
  return parts.join("");
}
