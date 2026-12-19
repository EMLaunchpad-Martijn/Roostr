// End-to-end controle van Mijn dag zonder internet: een keer geopend met verbinding, dan zonder
// verbinding opnieuw te bekijken (met de melding dat het een bewaarde versie is). Een pagina die nog
// nooit geopend werd, zegt dat eerlijk. Afmelden wist alles wat op het toestel bewaard is.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/offline.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const owner = { name: "Olga Offline", email: `olga-off-${stamp}@example.com`, password: "geheim-wachtwoord-1" };
const PAGES = "roostr-paginas-v1";

const browser = await chromium.launch();
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
const page = await context.newPage();
const savedPages = () => page.evaluate(async (name) => ((await caches.keys()).includes(name) ? (await (await caches.open(name)).keys()).map((k) => k.url) : []), PAGES);

// 1. Een school met de demogegevens en een gepubliceerd rooster.
await page.goto(`${base}/login?mode=registreren&next=/scholen`);
await page.getByLabel("Naam").fill(owner.name);
await page.getByLabel("E-mailadres").fill(owner.email);
await page.getByLabel("Wachtwoord").fill(owner.password);
await page.getByRole("button", { name: "Account maken" }).click();
await page.waitForURL((url) => !url.pathname.startsWith("/login"));
await page.getByLabel("Naam van de school").fill("Sint-Jozefscollege");
await page.getByLabel(/Begin met de gegevens van de demoschool/).check();
await page.getByRole("button", { name: "School aanmaken" }).click();
await page.waitForURL(/\/scholen\/[^/]+$/);
const schoolUrl = page.url();
await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await page.getByRole("button", { name: "Bewaren" }).click();
await page.getByRole("button", { name: "Publiceren" }).click();
await page.getByText("Gepubliceerd", { exact: true }).waitFor();

// 2. De dag van Mevr. Peeters openen met verbinding: de pagina wordt meteen op het toestel bewaard,
// ook al stond de service worker bij het laden nog niet klaar en laadt een klik binnen Roostr geen nieuwe pagina.
await page.goto(`${schoolUrl}/mijn-dag`);
// Pas kiezen als de pagina klaar is (anders gaat de keuze verloren).
const savedHere = (url) => page.waitForFunction((u) => document.documentElement.getAttribute("data-offline-saved") === u, url, { timeout: 20_000 });
await savedHere(page.url());
await page.getByLabel("Leerkracht").selectOption({ label: "Mevr. Peeters" });
await page.getByRole("heading", { name: "De dag van Mevr. Peeters" }).waitFor();
await page.waitForURL(/leerkracht=/);
const dayUrl = page.url();
// Een klik binnen Roostr laadt geen nieuwe pagina: de pagina bewaart zichzelf.
await savedHere(dayUrl);
assert.ok(await page.evaluate(async ([name, url]) => Boolean(await (await caches.open(name)).match(url)), [PAGES, dayUrl]), "deze dag is bewaard");
assert.equal(await page.locator("[data-offline]").count(), 0, "met verbinding geen melding");
const date = await page.locator("[data-my-day]").getAttribute("data-date");
const entries = await page.locator("[data-entry]").count();

// 3. Zonder verbinding: dezelfde dag, met de melding dat het een bewaarde versie is.
await context.setOffline(true);
await page.reload();
await page.locator("[data-offline]").waitFor({ timeout: 15_000 });
await page.getByRole("heading", { name: "De dag van Mevr. Peeters" }).waitFor();
assert.equal(await page.locator("[data-my-day]").getAttribute("data-date"), date);
assert.equal(await page.locator("[data-entry]").count(), entries, "dezelfde lessen als met verbinding");
assert.match(await page.locator("[data-offline]").innerText(), /Geen verbinding\. Je ziet Mijn dag zoals het er stond op/);
// Ook het logo staat op het toestel.
await page.waitForFunction(() => [...document.querySelectorAll("header img")].every((img) => img.complete && img.naturalWidth > 0));
await shot(page, "offline-1-mijn-dag");

// Een andere datum die nooit geopend werd: de laatst bewaarde versie van Mijn dag.
await page.goto(`${schoolUrl}/mijn-dag?datum=2031-03-04`);
await page.locator("[data-offline]").waitFor({ timeout: 15_000 });
assert.equal(await page.locator("[data-my-day]").getAttribute("data-date"), date, "toont de laatst bewaarde dag");

// Mijn week werd nog nooit geopend: dat zegt de pagina eerlijk.
const week = await page.goto(`${schoolUrl}/mijn-dag/week`);
assert.equal(week?.status(), 503);
await page.getByRole("heading", { name: "Geen verbinding" }).waitFor();
await page.getByText("Deze pagina is nog niet op dit toestel bewaard.").waitFor();
await shot(page, "offline-2-niet-bewaard");

// 4. Weer online: Mijn week openen bewaart ook die, zonder melding.
await context.setOffline(false);
await page.goto(`${schoolUrl}/mijn-dag/week`);
await page.locator("[data-my-week]").waitFor();
assert.equal(await page.locator("[data-offline]").count(), 0);
await page.waitForFunction(
  async ([name, path]) => (await (await caches.open(name)).keys()).some((k) => new URL(k.url).pathname === path),
  [PAGES, new URL(`${schoolUrl}/mijn-dag/week`).pathname],
  { timeout: 15_000 },
);
await context.setOffline(true);
await page.reload();
await page.locator("[data-offline]").waitFor({ timeout: 15_000 });
assert.match(await page.locator("[data-offline]").innerText(), /Je ziet Mijn week zoals/);
await context.setOffline(false);

// 5. Afmelden wist alles wat bewaard is: zonder verbinding is er daarna niets meer te zien.
await page.goto(schoolUrl);
assert.ok((await savedPages()).length >= 2, "voor het afmelden zijn er pagina's bewaard");
await page.getByRole("button", { name: "Afmelden" }).click();
await page.waitForURL((url) => url.pathname === "/" || url.pathname.startsWith("/login"));
await page.waitForFunction(async (name) => !(await caches.keys()).includes(name), PAGES, { timeout: 10_000 });
await context.setOffline(true);
await page.goto(dayUrl);
await page.getByText("Deze pagina is nog niet op dit toestel bewaard.").waitFor();
await context.setOffline(false);

await browser.close();
console.log("offline: alles in orde");
