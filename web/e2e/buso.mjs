// End-to-end controle van de demoschool voor het buitengewoon secundair: een school met die demo aanmaken,
// een rooster laten berekenen, en nakijken dat de ateliers en de stage van 3VZ op donderdag erin staan.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/buso.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`${base}/login?mode=registreren&next=/scholen`);
await page.getByLabel("Naam").fill("Mia Busomaker");
await page.getByLabel("E-mailadres").fill(`mia-buso-${stamp}@example.com`);
await page.getByLabel("Wachtwoord").fill("geheim-wachtwoord-1");
await page.getByRole("button", { name: "Account maken" }).click();
await page.waitForURL((url) => !url.pathname.startsWith("/login"));

await page.getByLabel("Naam van de school").fill("BuSO De Linde");
await page.getByLabel(/Begin met de gegevens van de demoschool/).check();
await page.getByLabel("Welke demoschool").selectOption("buso");
await page.getByRole("button", { name: "School aanmaken" }).click();
await page.waitForURL(/\/scholen\/[^/]+$/);

await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
const classes = page.getByRole("list", { name: "Klassen" });
assert.deepEqual(
  (await classes.getByRole("button").allInnerTexts()).map((t) => t.split("\n")[0].trim()),
  ["1A", "2VZ", "2GR", "3VZ"],
);
const grid = page.getByRole("region", { name: "Rooster van 1A" });
await grid.getByText("Atelier hout").first().waitFor();
await grid.getByText("Atelier koken").first().waitFor();
await shot("buso-1-1a");

// 3VZ is op donderdag op stage: daar staat "niet op school", en geen les.
await classes.getByRole("button", { name: /^3VZ/ }).click();
const third = page.getByRole("region", { name: "Rooster van 3VZ" });
await third.getByText("niet op school").first().waitFor();
assert.equal(await third.getByText("niet op school").count(), 8, "de hele donderdag is 3VZ op stage");
await third.getByText("Verzorging").first().waitFor();
await shot("buso-2-3vz");

// Elke klas heeft een klastitularis, en de dag begint liefst bij haar (Kwaliteit telt de dagen die dat niet doen).
await page.getByRole("button", { name: "Kwaliteit", exact: true }).click();
const titularCells = page.locator("[data-titular-misses]");
await titularCells.first().waitFor();
assert.equal(await titularCells.count(), 4, "een kolom voor elke klas");
const misses = (await titularCells.evaluateAll((cells) => cells.map((c) => Number(c.dataset.titularMisses)))).reduce((a, b) => a + b, 0);
console.log("dagen die niet bij de klastitularis beginnen:", misses);
await page.getByRole("button", { name: "Gegevens", exact: true }).click();
await page.getByRole("button", { name: /^Klassen/ }).click();
const titular = page.getByLabel("Klastitularis van 1A");
assert.equal(await titular.locator("option:checked").innerText(), "Mevr. Claes");
await shot("buso-2b-titularis");
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();

// Snel naar: met Ctrl+K het rooster van een leerkracht openen, zonder het berekende rooster kwijt te raken.
await page.keyboard.press("Control+k");
const quick = page.locator("[data-quick-nav]");
await quick.getByRole("combobox", { name: "Snel naar" }).fill("claes");
await quick.getByRole("option", { name: /^Mevr\. Claes/ }).waitFor();
await shot("buso-3-zoeken");
await page.keyboard.press("Enter");
await page.waitForURL(/\?toon=leerkracht:/);
await page.getByRole("region", { name: "Rooster van Mevr. Claes" }).waitFor();
await page.getByText("Dit rooster is nog niet bewaard").waitFor();
await shot("buso-4-snel-naar");
// Met de knop en een ander woord voor een pagina: "ziek" vindt Vervangingen.
await page.locator("[data-quick-nav-open]").click();
await quick.getByRole("combobox", { name: "Snel naar" }).fill("ziek");
await quick.getByRole("option").first().getByText("Vervangingen").waitFor();
await page.keyboard.press("Escape");
assert.equal(await quick.isVisible(), false);

assert.deepEqual(errors, []);
await browser.close();
console.log("Alle controles geslaagd.");

async function shot(name) {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
}
