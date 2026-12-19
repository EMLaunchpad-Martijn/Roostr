// End-to-end controle van het rooster op een telefoon: één dag tegelijk, vandaag eerst,
// een andere dag kiezen, en terug naar de hele week. Gebruikt de demoschool (geen account).
// Vereist een draaiende webapp (poort 3000) en rekendienst.
//   node e2e/telefoon.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium, devices } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const browser = await chromium.launch();
const context = await browser.newContext({ ...devices["iPhone 13"] });
const page = await context.newPage();
const shot = async (name) => shots && page.screenshot({ path: `${shots}/${name}.png` });

await page.goto(`${base}/demo`);
await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText(/^(Beste rooster|Rooster) gevonden$/).waitFor({ timeout: 90_000 });

// Eén dag: vandaag, of maandag als het weekend is.
const days = ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag"];
const weekday = await page.evaluate(() => new Date().getDay());
const today = weekday >= 1 && weekday <= 5 ? days[weekday - 1] : "Maandag";
const switcher = page.locator("[data-day-switch]");
await switcher.waitFor();
const grid = page.getByRole("grid");
// De eerste kolomkop (boven de lesuren) is leeg op het scherm; voor een schermlezer heet ze "Lesuur".
const headers = async () => (await grid.getByRole("columnheader").allInnerTexts()).filter(Boolean);
assert.deepEqual(await headers(), [today]);
assert.equal(await switcher.getByRole("button", { name: today }).getAttribute("aria-pressed"), "true");
assert.equal(await grid.getAttribute("aria-label"), "Dagrooster");
// De dag past op het scherm: niets steekt opzij uit.
const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
assert.ok(await fits(), "de pagina is niet breder dan het scherm");
const box = await grid.boundingBox();
assert.ok(box.width <= 390, `het dagrooster is ${box.width} breed`);
await shot("telefoon-1-vandaag");

// Het rooster begint binnen het eerste scherm: de lijst van klassen is een keuzelijst geworden.
const pick = page.getByLabel("Kies uit klassen");
await pick.waitFor();
assert.equal(await page.getByRole("list", { name: "Klassen" }).isVisible(), false);
await pick.selectOption({ label: "2B (32 u)" });
await page.getByRole("heading", { name: "2B" }).waitFor();
await page.getByRole("tab", { name: "Leerkrachten" }).click();
await page.getByLabel("Kies uit leerkrachten").waitFor();
await page.getByRole("tab", { name: "Klassen" }).click();
assert.ok((await switcher.boundingBox()).y < 844 * 1.5, "de keuze van dag staat hoog op de pagina");

// Een andere dag.
const other = today === "Dinsdag" ? "Donderdag" : "Dinsdag";
await switcher.getByRole("button", { name: other }).click();
assert.deepEqual(await headers(), [other]);
assert.ok((await grid.locator("[data-slot]").count()) > 0);
assert.ok(await grid.locator(`[data-slot^="${days.indexOf(other)}-"]`).first().isVisible());
if (shots) await page.screenshot({ path: `${shots}/telefoon-2-andere-dag.png`, fullPage: true });

// De hele week blijft mogelijk, met opzij schuiven.
await switcher.getByRole("button", { name: "Week" }).click();
assert.deepEqual(await headers(), days);
assert.equal(await grid.getAttribute("aria-label"), "Weekrooster");
assert.ok(await fits(), "alleen het rooster schuift, niet de pagina");
await shot("telefoon-3-week");

// Op een breed scherm is er geen keuze van dag: daar staat altijd de hele week.
await page.setViewportSize({ width: 1280, height: 900 });
await switcher.waitFor({ state: "detached" });
assert.deepEqual(await headers(), days);

// Als app op het startscherm: een manifest met naam, kleuren en pictogrammen die echt bestaan.
const manifestHref = await page.locator('link[rel="manifest"]').getAttribute("href");
assert.ok(manifestHref, "de pagina verwijst naar een manifest");
const manifest = await (await fetch(new URL(manifestHref, base))).json();
assert.equal(manifest.name, "Roostr");
assert.equal(manifest.display, "standalone");
assert.equal(manifest.start_url, "/scholen");
for (const icon of manifest.icons) {
  const res = await fetch(new URL(icon.src, base));
  assert.equal(res.status, 200, `pictogram ${icon.src}`);
  assert.equal(res.headers.get("content-type"), "image/png");
}
assert.ok(manifest.icons.some((i) => i.purpose === "maskable"));
assert.equal(await page.locator('meta[name="theme-color"]').getAttribute("content"), "#00195e");

await browser.close();
console.log("Alle controles geslaagd.");
