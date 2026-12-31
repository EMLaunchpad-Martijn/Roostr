// End-to-end controle van overstappen uit een ander roosterprogramma: de exportbestanden van
// Untis (DIF-bestanden) en van aSc Timetables (XML) inlezen, er een rooster mee maken, en het rooster uit het oude programma overnemen.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/overstap.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const fixture = (name) => new URL(`../src/lib/fixtures/${name}`, import.meta.url).pathname;
const untis = ["GPU001.TXT", "GPU002.TXT", "GPU003.TXT", "GPU004.TXT", "GPU005.TXT", "GPU006.TXT", "GPU016.TXT"].map((n) => fixture(`untis/${n}`));
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: shots ? 2 : 1 });
const page = await context.newPage();
const shot = async (name) => shots && page.screenshot({ path: `${shots}/${name}.png` });
page.on("dialog", (d) => d.accept());

const count = async (section) => {
  const text = await page.getByRole("navigation", { name: "Soort gegevens" }).getByRole("button", { name: new RegExp(`^${section}`) }).innerText();
  return Number(text.replace(/\D+/g, ""));
};
const counts = async () => [await count("Lesopdrachten"), await count("Leerkrachten"), await count("Klassen"), await count("Lokalen")];
async function newSchool(name) {
  await page.goto(`${base}/scholen`);
  await page.getByLabel("Naam van de school").fill(name);
  await page.getByLabel(/Begin met de gegevens van de demoschool/).uncheck();
  await page.getByRole("button", { name: "School aanmaken" }).click();
  await page.waitForURL(/\/scholen\/[^/]+$/);
  await page.getByRole("button", { name: "Gegevens", exact: true }).click();
}
const save = async () => {
  await page.getByRole("button", { name: "Wijzigingen bewaren" }).click();
  await page.getByRole("button", { name: /^(Wijzigingen bewaren|Bezig…)$/ }).waitFor({ state: "detached" });
};
const dialog = page.getByRole("dialog");
const plan = dialog.locator("[data-workbook-plan]");
const done = dialog.locator("[data-workbook-result]");
const notes = dialog.locator("[data-import-notes]");
const planRows = () => plan.locator("tbody tr").evaluateAll((rows) => rows.map((r) => [...r.cells].map((c) => c.innerText.trim())));

await page.goto(`${base}/login?mode=registreren`);
await page.getByLabel("Naam").fill("Olga Overstap");
await page.getByLabel("E-mailadres").fill(`olga-overstap-${stamp}@example.com`);
await page.getByLabel("Wachtwoord").fill("geheim-wachtwoord-1");
await page.getByRole("button", { name: "Account maken" }).click();
await page.waitForURL(/\/scholen$/);

// 1. Untis: alle DIF-bestanden samen kiezen. Roostr zegt per bestand wat het ermee doet.
await newSchool("Middenschool De Overstap");
await page.getByRole("button", { name: "Overstappen van Untis of aSc" }).click();
await dialog.getByRole("heading", { name: "Overstappen van Untis of aSc Timetables" }).waitFor();
await shot("overstap-1-venster");

// Een bestand dat Roostr niet kent krijgt een duidelijke melding.
await dialog.getByLabel("Exportbestanden").setInputFiles({ name: "lessen.txt", mimeType: "text/plain", buffer: Buffer.from("zomaar wat tekst") });
await dialog.getByRole("alert").getByText("Roostr herkent deze bestanden niet").waitFor();

await dialog.getByLabel("Exportbestanden").setInputFiles(untis);
await plan.waitFor();
assert.deepEqual(await planRows(), [
  ["Lokalen (GPU005.TXT)", "Lokalen", "5"],
  ["Leerkrachten (GPU004.TXT)", "Leerkrachten", "5"],
  ["Klassen (GPU003.TXT)", "Klassen", "2"],
  ["Lesopdrachten (GPU002.TXT)", "Lesopdrachten", "9"],
  ["Beschikbaarheid (GPU016.TXT)", "Beschikbaarheid", "2"],
]);
await notes.getByText("1 les uit Untis is een koppeling van meerdere groepen").waitFor();
await notes.getByText("GPU001.TXT is het rooster dat Untis maakte").waitFor();
await notes.getByText("nog niet met het bestand van een echte school getest").waitFor();
await shot("overstap-2-untis-herkend");
await dialog.getByRole("button", { name: "23 rijen inlezen" }).click();
await done.waitFor();
assert.deepEqual((await done.innerText()).split("\n"), [
  "Lokalen: 5 toegevoegd",
  "Leerkrachten: 5 toegevoegd",
  "Klassen: 2 toegevoegd",
  "Lesopdrachten: 9 toegevoegd",
  "Beschikbaarheid: 2 toegevoegd",
]);
// De melding noemt het lesnummer uit Untis, niet een rij die de school nooit zag.
// Een les zonder leerkracht komt mee: de leerkracht kies je later.
await dialog.getByText("Lesopdrachten (GPU002.TXT), les 8: nog geen leerkracht, kies er later een").waitFor();
await shot("overstap-3-untis-ingelezen");
await dialog.getByRole("button", { name: "Sluiten" }).click();
assert.deepEqual(await counts(), [9, 5, 2, 5]);

// De koppeling staat als cluster in de lesopdrachten, en de É uit het Windows-bestand is heel gebleven.
const lessonRow = (subject) => page.locator("tbody tr", { has: page.locator(`input[value="${subject}"]`) });
await lessonRow("Godsdienst").waitFor();
await lessonRow("Zedenleer").waitFor();
assert.equal(await page.locator('input[value="Untis 6"]').count(), 2);
await page.getByRole("button", { name: /^Leerkrachten/ }).click();
await page.locator('input[value="Élise Dubois"]').waitFor();
await page.locator("tbody tr", { has: page.locator('input[value="Carine Claes"]') }).getByRole("button", { name: "6 u niet" }).waitFor();
await shot("overstap-4-leerkrachten");
await save();

// Nog eens dezelfde bestanden: niets komt dubbel.
await page.getByRole("button", { name: "Overstappen van Untis of aSc" }).click();
await dialog.getByLabel("Exportbestanden").setInputFiles(untis);
await plan.waitFor();
await dialog.getByRole("button", { name: "23 rijen inlezen" }).click();
await done.getByText("Lesopdrachten: 0 toegevoegd, 9 stonden er al").waitFor();
await dialog.getByRole("button", { name: "Sluiten" }).click();
assert.deepEqual(await counts(), [9, 5, 2, 5]);
await shot("overstap-4b-tweede-keer");
if (await page.getByRole("button", { name: "Wijzigingen bewaren" }).isVisible()) await save();

// Met de gegevens uit Untis maakt Roostr een rooster.
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 90_000 });
await shot("overstap-5-rooster-uit-untis");

// Het rooster dat in Untis gemaakt was, overnemen in plaats van het berekende.
const rosterDialog = page.getByRole("dialog");
const rosterFound = rosterDialog.locator("[data-roster-import]");
await page.getByRole("button", { name: "Rooster overnemen" }).click();
await rosterDialog.getByRole("heading", { name: "Rooster overnemen uit Untis of aSc Timetables" }).waitFor();
// Zonder GPU001.TXT zit het rooster er niet bij.
await rosterDialog.getByLabel("Exportbestanden met het rooster").setInputFiles(untis.filter((f) => !f.endsWith("GPU001.TXT")));
await rosterDialog.getByRole("alert").getByText("Kies ook GPU001.TXT").waitFor();
await rosterDialog.getByLabel("Exportbestanden met het rooster").setInputFiles(untis);
await rosterFound.waitFor();
assert.equal(await rosterFound.getAttribute("data-roster-import"), "24");
// De les zonder leerkracht staat niet in het rooster van Untis: dat wordt gemeld, de rest botst niet.
await rosterFound.getByText(/24 lesuren uit Untis staan klaar\. Volgens de regels van Roostr is er 1 probleem/).waitFor();
await rosterFound.getByText(/3 lesuren uit de lesopdrachten staan niet in het bestand/).waitFor();
await shot("overstap-5b-rooster-overnemen");
await rosterDialog.getByRole("button", { name: "Dit rooster tonen in plaats van het huidige" }).click();
await rosterDialog.waitFor({ state: "detached" });
await page.getByText("Dit rooster is nog niet bewaard").waitFor();
// In het rooster van Untis heeft 1A maandag het eerste uur LO in de sporthal.
const firstCell = page.locator('[data-slot="0-0"]').first();
await firstCell.getByText("Lichamelijke opvoeding").waitFor();
await firstCell.getByText("SPH").waitFor();
await shot("overstap-5c-rooster-van-untis");

// 2. aSc Timetables: één XML-bestand.
await newSchool("Middenschool De Tweede Overstap");
await page.getByRole("button", { name: "Overstappen van Untis of aSc" }).click();
await dialog.getByLabel("Exportbestanden").setInputFiles(fixture("asc.xml"));
await plan.waitFor();
assert.deepEqual(await planRows(), [
  ["Lokalen (classrooms)", "Lokalen", "6"],
  ["Leerkrachten (teachers)", "Leerkrachten", "5"],
  ["Klassen (classes)", "Klassen", "2"],
  ["Lesopdrachten (lessons)", "Lesopdrachten", "8"],
]);
await notes.getByText("Lessen voor een deel van de klas").waitFor();
await notes.getByText("aSc telt 7 lesuren per dag, de dagindeling in Roostr 8").waitFor();
await shot("overstap-6-asc-herkend");
await dialog.getByRole("button", { name: "21 rijen inlezen" }).click();
await done.waitFor();
assert.deepEqual((await done.innerText()).split("\n"), ["Lokalen: 6 toegevoegd", "Leerkrachten: 5 toegevoegd", "Klassen: 2 toegevoegd", "Lesopdrachten: 8 toegevoegd"]);
assert.equal(await dialog.getByText(/vraagt aandacht|vragen aandacht/).count(), 0);
await dialog.getByRole("button", { name: "Sluiten" }).click();
assert.deepEqual(await counts(), [8, 5, 2, 6]);
// De gebouwen uit aSc zijn campussen geworden.
await page.getByRole("button", { name: /^Lokalen/ }).click();
await page.locator("tbody tr", { has: page.locator('input[value="Sporthal"]') }).locator('input[value="Campus Zuid"]').waitFor();
await shot("overstap-7-asc-lokalen");
await save();
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 90_000 });
await shot("overstap-8-rooster-uit-asc");
await page.getByRole("button", { name: "Rooster overnemen" }).click();
await rosterDialog.getByLabel("Exportbestanden met het rooster").setInputFiles(fixture("asc.xml"));
await rosterFound.getByText("18 lesuren uit aSc Timetables staan klaar. Volgens de regels van Roostr botst er niets.").waitFor();
await rosterDialog.getByRole("button", { name: "Dit rooster tonen in plaats van het huidige" }).click();
await rosterDialog.waitFor({ state: "detached" });
await page.getByText("Dit rooster is nog niet bewaard").waitFor();
await shot("overstap-9-rooster-van-asc");

await browser.close();
console.log("Alle controles geslaagd.");
