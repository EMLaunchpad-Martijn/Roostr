// End-to-end controle van "Varianten vergelijken": drie roosters met een andere nadruk,
// naast elkaar met cijfers volgens de eigen voorkeuren, en één ervan kiezen.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/varianten.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: shots ? 2 : 1 });
const page = await context.newPage();
const shot = async (name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
page.on("dialog", (d) => d.accept());
const save = async () => {
  await page.getByRole("button", { name: "Wijzigingen bewaren" }).click();
  await page.getByRole("button", { name: /^(Wijzigingen bewaren|Bezig…)$/ }).waitFor({ state: "detached" });
};
const dialog = page.getByRole("dialog");
const paste = async (open, text, button, done) => {
  await page.getByRole("button", { name: open }).click();
  await dialog.getByLabel("Geplakte gegevens").fill(text);
  await dialog.getByRole("button", { name: button }).click();
  await dialog.getByText(done).waitFor();
  await dialog.getByRole("button", { name: "Sluiten" }).click();
};
// Wat de app naar de rekendienst stuurt, om de gewichten per variant na te kijken.
const sent = [];
page.on("request", (request) => {
  if (request.method() === "POST" && new URL(request.url()).pathname === "/api/solve/jobs") sent.push(request.postDataJSON().problem);
});

await page.goto(`${base}/login?mode=registreren`);
await page.getByLabel("Naam").fill("Vera Variant");
await page.getByLabel("E-mailadres").fill(`vera-variant-${stamp}@example.com`);
await page.getByLabel("Wachtwoord").fill("geheim-wachtwoord-1");
await page.getByRole("button", { name: "Account maken" }).click();
await page.waitForURL(/\/scholen$/);
await page.getByLabel("Naam van de school").fill("Middenschool De Driesprong");
await page.getByLabel(/Begin met de gegevens van de demoschool/).uncheck();
await page.getByRole("button", { name: "School aanmaken" }).click();
await page.waitForURL(/\/scholen\/[^/]+$/);
await page.getByRole("button", { name: "Gegevens", exact: true }).click();

// 1. Eén klas met vijf uur wiskunde, één per dag; de leerkracht heeft elke dag liever geen les het 1ste uur.
// Met de gewone voorkeuren wint de klas (ze begint het 1ste uur), met "Leerkrachten eerst" de wens.
await page.getByRole("button", { name: /^Lokalen/ }).click();
await paste("Importeren uit Excel of CSV", "Lokaal\tSoort\tPlaatsen\nK1\tKlas\t28", "1 rij importeren", "1 lokaal toegevoegd");
await page.getByRole("button", { name: /^Lesopdrachten/ }).click();
await paste("Importeren uit Excel of CSV", "Vak\tLeerkracht\tKlas\tUren\tMax per dag\nWiskunde\tPeeters\t1A\t5\t1", "1 rij importeren", "1 lesopdracht toegevoegd");
await page.getByRole("button", { name: /^Leerkrachten/ }).click();
await paste(
  "Beschikbaarheid importeren",
  ["Leerkracht\tDag\tLesuur\tSoort", ...["maandag", "dinsdag", "woensdag", "donderdag", "vrijdag"].map((day) => `Peeters\t${day}\t1\tliever niet`)].join("\n"),
  "5 rijen importeren",
  "5 rijen beschikbaarheid toegevoegd",
);
await save();

// 2. Het venster legt eerst uit wat de drie varianten zijn.
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
await page.getByLabel("Rekentijd").selectOption("snel");
await page.getByRole("button", { name: "Varianten vergelijken" }).click();
const box = page.locator("[data-variants]");
await box.getByText("Klassen eerst.").waitFor();
await box.getByText("Springuren, dagen voor één lesuur, vrije halve dagen, wensen en verplaatsingen van leerkrachten wegen vier keer zo zwaar.").waitFor();
await shot("1-uitleg");
await box.getByRole("button", { name: "Drie varianten berekenen (elk tot 20 seconden)" }).click();
await page.locator('[data-variants="klaar"]').waitFor({ timeout: 120_000 });

// 3. Elke variant rekende met haar eigen gewichten, zonder het vorige rooster als vertrekpunt.
assert.equal(sent.length, 3);
assert.equal(sent[0].weights.class_gap, 10);
assert.equal(sent[0].weights.wish, 1);
assert.deepEqual([sent[1].weights.class_gap, sent[1].weights.class_late_start, sent[1].weights.wish], [30, 24, 1]);
assert.deepEqual([sent[2].weights.class_gap, sent[2].weights.teacher_gap, sent[2].weights.wish], [10, 12, 4]);
assert.ok(sent.every((p) => !p.previous && p.time_limit_s === 20));

// 4. De tabel: cijfers volgens de eigen voorkeuren, het laagste aangeduid.
const cells = async (row) => (await box.locator(`tr[data-row="${row}"] td`).allInnerTexts()).map((t) => Number(t.trim()));
// Elke leerkracht heeft hier onvermijdelijk een dag met één lesuur (5 x 4 strafpunten in alle drie).
assert.deepEqual(await cells("single_days"), [5, 5, 5]);
assert.deepEqual(await cells("penalty"), [35, 35, 60]);
assert.deepEqual(await cells("wishes_broken"), [5, 5, 0]);
assert.deepEqual(await cells("class_late_starts"), [0, 0, 5]);
assert.equal(await box.locator('tr[data-row="spread"]').count(), 0, "een regel waar niemand op scoort, staat er niet");
assert.equal(await box.locator('tr[data-row="penalty"] [data-best]').count(), 2);
assert.equal(await box.locator('tr[data-row="wishes_broken"] [data-best]').count(), 1);
await box.locator('th[data-variant="evenwicht"]').getByText("Minste strafpunten").waitFor();
assert.equal(await box.getByText("Minste strafpunten").count(), 1);
const differences = await box.locator("[data-difference]").allInnerTexts();
assert.deepEqual(differences, ["Hetzelfde rooster.", "5 lesuren staan anders."]);
await shot("2-drie-varianten");

// 5. "Leerkrachten eerst" kiezen: het rooster staat op het scherm, nog niet bewaard, en geen les staat het 1ste uur.
await box.getByRole("button", { name: "Dit rooster gebruiken" }).nth(2).click();
await box.waitFor({ state: "detached" });
await page.getByText("Dit rooster is nog niet bewaard").waitFor();
await page.locator("[data-lesson]").first().waitFor();
const periods = await page
  .locator("[role=gridcell]", { has: page.locator("[data-lesson]") })
  .evaluateAll((cells) => cells.map((c) => Number(c.dataset.slot.split("-")[1])));
assert.equal(periods.length, 5);
assert.ok(periods.every((p) => p > 0), "de wens van de leerkracht is gehaald");
await page.getByRole("button", { name: "Bewaren" }).click();
await page.getByRole("button", { name: /^Versie 1/ }).waitFor();
await shot("3-gekozen");

await browser.close();
console.log("Alle controles geslaagd.");
