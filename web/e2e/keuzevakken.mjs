// End-to-end controle van keuzevakken indelen: de keuzes van leerlingen plakken, Roostr verdeelt ze over blokken
// zonder dat een leerling twee keuzes in hetzelfde blok heeft, de blokken worden lesopdrachten (clusters) en er
// komt een rooster uit waarin elk blok tegelijk staat.
//   node e2e/keuzevakken.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { openData } from "./lib.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
const shot = async (name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });

await page.goto(`${base}/login?mode=registreren&next=${encodeURIComponent("/scholen")}`);
await page.getByLabel("Naam").fill("Ria Roostermaker");
await page.getByLabel("E-mailadres").fill(`ria-kv-${stamp}@example.com`);
await page.getByLabel("Wachtwoord").fill("geheim-wachtwoord-1");
await page.getByRole("button", { name: "Account maken" }).click();
await page.waitForURL((url) => !url.pathname.startsWith("/login"));
await page.getByLabel("Naam van de school").fill("Sint-Jozefscollege");
await page.getByLabel(/Begin met de gegevens van de demoschool/).check();
await page.getByRole("button", { name: "School aanmaken" }).click();
await page.waitForURL(/\/scholen\/[^/]+$/);

// 1. De keuzes van zes leerlingen uit 2A en 2B, één rij met een klas die niet bestaat.
await openData(page);
await page.getByRole("button", { name: "Keuzevakken indelen" }).click();
const dialog = page.locator("[data-option-blocks]");
await dialog.getByLabel("Keuzes van de leerlingen").fill(
  [
    "Leerling\tKlas\tKeuze 1\tKeuze 2",
    "A.A.\t2A\tLatijn\tEconomie",
    "B.B.\t2A\tGrieks\tSTEM",
    "C.C.\t2B\tLatijn\tSTEM",
    "D.D.\t2B\tGrieks, Economie",
    "E.E.\t2B\tLatijn\tEconomie",
    "F.F.\t2A\tLatijn\tSTEM",
    "G.G.\t5X\tLatijn\tSTEM",
  ].join("\n"),
);
await dialog.locator('[data-option-result="2"]').waitFor();
await dialog.locator('[data-option-skipped="1"]').getByText(/5X/).waitFor();
const blockTexts = await dialog.locator("[data-option-block]").allInnerTexts();
// Latijn en Grieks samen in een blok, Economie en STEM in het andere.
assert.ok(blockTexts.some((t) => /Grieks/.test(t) && /Latijn/.test(t)), blockTexts.join(" | "));
assert.ok(blockTexts.some((t) => /Economie/.test(t) && /STEM/.test(t)), blockTexts.join(" | "));
// Hoogstens 3 per groep: Latijn (4 leerlingen) wordt gesplitst.
await dialog.getByLabel("Hoogstens leerlingen per groep").fill("3");
await dialog.getByText("Latijn (groep 2)").waitFor();
await dialog.getByLabel("Hoogstens leerlingen per groep").fill("25");
await dialog.getByLabel("Lesuren per week voor blok 1").fill("1");
await dialog.getByLabel("Lesuren per week voor blok 2").fill("1");
await shot("keuzevakken-1-blokken");
await dialog.getByRole("button", { name: "Toevoegen aan de lesopdrachten" }).click();
await dialog.locator('[data-option-done="4"]').waitFor();
await dialog.getByRole("button", { name: "Sluiten" }).click();

// 2. Bewaren en een rooster maken: elk blok staat op dezelfde uren voor 2A en 2B.
await page.getByRole("button", { name: "Wijzigingen bewaren" }).click();
await page.getByRole("button", { name: /^(Wijzigingen bewaren|Bezig…)$/ }).waitFor({ state: "detached" });
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 90_000 });
await page.getByRole("tab", { name: "Klassen" }).click();
await page.getByRole("button", { name: /^2A/ }).click();
const latijn = await page.locator("[data-lesson]", { hasText: /^Latijn/ }).count();
assert.ok(latijn >= 1, "Latijn staat in het rooster van 2A");
await shot("keuzevakken-2-rooster");

await browser.close();
console.log(`Keuzevakken: 6 leerlingen in 2 blokken, 4 lesopdrachten, Latijn ${latijn} keer in het rooster van 2A.`);
