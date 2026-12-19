// Het IP-adres van wie Roostr gebruikt, achter een proxy (zoals bij Render). Better Auth telt aanmeldingen per
// adres, maar leest x-forwarded-for alleen als daar precies één adres in staat. Bij Render staan er meerdere: de
// proxy zet zijn eigen adres achteraan. Zonder dit deelt iedereen één teller, over alle scholen heen.

/** De naam van de kop die de webapp zelf zet en die Better Auth leest. */
export const clientIpHeader = "x-roostr-client-ip";

const looksLikeIp = (value: string) => /^[0-9a-fA-F.:]{3,45}$/.test(value);

/**
 * Het adres uit x-forwarded-for, `hops` plaatsen voor het einde (het einde zijn de proxy's van de hosting zelf;
 * wat ervoor staat kan de bezoeker zelf verzonnen hebben). Met minder adressen dan dat: het eerste.
 */
export function clientIpFrom(forwardedFor: string | null, hops: number): string | null {
  if (!forwardedFor) return null;
  const list = forwardedFor
    .split(",")
    .map((ip) => ip.trim())
    .filter(Boolean);
  if (list.length === 0) return null;
  const ip = list[Math.max(0, list.length - 1 - Math.max(0, Math.floor(hops)))];
  return looksLikeIp(ip) ? ip : null;
}

/** Hoeveel proxy's van de hosting achteraan in x-forwarded-for staan (ROOSTR_PROXY_HOPS, standaard 1 voor Render). */
export function proxyHops(): number {
  const value = Number(process.env.ROOSTR_PROXY_HOPS ?? "1");
  return Number.isFinite(value) && value >= 0 ? value : 1;
}
