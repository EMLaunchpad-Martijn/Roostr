// Gedeelde hulpjes voor de browsertests.
import { crc32, deflateSync } from "node:zlib";

/**
 * Opent het tabblad Gegevens. Vlak na het laden van een pagina kan een klik te vroeg komen
 * (de knoppen staan er al, maar reageren nog niet): klik daarom tot het tabblad openstaat.
 */
export async function openData(page) {
  const tab = page.getByRole("button", { name: "Gegevens", exact: true });
  const opened = page.getByRole("button", { name: /^Lesopdrachten/ });
  for (let i = 0; i < 20 && !(await opened.isVisible()); i++) {
    await tab.click();
    await opened.waitFor({ timeout: 1500 }).catch(() => {});
  }
  await opened.waitFor();
}

/**
 * Klikt op een knop die een Excel-werkmap downloadt en geeft de bestandsnaam, de namen van de
 * bladen en alle tekst uit de bladen terug.
 */
export async function downloadWorkbook(page, button) {
  const { readFile } = await import("node:fs/promises");
  const { strFromU8, unzipSync } = await import("fflate");
  const download = page.waitForEvent("download");
  await button.click();
  const file = await download;
  const parts = unzipSync(new Uint8Array(await readFile(await file.path())));
  const sheets = [...strFromU8(parts["xl/workbook.xml"]).matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1]);
  const text = Object.entries(parts)
    .filter(([name]) => name.startsWith("xl/worksheets/sheet"))
    .map(([, bytes]) => [...strFromU8(bytes).matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((m) => m[1]).join("\n"))
    .join("\n");
  return { name: file.suggestedFilename(), sheets, text, logo: Boolean(parts["xl/media/image1.png"]) };
}

/** Een PNG van 960 bij 320 pixels: donkerblauw met een gele band, groter dan Roostr bewaart. */
export function logoPng(width = 960, height = 320) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = y * (width * 3 + 1) + 1 + x * 3;
      const band = y > height * 0.4 && y < height * 0.6;
      raw.set(band ? [0xf6, 0xc9, 0x45] : [0x00, 0x19, 0x5e], o);
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/**
 * Kiest een logo op de teampagina. Vlak na het laden kan de pagina nog niet reageren op het gekozen bestand:
 * kies het daarom opnieuw tot het voorbeeld van het nieuwe logo er staat.
 */
export async function chooseLogo(page) {
  const preview = page.locator('[data-logo-preview="nieuw"] img');
  for (let i = 0; i < 10 && !(await preview.isVisible()); i++) {
    await page.getByLabel(/^(Ander )?[Ll]ogo kiezen$/).setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: logoPng() });
    await preview.waitFor({ timeout: 1500 }).catch(() => {});
  }
  await preview.waitFor();
}

/** De fouten van axe-core (WCAG 2.1 A en AA) op de pagina die nu open staat; leeg = in orde. */
export async function axeViolations(page) {
  const { readFile } = await import("node:fs/promises");
  const { createRequire } = await import("node:module");
  const source = await readFile(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(500);
  await page.addScriptTag({ content: source });
  return page.evaluate(async () => {
    const r = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }, resultTypes: ["violations"] });
    return r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`);
  });
}

/** De code van zes cijfers die een app als Microsoft Authenticator nu toont voor dit base32-geheim (RFC 6238). */
export async function totpCode(secret, time = Date.now()) {
  const { createHmac } = await import("node:crypto");
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of secret.replace(/[\s=]/g, "").toUpperCase()) bits += alphabet.indexOf(ch).toString(2).padStart(5, "0");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(time / 30_000)));
  const hmac = createHmac("sha1", key).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0xf;
  return String((hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** Wacht tot er nog minstens `seconds` seconden over zijn in de huidige periode van 30 s, zodat een code niet net verloopt. */
export async function freshTotpWindow(seconds = 5) {
  const left = 30 - (Math.floor(Date.now() / 1000) % 30);
  if (left < seconds) await new Promise((r) => setTimeout(r, (left + 1) * 1000));
}

/**
 * Wacht tot React het element gehydrateerd heeft. Wie vlak na het laden typt of klikt,
 * verliest dat anders soms: React zet de beginwaarde terug of de klik heeft nog geen handler.
 */
export async function hydrated(locator) {
  await locator.waitFor();
  await locator.evaluate(
    (el) =>
      new Promise((resolve) => {
        const ready = () => Object.keys(el).some((key) => key.startsWith("__reactFiber$") || key.startsWith("__reactProps$"));
        const check = () => (ready() ? resolve() : setTimeout(check, 25));
        check();
      }),
  );
}
