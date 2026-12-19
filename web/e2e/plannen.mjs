// Handmatig plannen, kwaliteit, afdrukken en exporteren, op de demoschool (geen account nodig).
// Vereist een draaiende webapp (poort 3000) en rekendienst.
//   node e2e/plannen.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { strFromU8, unzipSync } from "fflate";

const { chromium } = createRequire(import.meta.url)("playwright");
const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: shots ? 2 : 1, acceptDownloads: true });
const shot = async (name) => shots && (await page.screenshot({ path: `${shots}/${name}.png` }));

await page.goto(`${base}/demo`);
await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText(/Beste rooster gevonden|Rooster gevonden/).waitFor({ timeout: 40_000 });

// Blokuren uit de demoschool: LO staat twee lesuren na elkaar.
const where = (subject) =>
  page.locator("[role=gridcell]", { has: page.locator("[data-lesson]", { hasText: subject }) }).evaluateAll((cells) => cells.map((c) => c.dataset.slot));
const lo = (await where("LO")).map((s) => s.split("-").map(Number));
assert.equal(lo.length, 2);
assert.equal(lo[0][0], lo[1][0], "LO staat op één dag");
assert.equal(Math.abs(lo[0][1] - lo[1][1]), 1, "LO is een blokuur");

// Een les kiezen en verplaatsen met klikken.
const muziek = page.locator("button[data-lesson]", { hasText: "Muziek" });
const [from] = await where("Muziek");
await muziek.click();
await page.getByText(/Muziek voor 1A, .* uur in /).waitFor();
await page.getByRole("button", { name: "Verplaatsen" }).click();
const kinds = await page.locator("[data-target]").evaluateAll((cells) => cells.map((c) => c.dataset.target));
assert.ok(kinds.includes("kan_niet") && (kinds.includes("goed") || kinds.includes("minder")), `doelen: ${[...new Set(kinds)]}`);
await shot("verplaatsen-doelen");

// Waarom niet? Klik op een lesuur waar het niet kan.
await page.locator("[data-target=kan_niet]").first().click();
const why = await page.locator("[data-explain=kan_niet]").innerText();
assert.match(why, /kan niet\. .{10,}/, why);
await shot("waarom-niet");
assert.deepEqual(await where("Muziek"), [from], "de les is niet verplaatst");

// Verplaatsen naar een lesuur waar het wel kan: de les verhuist en staat vast.
const target = page.locator("[data-target=goed], [data-target=minder]").first();
const to = await target.getAttribute("data-slot");
await target.click();
assert.deepEqual(await where("Muziek"), [to]);
assert.equal(await page.locator("[data-lesson][data-pinned]", { hasText: "Muziek" }).count(), 1, "verplaatste les staat vast");
assert.equal(await page.locator("[data-conflicts]").count(), 0, "geen conflicten na een toegelaten verplaatsing");
await page.getByText("Kwaliteit van dit rooster").waitFor();
await shot("na-verplaatsen");

// Ongedaan maken zet alles terug.
await page.getByRole("button", { name: "Verplaatsing ongedaan maken" }).click();
assert.deepEqual(await where("Muziek"), [from]);
assert.equal(await page.locator("[data-lesson][data-pinned]").count(), 0);

// Opnieuw doen zet de verplaatsing terug; met Ctrl+Z en Ctrl+Shift+Z (of Ctrl+Y) gaat het ook.
const muziekAt = (slot) => page.locator(`[role=gridcell][data-slot="${slot}"] [data-lesson]`, { hasText: "Muziek" }).waitFor();
await page.getByRole("button", { name: "Verplaatsing opnieuw doen" }).click();
await muziekAt(to);
assert.equal(await page.locator("[data-lesson][data-pinned]", { hasText: "Muziek" }).count(), 1, "opnieuw gedaan: de les staat weer vast");
await page.keyboard.press("Control+z");
await muziekAt(from);
await page.keyboard.press("Control+Shift+z");
await muziekAt(to);
await page.keyboard.press("Control+z");
await muziekAt(from);
await page.keyboard.press("Control+y");
await muziekAt(to);
await page.keyboard.press("Control+z");
await muziekAt(from);
assert.equal(await page.locator("[data-lesson][data-pinned]").count(), 0);

// Verslepen met de muis naar een lesuur waar het kan.
await muziek.hover();
await page.mouse.down();
const cell = page.locator(`[role=gridcell][data-slot="${to}"]`);
await cell.hover();
await page.locator("[data-target]").first().waitFor();
// Een echte muis blijft bewegen: pas na het kleuren van de lesuren weet de browser dat loslaten hier mag.
// Even wachten tot React de lesuren opnieuw getekend heeft, en dan nog een paar keer bewegen (in CI soms traag).
await page.waitForTimeout(250);
for (const position of [{ x: 12, y: 12 }, { x: 20, y: 16 }, { x: 28, y: 20 }]) {
  await cell.hover({ position });
  await page.waitForTimeout(50);
}
await cell.hover();
await shot("slepen");
await page.mouse.up();
// Het scherm werkt kort na het loslaten bij.
for (let i = 0; i < 50 && (await where("Muziek"))[0] !== to; i++) await page.waitForTimeout(100);
assert.deepEqual(await where("Muziek"), [to], "slepen verplaatst de les");

// Opnieuw berekenen met "zo weinig mogelijk wijzigen": de vastgezette les blijft staan.
await page.getByRole("button", { name: "Sluiten" }).click();
assert.ok(await page.getByLabel("Zo weinig mogelijk wijzigen").isChecked());
await page.getByRole("button", { name: "Opnieuw berekenen" }).click();
await page.getByText(/verschoven tegenover het vorige rooster/).waitFor({ timeout: 40_000 });
assert.deepEqual(await where("Muziek"), [to]);

// Alle lessen van de klas op het scherm in één keer vastzetten, en weer losmaken.
const pinShown = page.locator("[data-pin-shown]");
const before = await page.locator("[data-lesson][data-pinned]").count();
await pinShown.click();
await page.locator('[data-pin-shown="alle"]').waitFor();
const all = await page.locator("[data-lesson]").count();
assert.equal(await page.locator("[data-lesson][data-pinned]").count(), all, "elke les van de klas staat vast");
assert.ok(all > before);
await pinShown.click();
await page.locator('[data-pin-shown="geen"]').waitFor();
assert.equal(await page.locator("[data-lesson][data-pinned]").count(), 0, "losmaken haalt ook de eerder vastgezette les weg");

// Alleen 1A opnieuw berekenen: de lessen van 2A (die niets met 1A delen) blijven waar ze stonden.
const snapshot = () =>
  page.locator("[role=gridcell]").evaluateAll((cells) =>
    cells.map((c) => `${c.dataset.slot}:${[...c.querySelectorAll("[data-lesson]")].map((l) => l.textContent.trim()).join("|")}`).join(" "),
  );
await page.getByRole("button", { name: /^2A/ }).click();
await page.getByRole("heading", { name: "2A", exact: true }).waitFor();
const twoA = await snapshot();
await page.getByRole("button", { name: /^1A/ }).click();
await page.getByRole("heading", { name: "1A", exact: true }).waitFor();
const onlyButton = page.locator("[data-solve-only]");
assert.equal(await onlyButton.innerText(), "Verbeter de lessen van 1A");
await onlyButton.click();
await page.locator("[data-solve-only]:disabled").waitFor();
await page.locator("[data-solve-only]:enabled").waitFor({ timeout: 120_000 });
await page.getByText(/verschoven tegenover het vorige rooster/).first().waitFor();
assert.equal(await page.locator("[data-lesson][data-pinned]").count(), 0, "de rest stond maar voor die ene berekening vast");
// Wat verschoven is, krijgt een stippellijn (alleen in 1A, en enkel als er iets verschoof).
const movedIn1A = await page.locator("[data-lesson][data-moved]").count();
assert.equal(movedIn1A > 0, (await page.locator("[data-moved-hint]").count()) > 0, "stippellijn en uitleg horen samen");
await page.getByRole("button", { name: /^2A/ }).click();
await page.getByRole("heading", { name: "2A", exact: true }).waitFor();
assert.equal(await snapshot(), twoA, "2A staat nog net zo");
assert.equal(await page.locator("[data-lesson][data-moved]").count(), 0, "in 2A is niets verschoven");
await page.getByRole("button", { name: /^1A/ }).click();
await page.getByRole("heading", { name: "1A", exact: true }).waitFor();

// Kwaliteit per leerkracht, klas en lokaal; doorklikken opent het rooster.
await page.getByRole("button", { name: "Kwaliteit", exact: true }).click();
await page.getByRole("heading", { name: "Kwaliteit van dit rooster" }).waitFor();
const row = page.getByRole("region", { name: "Klassen" }).locator("tbody tr").first();
assert.match(await row.innerText(), /1A\s+32/);
await shot("kwaliteit");
await page.getByRole("region", { name: "Leerkrachten" }).getByRole("button", { name: "Mevr. Peeters" }).click();
await page.getByRole("heading", { name: "Mevr. Peeters" }).waitFor();

// Exporteren naar Excel: als CSV en als echte werkmap.
const download = page.waitForEvent("download");
await page.getByText("Exporteren", { exact: true }).click();
await page.getByRole("button", { name: "CSV-bestand" }).click();
const file = await download;
assert.match(file.suggestedFilename(), /^demoschool-.*-rooster\.csv$/);
const csv = await readFile(await file.path(), "utf8");
assert.ok(csv.startsWith("\uFEFFDag;Lesuur;Tijd;Vak;Klas;Leerkracht;Lokaal"));
assert.ok(csv.split("\r\n").length > 100);
const xlsxDownload = page.waitForEvent("download");
await page.getByText("Exporteren", { exact: true }).click();
await page.getByRole("button", { name: "Excel-werkmap (.xlsx)" }).click();
const xlsx = await xlsxDownload;
assert.match(xlsx.suggestedFilename(), /^demoschool-.*-rooster\.xlsx$/);
const parts = unzipSync(new Uint8Array(await readFile(await xlsx.path())));
const workbookXml = strFromU8(parts["xl/workbook.xml"]);
for (const name of ["Alle lessen", "Per klas", "Per leerkracht", "Per lokaal"]) assert.ok(workbookXml.includes(`name="${name}"`), name);
assert.ok(strFromU8(parts["xl/worksheets/sheet2.xml"]).includes("Wiskunde"), "weekrooster per klas bevat lessen");
assert.ok(parts["xl/media/image1.png"], "logo in de werkmap");

// Afdrukken: alle klassen, elk op een eigen blad.
// In plaats van het afdrukvenster: onthouden of het logo op elk blad al geladen was toen het zou openen.
await page.evaluate(() => {
  window.print = () => {
    const images = [...document.querySelectorAll("[data-print-sheets] img")];
    window.printedLogos = images.map((img) => img.complete && img.naturalWidth > 0);
  };
});
await page.getByText("Afdrukken", { exact: true }).click();
await page.getByRole("button", { name: "Alle klassen" }).click();
await page.locator("[data-print-sheets] .print-page").first().waitFor({ state: "attached" });
assert.equal(await page.locator("[data-print-sheets] .print-page").count(), 4);
await page.waitForFunction(() => window.printedLogos);
assert.deepEqual(await page.evaluate(() => window.printedLogos), [true, true, true, true], "het logo staat op elk afdrukblad");
await page.emulateMedia({ media: "print" });
const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true, path: shots ? `${shots}/klassen.pdf` : undefined });
const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
assert.equal(pages, 4, `pdf telt ${pages} pagina's`);

// Ook de bladen van alle leerkrachten en lokalen passen elk op één pagina.
for (const [label, count] of [["Alle leerkrachten", 12], ["Alle lokalen", 10]]) {
  await page.emulateMedia({ media: "screen" });
  await page.getByText("Afdrukken", { exact: true }).click();
  await page.getByRole("button", { name: label }).click();
  await page.waitForFunction((n) => document.querySelectorAll("[data-print-sheets] .print-page").length === n, count);
  await page.emulateMedia({ media: "print" });
  const sheets = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  const n = (sheets.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  assert.equal(n, count, `${label}: ${n} pagina's voor ${count} bladen`);
}

await browser.close();
console.log("Alle controles geslaagd.");
