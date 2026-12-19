// End-to-end controle van "Wat weegt het zwaarst?": de school kiest zelf de strafpunten
// per regel, Kwaliteit telt er meteen mee, de rekendienst krijgt ze mee en maakt een
// ander rooster, en de keuze blijft bewaard.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/voorkeuren.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

import { openData } from "./lib.mjs";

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
// Een cijfer uit een lijst met kwaliteitscijfers, bv. "Wensen niet gehaald".
const figure = async (label) => Number(await page.locator("div", { has: page.locator(`dt:text-is("${label}")`) }).last().locator("dd").innerText());
const firstPeriods = () =>
  page.locator("[role=gridcell]", { has: page.locator("[data-lesson]") }).evaluateAll((cells) => cells.map((c) => Number(c.dataset.slot.split("-")[1])));

await page.goto(`${base}/login?mode=registreren`);
await page.getByLabel("Naam").fill("Wendy Weeg");
await page.getByLabel("E-mailadres").fill(`wendy-weeg-${stamp}@example.com`);
await page.getByLabel("Wachtwoord").fill("geheim-wachtwoord-1");
await page.getByRole("button", { name: "Account maken" }).click();
await page.waitForURL(/\/scholen$/);
await page.getByLabel("Naam van de school").fill("Middenschool De Weegschaal");
await page.getByLabel(/Begin met de gegevens van de demoschool/).uncheck();
await page.getByRole("button", { name: "School aanmaken" }).click();
await page.waitForURL(/\/scholen\/[^/]+$/);
await page.getByRole("button", { name: "Gegevens", exact: true }).click();

// 1. Eén klas met vijf uur wiskunde, één per dag; de leerkracht heeft elke dag liever geen les het 1ste uur.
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

// 2. Met de standaardwaarden begint de klas elke dag het 1ste uur, tegen de wens in.
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
await page.getByLabel("Rekentijd").selectOption("snel");
await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText(/^(Beste rooster|Rooster) gevonden$/).waitFor({ timeout: 90_000 });
await page.locator("[data-lesson]").first().waitFor();
assert.deepEqual(await firstPeriods(), [0, 0, 0, 0, 0], "wiskunde staat elke dag het 1ste uur");
assert.equal(await figure("Wensen niet gehaald"), 5);
assert.equal(await figure("Klas begint later"), 0);
await page.getByRole("button", { name: "Kwaliteit", exact: true }).click();
const usual = await figure("Strafpunten");
// Vijf wensen van gewicht 3 (één strafpunt per keer), en Peeters komt elke dag voor één lesuur (4 per dag).
assert.equal(await figure("Dagen met één lesuur"), 5);
assert.equal(usual, 15 + 5 * 4, "vijf wensen van gewicht 3 en vijf dagen met één lesuur");
assert.equal(await page.locator("[data-own-weights]").count(), 0);

// 3. Voorkeuren: later beginnen telt niet mee, een wens weegt vijf keer zo zwaar.
await page.getByRole("button", { name: "Gegevens", exact: true }).click();
await page.getByRole("button", { name: "Voorkeuren" }).click();
const rule = (key) => page.locator(`[data-weight="${key}"]`);
assert.equal(await page.locator("[data-weight]").count(), 14, "zonder campussen veertien regels");
assert.equal(await page.getByLabel("Veel springuren voor één leerkracht").inputValue(), "0", "telt standaard niet mee");
assert.equal(await page.getByLabel("Vak niet elke dag op hetzelfde lesuur").inputValue(), "0", "telt standaard niet mee");
assert.equal(await page.getByLabel("Springuur voor een klas").inputValue(), "10");
assert.equal(await page.getByRole("button", { name: "Standaardwaarden terugzetten" }).count(), 0);
await page.getByLabel("Klas begint later").fill("0");
await page.getByLabel("Wens van een leerkracht of klas niet gehaald").fill("5");
assert.match(await rule("class_late_start").innerText(), /telt niet mee \(standaard 8\)/);
assert.match(await rule("wish").innerText(), /zwaarder dan standaard \(standaard 1\)/);
assert.match(await rule("class_gap").innerText(), /standaard$/);
await shot("1-voorkeuren");
await save();

// 4. Kwaliteit telt meteen met de nieuwe strafpunten, nog voor er opnieuw gerekend is.
await page.getByRole("button", { name: "Kwaliteit", exact: true }).click();
assert.equal(await figure("Strafpunten"), 5 * 15 + 5 * 4, "de wensen wegen vijf keer zo zwaar, de dagen met één lesuur niet");
const note = await page.locator("[data-own-weights]").innerText();
assert.match(note, /klas begint later telt niet mee \(standaard 8\)/);
assert.match(note, /wens van een leerkracht of klas niet gehaald 5 \(standaard 1\)/);
await shot("2-kwaliteit");

// 5. Opnieuw berekenen: de rekendienst krijgt de gewichten mee en de wens gaat nu voor.
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
const sent = page.waitForRequest((r) => r.method() === "POST" && /\/api\/solve\/jobs$/.test(new URL(r.url()).pathname));
await page.getByRole("button", { name: "Opnieuw berekenen" }).click();
assert.deepEqual((await sent).postDataJSON().problem.weights, { class_late_start: 0, wish: 5 });
await page.getByText(/^(Beste rooster|Rooster) gevonden$/).waitFor({ timeout: 90_000 });
await page.waitForFunction(() => ![...document.querySelectorAll("[role=gridcell]")].some((c) => c.dataset.slot?.endsWith("-0") && c.querySelector("[data-lesson]")));
const later = await firstPeriods();
assert.equal(later.length, 5);
assert.ok(later.every((period) => period > 0), `wiskunde staat nu op lesuren ${later.map((p) => p + 1).join(", ")}`);
assert.equal(await figure("Wensen niet gehaald"), 0);
assert.ok((await figure("Klas begint later")) >= 5, "de klas begint elke dag later, en dat kost niets meer");
await shot("3-rooster");
await page.getByRole("button", { name: "Kwaliteit", exact: true }).click();
assert.equal(await figure("Strafpunten"), 5 * 4, "alleen de dagen met één lesuur blijven, die zijn hier niet te vermijden");

// 5b. Peeters vraagt zes vrije halve dagen. Er zijn er negen (woensdagnamiddag is dicht) en met
// elke dag één lesuur zijn er vier vrij: twee te weinig, 5 strafpunten per stuk.
await page.getByRole("button", { name: "Gegevens", exact: true }).click();
await page.getByRole("button", { name: /^Leerkrachten/ }).click();
await page.getByLabel("Vrije halve dagen voor Peeters").fill("6");
await save();
await page.getByRole("button", { name: "Kwaliteit", exact: true }).click();
assert.equal(await figure("Vrije halve dagen niet gekregen"), 2);
assert.equal(await figure("Strafpunten"), 5 * 4 + 2 * 5);
await page.locator("tr", { hasText: "Peeters" }).getByRole("cell").last().waitFor();
await shot("4-vrije-halve-dagen");

// 5c. Een voorspelbaar rooster: wiskunde liefst elke dag op hetzelfde lesuur (30 per extra lesuur). Opnieuw
// berekenen verschuift liefst zo weinig mogelijk (4 per lesuur), dus het gewicht moet daar boven liggen.
await page.getByRole("button", { name: "Gegevens", exact: true }).click();
await page.getByRole("button", { name: "Voorkeuren" }).click();
await page.getByLabel("Vak niet elke dag op hetzelfde lesuur").fill("30");
await save();
await page.getByRole("button", { name: "Kwaliteit", exact: true }).click();
const extra = new Set(later).size - 1;
assert.equal(await figure("Vak op een ander lesuur"), extra);
assert.equal(await page.locator("tr", { hasText: "1A" }).locator("[data-period-changes]").getAttribute("data-period-changes"), String(extra));
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
const again = page.waitForRequest((r) => r.method() === "POST" && /\/api\/solve\/jobs$/.test(new URL(r.url()).pathname));
await page.getByRole("button", { name: "Opnieuw berekenen" }).click();
assert.equal((await again).postDataJSON().problem.weights.lesson_same_period, 30);
await page.getByText(/^(Beste rooster|Rooster) gevonden$/).waitFor({ timeout: 90_000 });
await page
  .waitForFunction(() => {
    const periods = [...document.querySelectorAll("[role=gridcell]")].filter((c) => c.querySelector("[data-lesson]")).map((c) => c.dataset.slot?.split("-")[1]);
    return periods.length === 5 && new Set(periods).size === 1;
  })
  .catch(async (error) => {
    console.log("lesuren van wiskunde:", (await firstPeriods()).join(","), "eerder:", later.join(","));
    throw error;
  });
await page.getByRole("button", { name: "Kwaliteit", exact: true }).click();
assert.equal(await figure("Vak op een ander lesuur"), 0, "wiskunde staat nu elke dag op hetzelfde lesuur");
await shot("5-zelfde-lesuur");
await page.getByRole("button", { name: "Gegevens", exact: true }).click();
await page.getByRole("button", { name: "Voorkeuren" }).click();
await page.getByLabel("Vak niet elke dag op hetzelfde lesuur").fill("0");
await save();

// 6. De keuze blijft bewaard, en terugzetten geeft de standaardwaarden.
await page.reload();
await openData(page);
await page.getByRole("button", { name: "Voorkeuren" }).click();
assert.equal(await page.getByLabel("Klas begint later").inputValue(), "0");
assert.equal(await page.getByLabel("Wens van een leerkracht of klas niet gehaald").inputValue(), "5");
await page.getByRole("button", { name: "Standaardwaarden terugzetten" }).click();
assert.equal(await page.getByLabel("Klas begint later").inputValue(), "8");
assert.equal(await page.getByLabel("Wens van een leerkracht of klas niet gehaald").inputValue(), "1");
assert.equal(await page.getByRole("button", { name: "Standaardwaarden terugzetten" }).count(), 0);
await save();

await browser.close();
console.log("Alle controles geslaagd.");
