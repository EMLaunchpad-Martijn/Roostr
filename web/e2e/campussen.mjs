// End-to-end controle van campussen: lokalen en klassen met een campus inlezen en
// aanvullen, de melding bij een lokaal zonder campus, een rooster waarin niemand
// zonder pauze van campus wisselt, de verplaatsingen in Kwaliteit en de uitleg bij
// zelf plannen.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/campussen.mjs [map voor screenshots]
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
  await page.getByRole("button", { name: "Wijzigingen bewaren" }).waitFor({ state: "detached" });
};
const paste = async (text, button, done) => {
  await page.getByRole("button", { name: "Importeren uit Excel of CSV" }).click();
  await page.getByLabel("Geplakte gegevens").fill(text);
  await page.getByRole("button", { name: button }).click();
  await page.getByText(done).waitFor();
  await page.getByRole("button", { name: "Sluiten" }).click();
};

await page.goto(`${base}/login?mode=registreren`);
await page.getByLabel("Naam").fill("Cas Campus");
await page.getByLabel("E-mailadres").fill(`cas-campus-${stamp}@example.com`);
await page.getByLabel("Wachtwoord").fill("geheim-wachtwoord-1");
await page.getByRole("button", { name: "Account maken" }).click();
await page.waitForURL(/\/scholen$/);
await page.getByLabel("Naam van de school").fill("Scholengroep Twee Oevers");
await page.getByLabel(/Begin met de gegevens van de demoschool/).uncheck();
await page.getByRole("button", { name: "School aanmaken" }).click();
await page.waitForURL(/\/scholen\/[^/]+$/);
await page.getByRole("button", { name: "Gegevens", exact: true }).click();

// 1. Lokalen plakken met een kolom Campus. "noord" wordt de "Noord" die er al staat; de aula heeft er nog geen.
await page.getByRole("button", { name: /^Lokalen/ }).click();
await paste(
  [
    "Lokaal\tSoort\tPlaatsen\tCampus",
    "N101\tKlas\t28\tNoord",
    "N102\tKlas\t28\tNoord",
    "Z201\tKlas\t28\tZuid",
    "Z202\tKlas\t28\tZuid",
    "Labo\tLabo\t28\tZuid",
    "Sporthal\tSport\t60\tnoord",
    "Aula\tKlas\t100\t",
  ].join("\n"),
  "7 rijen importeren",
  "7 lokalen toegevoegd",
);
const roomRow = (name) => page.locator("[data-rooms] tbody tr", { has: page.locator(`input[aria-label="Naam"][value="${name}"]`) });
assert.equal(await roomRow("Sporthal").getByLabel("Campus").inputValue(), "Noord");
const summary = page.locator("[data-campus-summary]");
assert.match(await summary.innerText(), /2 campussen: Noord, Zuid\./);
assert.match(await summary.innerText(), /Eén lokaal heeft nog geen campus\./);
await shot("1-lokalen");

// 2. Klassen met een campus; 3B krijgt ze met de hand.
await page.getByRole("button", { name: /^Klassen/ }).click();
await paste("Klas\tLeerlingen\tVestiging\n1A\t24\tNoord\n1B\t24\tNoord\n3A\t22\tZuid\n3B\t22\t", "4 rijen importeren", "4 klassen toegevoegd");
const classRow = (name) => page.locator("tbody tr", { has: page.locator(`input[aria-label="Naam"][value="${name}"]`) });
assert.equal(await classRow("3A").getByLabel("Campus").inputValue(), "Zuid");
assert.equal(await classRow("3B").getByLabel("Campus").inputValue(), "");
await classRow("3B").getByLabel("Campus").selectOption("Zuid");
await shot("2-klassen");

// 3. Lesopdrachten: dezelfde leerkrachten op de twee campussen, het labo alleen op Zuid, de sporthal alleen op Noord.
const curriculum = [
  ["Nederlands", "Janssens", 5, ""],
  ["Wiskunde", "Peeters", 5, ""],
  ["Frans", "Dubois", 4, ""],
  ["Engels", "Maes", 3, ""],
  ["Natuurwetenschappen", "Claes", 2, "labo"],
  ["LO", "Willems", 2, "sport"],
  ["Geschiedenis", "Mertens", 2, ""],
  ["Godsdienst", "De Smet", 2, ""],
];
const classes = ["1A", "1B", "3A", "3B"];
const lessonRows = ["Vak\tLeerkracht\tKlas\tUren\tLokaal"];
for (const name of classes) for (const [vak, wie, uren, lokaal] of curriculum) lessonRows.push([vak, wie, name, uren, lokaal].join("\t"));
await page.getByRole("button", { name: /^Lesopdrachten/ }).click();
await paste(lessonRows.join("\n"), `${lessonRows.length - 1} rijen importeren`, `${lessonRows.length - 1} lesopdrachten toegevoegd`);
await save();

// 4. Een lokaal zonder campus wordt gemeld; met een campus verdwijnt de melding.
const problems = page.getByLabel("Problemen in de gegevens");
await problems.getByText(/Lokaal Aula heeft geen campus/).waitFor();
await shot("3-melding");
await page.getByRole("button", { name: /^Lokalen/ }).click();
await roomRow("Aula").getByLabel("Campus").fill("Zuid");
assert.doesNotMatch(await summary.innerText(), /nog geen campus/);
await save();
await page.getByRole("button", { name: /^Klassen/ }).click();
await page.getByRole("button", { name: /^Lokalen/ }).click();
assert.equal(await problems.count(), 0, "geen meldingen meer over de gegevens");

// 5. Dagindeling: wisselen kan standaard alleen in de middagpauze; de korte pauzes staan bij de lesuren.
await page.getByRole("button", { name: "Dagindeling" }).click();
const switching = page.locator("[data-campus-switch]");
assert.match(await switching.innerText(), /alleen in de middagpauze of in een vrij lesuur/);
assert.ok(await page.getByLabel("Pauze na lesuur 2").isChecked());
assert.ok(!(await page.getByLabel("Pauze na lesuur 3").isChecked()));
await page.getByText("middagpauze erna").waitFor();
await shot("4-dagindeling");

// 6. Rooster maken: niemand heeft twee lesuren na elkaar op een andere campus.
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
await page.getByLabel("Rekentijd").selectOption("snel");
await page.getByRole("button", { name: "Rooster maken" }).click();
// "Nog geen volledig rooster gevonden" (de voortgang) telt niet: wacht op de uitslag zelf.
await page.getByText(/^(Beste rooster|Rooster) gevonden$/).waitFor({ timeout: 90_000 });
await page.locator("[data-lesson]").first().waitFor();
assert.equal(await page.locator("[data-conflicts]").count(), 0, "het rooster overtreedt geen regels");
const lunchAfter = 3;
const campusPerSlot = async () => {
  const cells = await page
    .locator("[role=gridcell]", { has: page.locator("[data-lesson]") })
    .evaluateAll((list) => list.map((c) => [c.dataset.slot, c.innerText]));
  return new Map(cells.map(([slot, text]) => [slot, /\((Noord|Zuid)\)/.exec(text)?.[1] ?? null]));
};
const checkSwitches = async (who) => {
  const at = await campusPerSlot();
  assert.ok([...at.values()].every(Boolean), `${who}: bij elke les staat de campus`);
  let switches = 0;
  for (const [slot, campus] of at) {
    const [day, period] = slot.split("-").map(Number);
    const next = at.get(`${day}-${period + 1}`);
    if (!next || next === campus) continue;
    switches++;
    assert.equal(period, lunchAfter, `${who} wisselt op dag ${day + 1} na lesuur ${period + 1} van campus zonder pauze`);
  }
  return { campuses: new Set(at.values()), switches };
};
// Klas 1A (Noord) moet voor natuurwetenschappen naar het labo op Zuid.
const first = await checkSwitches("1A");
assert.deepEqual([...first.campuses].sort(), ["Noord", "Zuid"]);
assert.equal(await page.locator("[data-lesson]", { hasText: "Labo (Zuid)" }).count(), 2);
await shot("5-rooster-1a");
for (const name of ["1B", "3A", "3B"]) {
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await checkSwitches(name);
}
await page.getByRole("tab", { name: "Leerkrachten" }).click();
for (const name of ["Janssens", "Peeters", "Claes", "Willems"]) {
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await checkSwitches(name);
}
await shot("6-rooster-leerkracht");

// 7. Kwaliteit telt de verplaatsingen van leerkrachten.
await page.getByRole("button", { name: "Kwaliteit", exact: true }).click();
await page.getByText("Verplaatsingen tussen campussen").first().waitFor();
await page.getByRole("columnheader", { name: "Verplaatsingen" }).waitFor();
await page.getByText("Een verplaatsing is een dag waarop een leerkracht naar een tweede campus moet.").waitFor();
await shot("7-kwaliteit");

// 8. Zelf plannen: een les naar een lesuur vlak naast een les op de andere campus kan niet, met uitleg.
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
await page.getByRole("tab", { name: "Klassen" }).click();
await page.getByRole("button", { name: /^1A/ }).click();
await page.locator("button[data-lesson]", { hasText: "Natuurwetenschappen" }).first().click();
await page.getByRole("button", { name: "Verplaatsen" }).click();
const refused = await page.locator("[data-target=kan_niet]").evaluateAll((cells) => cells.map((c) => c.dataset.slot));
let explained = null;
for (const slot of refused) {
  await page.locator(`[data-target=kan_niet][data-slot="${slot}"]`).click();
  const why = await page.locator("[data-explain=kan_niet]").innerText();
  if (/geen tijd om van campus te wisselen/.test(why)) {
    explained = why;
    await shot("8-waarom-niet");
    break;
  }
}
assert.ok(explained, `geen enkele geweigerde plek (${refused.length}) noemt de campus`);
assert.match(explained, /op campus (Noord|Zuid) en het \d+(ste|de) uur op campus (Noord|Zuid)/);
await page.keyboard.press("Escape");

// 9. Met "een korte pauze is lang genoeg" verandert de uitleg, en de keuze blijft bewaard.
await page.getByRole("button", { name: "Gegevens", exact: true }).click();
await page.getByRole("button", { name: "Dagindeling" }).click();
await switching.getByLabel("Een korte pauze is lang genoeg om van campus te wisselen").check();
assert.match(await switching.innerText(), /in de middagpauze, in een aangevinkte pauze of in een vrij lesuur/);
await save();
await page.reload();
await page.getByRole("button", { name: "Gegevens", exact: true }).click();
await page.getByRole("button", { name: "Dagindeling" }).click();
assert.ok(await switching.getByLabel("Een korte pauze is lang genoeg om van campus te wisselen").isChecked());
await page.getByRole("button", { name: /^Lokalen/ }).click();
assert.equal(await roomRow("Aula").getByLabel("Campus").inputValue(), "Zuid");

await browser.close();
console.log("Alle controles geslaagd.");
