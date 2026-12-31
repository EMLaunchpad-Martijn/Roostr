/**
 * Het logo van een school. De browser verkleint het beeld zelf (canvas) tot hoogstens LOGO_MAX_WIDTH bij
 * LOGO_MAX_HEIGHT pixels en stuurt het als data-URL in PNG of JPEG. De server aanvaardt niets anders: geen SVG
 * (dat kan scripts bevatten), geen grote bestanden.
 */

export const LOGO_MAX_WIDTH = 480;
export const LOGO_MAX_HEIGHT = 160;
/** Hoogstens zoveel bytes na het decoderen. */
export const LOGO_MAX_BYTES = 150_000;

export type LogoMime = "image/png" | "image/jpeg";

export type ParsedLogo = { mime: LogoMime; base64: string; bytes: number; width: number; height: number };

const prefixes: { mime: LogoMime; prefix: string }[] = [
  { mime: "image/png", prefix: "data:image/png;base64," },
  { mime: "image/jpeg", prefix: "data:image/jpeg;base64," },
];

/** De afmetingen die een beeld krijgt binnen het kader, zonder het groter te maken. */
export function fitLogo(width: number, height: number): { width: number; height: number } {
  if (!(width > 0) || !(height > 0)) return { width: 0, height: 0 };
  const scale = Math.min(1, LOGO_MAX_WIDTH / width, LOGO_MAX_HEIGHT / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

function decode(base64: string): Uint8Array | null {
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64) || base64.length % 4 !== 0) return null;
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

function pngSize(b: Uint8Array): { width: number; height: number } | null {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length < 24 || signature.some((v, i) => b[i] !== v)) return null;
  // Het eerste blok is IHDR: breedte en hoogte als 32-bit getallen (big-endian).
  if (String.fromCharCode(b[12], b[13], b[14], b[15]) !== "IHDR") return null;
  const read = (o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  return { width: read(16), height: read(20) };
}

function jpegSize(b: Uint8Array): { width: number; height: number } | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return null;
  let o = 2;
  while (o + 9 < b.length) {
    if (b[o] !== 0xff) return null;
    const marker = b[o + 1];
    const length = (b[o + 2] << 8) | b[o + 3];
    // SOF0..SOF15 behalve DHT (C4), JPG (C8) en DAC (CC) dragen de afmetingen.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: (b[o + 5] << 8) | b[o + 6], width: (b[o + 7] << 8) | b[o + 8] };
    }
    if (length < 2) return null;
    o += 2 + length;
  }
  return null;
}

/** Kijkt een data-URL na. Geeft het logo terug, of een foutmelding voor de beheerder. */
export function parseLogo(input: unknown): { ok: true; value: ParsedLogo } | { ok: false; error: string } {
  if (typeof input !== "string") return { ok: false, error: "Kies een afbeelding." };
  const kind = prefixes.find((p) => input.startsWith(p.prefix));
  if (!kind) return { ok: false, error: "Het logo moet een PNG- of JPEG-afbeelding zijn." };
  const base64 = input.slice(kind.prefix.length);
  // Snel weigeren voor het decoderen: base64 is ongeveer 4/3 van de bytes.
  if (base64.length > Math.ceil((LOGO_MAX_BYTES * 4) / 3) + 4) return { ok: false, error: "Het logo is te groot. Kies een kleiner bestand." };
  const bytes = decode(base64);
  if (!bytes) return { ok: false, error: "De afbeelding kon niet gelezen worden." };
  if (bytes.length > LOGO_MAX_BYTES) return { ok: false, error: "Het logo is te groot. Kies een kleiner bestand." };
  const size = kind.mime === "image/png" ? pngSize(bytes) : jpegSize(bytes);
  if (!size || size.width < 1 || size.height < 1) return { ok: false, error: "De afbeelding kon niet gelezen worden." };
  if (size.width > LOGO_MAX_WIDTH || size.height > LOGO_MAX_HEIGHT) {
    return { ok: false, error: `Het logo mag hoogstens ${LOGO_MAX_WIDTH} bij ${LOGO_MAX_HEIGHT} pixels zijn.` };
  }
  return { ok: true, value: { mime: kind.mime, base64, bytes: bytes.length, width: size.width, height: size.height } };
}

/** Een bewaard logo als data-URL voor een <img>. */
export function logoUrl(logo: { mime: string; base64: string } | null | undefined): string | null {
  if (!logo) return null;
  return `data:${logo.mime};base64,${logo.base64}`;
}
