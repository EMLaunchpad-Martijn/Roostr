// End-to-end controle van botsende regels: als er geen rooster mogelijk is, toont Roostr
// welke regels niet samen kunnen, of één regel loslaten volstaat, en spring je naar de
// juiste rij in de gegevens om ze aan te passen.
// De AI-assistent krijgt dezelfde uitleg mee; zijn antwoord komt van een nagebootste
// Claude API (e2e/claude-stub.mjs) die dit script zelf start.
// Vereist een draaiende webapp (poort 3000, met ANTHROPIC_BASE_URL=http://127.0.0.1:8790), rekendienst en database.
//   node e2e/botsing.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

import { startClaudeStub } from "./claude-stub.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const stub = await startClaudeStub(8790);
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

await page.goto(`${base}/login?mode=registreren`);
await page.getByLabel("Naam").fill("Bo Botsing");
await page.getByLabel("E-mailadres").fill(`bo-botsing-${stamp}@example.com`);
await page.getByLabel("Wachtwoord").fill("geheim-wachtwoord-1");
await page.getByRole("button", { name: "Account maken" }).click();
await page.waitForURL(/\/scholen$/);
await page.getByLabel("Naam van de school").fill("Middenschool De Knoop");
await page.getByLabel(/Begin met de gegevens van de demoschool/).uncheck();
await page.getByRole("button", { name: "School aanmaken" }).click();
await page.waitForURL(/\/scholen\/[^/]+$/);
await page.getByRole("button", { name: "Gegevens", exact: true }).click();

// 1. Eén klas met vijf uur wiskunde en vijf uur Nederlands. Beide leerkrachten kunnen alleen
// op maandag, en maandag telt maar acht lesuren: elke telling klopt apart, samen lukt het niet.
await page.getByRole("button", { name: /^Lokalen/ }).click();
await paste("Importeren uit Excel of CSV", "Lokaal\tSoort\tPlaatsen\nK1\tKlas\t28", "1 rij importeren", "1 lokaal toegevoegd");
await page.getByRole("button", { name: /^Lesopdrachten/ }).click();
await paste(
  "Importeren uit Excel of CSV",
  "Vak\tLeerkracht\tKlas\tUren\nWiskunde\tPeeters\t1A\t5\nNederlands\tJanssens\t1A\t5",
  "2 rijen importeren",
  "2 lesopdrachten toegevoegd",
);
await page.getByRole("button", { name: /^Leerkrachten/ }).click();
// Woensdagnamiddag is er geen les: daar valt niets aan te duiden.
const away = [
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((p) => ["dinsdag", p]),
  ...[1, 2, 3, 4].map((p) => ["woensdag", p]),
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((p) => ["donderdag", p]),
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((p) => ["vrijdag", p]),
];
await paste(
  "Beschikbaarheid importeren",
  ["Leerkracht\tDag\tLesuur\tSoort", ...["Peeters", "Janssens"].flatMap((name) => away.map(([day, p]) => `${name}\t${day}\t${p}\tniet`))].join("\n"),
  "56 rijen importeren",
  "56 rijen beschikbaarheid toegevoegd",
);
await save();

// 2. Geen rooster mogelijk: de twee regels staan er apart, en elk van beide loslaten volstaat.
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
await page.getByText("Alle lesopdrachten passen in de week.").waitFor();
await page.getByLabel("Rekentijd").selectOption("snel");
await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText("Geen rooster mogelijk").waitFor({ timeout: 90_000 });
const clash = page.locator('[data-clash="2"]');
await clash.getByText("Deze regels kunnen niet samen:").waitFor();
const rules = clash.locator('[data-clash-rule="regel_beschikbaarheid"]');
assert.equal(await rules.count(), 2);
const peeters = rules.filter({ hasText: "Peeters is niet beschikbaar op 28 lesuren" });
const janssens = rules.filter({ hasText: "Janssens is niet beschikbaar op 28 lesuren" });
for (const rule of [peeters, janssens]) {
  assert.equal(await rule.getAttribute("data-enough"), "ja");
  await rule.getByText("Loslaten volstaat").waitFor();
  await rule.getByText("Maak deze leerkracht op meer lesuren beschikbaar.").waitFor();
}
assert.equal(await clash.locator("[data-clash-advice]").innerText(), "Eén van deze regels versoepelen volstaat. Kies welke, en bereken opnieuw.");
await shot("1-botsende-regels");

// De assistent weet wat er botst: de voorbeeldvraag gaat erover, en de uitleg zit in wat hij meekrijgt.
await page.getByRole("button", { name: "Vraag het de assistent" }).click();
const panel = page.locator("[data-assistant]");
stub.script([{ text: "Peeters en Janssens kunnen allebei alleen op maandag, en daar passen geen tien lesuren." }]);
await panel.getByRole("button", { name: "Waarom lukt het rooster niet?" }).click();
await panel.locator("[data-answer]").getByText(/kunnen allebei alleen op maandag/).waitFor();
const briefing = stub.requests[0].body.messages.at(-1).content[0].text;
assert.match(briefing, /De laatste berekening vond geen rooster\./);
assert.match(briefing, /- Peeters is niet beschikbaar op 28 lesuren \(zonder deze ene regel is er wel een rooster\)/);
assert.match(briefing, /Eén van deze regels versoepelen volstaat\./);
await panel.getByRole("button", { name: "Sluiten" }).click();

// 3. Van de regel naar de leerkracht: de rij licht op en de beschikbaarheid staat open.
await peeters.getByRole("button", { name: "Bekijken in de gegevens" }).click();
const row = page.locator("tr[data-highlight]");
await row.waitFor();
assert.equal(await row.getByLabel("Naam").inputValue(), "Peeters");
await page.getByText("Beschikbaarheid van Peeters").waitFor();
await shot("2-naar-de-leerkracht");
// Peeters kan toch op dinsdag de eerste twee lesuren: van "niet" naar "liever niet".
await page.getByRole("button", { name: "Dinsdag, lesuur 1: niet beschikbaar" }).click();
await page.getByRole("button", { name: "Dinsdag, lesuur 2: niet beschikbaar" }).click();
await page.getByRole("button", { name: "Dinsdag, lesuur 1: liever niet" }).waitFor();
await dialog.getByRole("button", { name: "Klaar" }).click();
await save();

// 4. Nu lukt het: wiskunde staat twee keer op dinsdag, de rest op maandag.
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
await page.getByRole("button", { name: /^(Rooster maken|Opnieuw berekenen)$/ }).click();
await page.getByText(/^(Beste rooster|Rooster) gevonden$/).waitFor({ timeout: 90_000 });
assert.equal(await page.locator("[data-clash]").count(), 0);
await page.locator("[data-lesson]").first().waitFor();
const days = await page
  .locator("[role=gridcell]", { has: page.locator("[data-lesson]") })
  .evaluateAll((cells) => cells.map((c) => Number(c.dataset.slot.split("-")[0])));
assert.equal(days.filter((d) => d === 0).length, 8, "maandag zit vol");
assert.equal(days.filter((d) => d === 1).length, 2, "twee lesuren op dinsdag");
await shot("3-rooster-gevonden");

// 5. Busvervoer: 1A blijft elke dag tot het laatste lesuur. De leerkrachten kunnen alleen maandag en dinsdag,
// dus dat botst, en de uitleg wijst naar de klas.
await page.getByRole("button", { name: "Gegevens", exact: true }).click();
await page.getByRole("button", { name: /^Klassen/ }).click();
const bus = page.getByLabel("1A komt met de bus: elke dag tot het laatste lesuur");
await bus.check();
assert.equal(await bus.getAttribute("data-full-days"), "ja");
await save();
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
// Het rooster op het scherm botst nu met de nieuwe regel.
await page.getByText(/Klas 1A komt met de bus en blijft de hele dag, maar heeft op (woensdag|donderdag|vrijdag) geen les/).first().waitFor();
await page.getByRole("button", { name: "Opnieuw berekenen" }).click();
await page.getByText("Geen rooster mogelijk").waitFor({ timeout: 90_000 });
const busRule = page.locator('[data-clash-rule="regel_hele_dag"]');
await busRule.waitFor();
await busRule.getByText("Klas 1A blijft elke dag tot het laatste lesuur (busvervoer)").waitFor();
await busRule.getByText(/Zet het vinkje Busvervoer van deze klas uit/).waitFor();
await shot("4-busvervoer");
await busRule.getByRole("button", { name: "Bekijken in de gegevens" }).click();
const classRow = page.locator("tr[data-highlight]");
await classRow.waitFor();
assert.equal(await classRow.getByLabel("Naam").inputValue(), "1A");
await classRow.getByLabel("1A komt met de bus: elke dag tot het laatste lesuur").uncheck();
await save();

await browser.close();
await stub.close();
console.log("Alle controles geslaagd.");
