// End-to-end controle van blokken van drie en vier lesuren: inlezen ("2x4"), met de hand
// instellen, een rooster waarin de blokken na elkaar in één lokaal staan en niet over de
// middag lopen, de uitleg bij zelf plannen, de werkmap die de bloklengte bewaart, lessen die alleen of liefst in de voormiddag of namiddag staan, lessen die nooit op bepaalde lesuren of dagen staan, en lessen op een aparte dag.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/blokken.mjs [map voor screenshots]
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
const paste = async (text, button, done) => {
  await page.getByRole("button", { name: "Importeren uit Excel of CSV" }).click();
  await page.getByLabel("Geplakte gegevens").fill(text);
  await page.getByRole("button", { name: button }).click();
  await page.getByText(done).waitFor();
  await page.getByRole("button", { name: "Sluiten" }).click();
};

await page.goto(`${base}/login?mode=registreren`);
await page.getByLabel("Naam").fill("Bob Blok");
await page.getByLabel("E-mailadres").fill(`bob-blok-${stamp}@example.com`);
await page.getByLabel("Wachtwoord").fill("geheim-wachtwoord-1");
await page.getByRole("button", { name: "Account maken" }).click();
await page.waitForURL(/\/scholen$/);
await page.getByLabel("Naam van de school").fill("Technisch Instituut De Werf");
await page.getByLabel(/Begin met de gegevens van de demoschool/).uncheck();
await page.getByRole("button", { name: "School aanmaken" }).click();
await page.waitForURL(/\/scholen\/[^/]+$/);
await page.getByRole("button", { name: "Gegevens", exact: true }).click();

// 1. Lokalen en lesopdrachten plakken; "2x4" is twee blokken van vier lesuren.
await page.getByRole("button", { name: /^Lokalen/ }).click();
await paste("Lokaal\tSoort\tPlaatsen\nK1\tKlas\t28\nWerkplaats\tTechniek\t20\nSporthal\tSport\t60", "3 rijen importeren", "3 lokalen toegevoegd");
await page.getByRole("button", { name: /^Lesopdrachten/ }).click();
await paste(
  [
    "Vak\tLeerkracht\tKlas\tUren\tLokaal\tBlokuren\tMoment\tNiet op dag\tAparte dag",
    "Praktijk\tAerts\t3A\t8\tTechniek\t2x4",
    "Technologie\tBogaert\t3A\t3\t\t",
    "LO\tWillems\t3A\t2\tSport\t1\t\t\tsport",
    "Nederlands\tJanssens\t3A\t4\t\t",
    "Wiskunde\tPeeters\t3A\t4\t\t",
    "Engels\tMaes\t3A\t2\t\t\tliefst nm\tmaandag",
  ].join("\n"),
  "6 rijen importeren",
  "6 lesopdrachten toegevoegd",
);
const lessonRow = (subject) => page.locator("tbody tr", { has: page.locator(`input[aria-label="Vak"][value="${subject}"]`) });
assert.equal(await lessonRow("Praktijk").getByLabel("Aantal blokken").inputValue(), "2");
assert.equal(await lessonRow("Praktijk").getByLabel("Lesuren per blok").inputValue(), "4");
assert.equal(await lessonRow("LO").getByLabel("Lesuren per blok").inputValue(), "2");
assert.equal(await lessonRow("Nederlands").getByLabel("Lesuren per blok").count(), 0, "zonder blokken geen keuze voor de lengte");
// Moment van de dag: "liefst nm" uit het plakken, en Nederlands met de hand alleen in de voormiddag.
assert.equal(await lessonRow("Engels").getByLabel("Moment van Engels").inputValue(), "namiddag");
await lessonRow("Nederlands").getByLabel("Moment van Nederlands").selectOption({ label: "Alleen voormiddag" });
// Wiskunde nooit meteen na de middag: het 5de en 6de lesuur.
const notOn = lessonRow("Wiskunde").locator("details[name=niet-op-kiezer]");
await notOn.locator("summary").click();
await notOn.getByLabel(/^5de lesuur/).check();
await notOn.getByLabel(/^6de lesuur/).check();
await notOn.locator("summary").click();
assert.equal((await notOn.locator("summary").innerText()).trim(), "5, 6");
// Engels nooit op maandag (uit het plakken), Technologie met de hand nooit op dinsdag.
assert.equal(await lessonRow("Engels").locator("details[name=niet-op-kiezer]").getAttribute("data-not-days"), "0");
assert.equal((await lessonRow("Engels").locator("details[name=niet-op-kiezer] summary").innerText()).trim(), "ma");
const techNotOn = lessonRow("Technologie").locator("details[name=niet-op-kiezer]");
await techNotOn.locator("summary").click();
await techNotOn.getByLabel("Dinsdag", { exact: true }).check();
await techNotOn.locator("summary").click();
assert.equal((await techNotOn.locator("summary").innerText()).trim(), "di");
// LO (uit het plakken) en Technologie (met de hand) nooit op dezelfde dag.
assert.equal(await lessonRow("LO").getByLabel("Aparte dag voor LO").inputValue(), "sport");
await lessonRow("Technologie").getByLabel("Aparte dag voor Technologie").fill("Sport");

// 2. Technologie met de hand: één blok van drie lesuren. Vier lesuren passen niet in drie uur.
await lessonRow("Technologie").getByLabel("Aantal blokken").fill("1");
const size = lessonRow("Technologie").getByLabel("Lesuren per blok");
assert.deepEqual(await size.locator("option").allInnerTexts(), ["× 2 u", "× 3 u"]);
await size.selectOption("3");
await shot("1-lesopdrachten");
// Janssens geeft hoogstens twee lesuren na elkaar.
await page.getByRole("button", { name: /^Leerkrachten/ }).click();
await page.getByLabel("Hoogstens lesuren na elkaar voor Janssens").fill("2");
// En komt nooit voor één lesuur: minstens twee op een lesdag.
await page.getByLabel("Minstens lesuren op een lesdag voor Janssens").fill("2");
await page.getByRole("button", { name: /^Lesopdrachten/ }).click();
await save();
await page.reload();
await openData(page);
assert.equal(await lessonRow("Technologie").getByLabel("Lesuren per blok").inputValue(), "3");
assert.equal(await lessonRow("Nederlands").getByLabel("Moment van Nederlands").inputValue(), "enkel_voormiddag");
assert.equal(await lessonRow("Wiskunde").locator("details[name=niet-op-kiezer]").getAttribute("data-not-periods"), "5,6");
assert.equal(await lessonRow("Technologie").locator("details[name=niet-op-kiezer]").getAttribute("data-not-days"), "1");
assert.equal(await lessonRow("Technologie").getByLabel("Aparte dag voor Technologie").inputValue(), "Sport");
await page.getByRole("button", { name: /^Leerkrachten/ }).click();
assert.equal(await page.getByLabel("Hoogstens lesuren na elkaar voor Janssens").inputValue(), "2");
assert.equal(await page.getByLabel("Minstens lesuren op een lesdag voor Janssens").inputValue(), "2");
assert.equal(await page.getByLabel("Problemen in de gegevens").count(), 0);

// 3. Rooster maken: praktijk twee halve dagen, technologie drie uur na elkaar, nooit over de middag.
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
await page.getByLabel("Rekentijd").selectOption("snel");
await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText(/^(Beste rooster|Rooster) gevonden$/).waitFor({ timeout: 90_000 });
await page.locator("[data-lesson]").first().waitFor();
assert.equal(await page.locator("[data-conflicts]").count(), 0, "het rooster overtreedt geen regels");
const where = async (subject) => {
  const cells = await page
    .locator("[role=gridcell]", { has: page.locator("[data-lesson]", { hasText: new RegExp(`^\\s*${subject}`) }) })
    .evaluateAll((list) => list.map((c) => [c.dataset.slot, c.innerText]));
  const days = new Map();
  for (const [slot, text] of cells) {
    const [day, period] = slot.split("-").map(Number);
    days.set(day, [...(days.get(day) ?? []), { day, period, text }]);
  }
  return [...days.values()].map((list) => list.sort((a, b) => a.period - b.period));
};
const praktijk = await where("Praktijk");
assert.equal(praktijk.length, 2, "praktijk staat op twee dagen");
for (const day of praktijk) {
  const periods = day.map((x) => x.period).join(",");
  assert.ok(periods === "0,1,2,3" || periods === "4,5,6,7", `praktijk staat op lesuren ${periods}`);
  assert.ok(day.every((x) => x.text.includes("Werkplaats")));
}
const [technologie, ...rest] = await where("Technologie");
assert.equal(rest.length, 0, "technologie staat op één dag");
assert.ok(["0,1,2", "1,2,3", "4,5,6", "5,6,7"].includes(technologie.map((x) => x.period).join(",")), "technologie staat drie lesuren na elkaar, niet over de middag");
assert.notEqual(technologie[0].day, 1, "technologie staat nooit op dinsdag");
assert.ok((await where("Engels")).flat().every((x) => x.day !== 0), "Engels staat nooit op maandag");
const nederlandsDays = await where("Nederlands");
assert.ok(nederlandsDays.every((day) => day.length >= 2), "Janssens heeft minstens twee lesuren op een lesdag");
const nederlands = nederlandsDays.flat();
assert.equal(nederlands.length, 4);
assert.ok(nederlands.every((x) => x.period <= 3), "Nederlands staat alleen in de voormiddag");
const wiskunde = (await where("Wiskunde")).flat();
assert.equal(wiskunde.length, 4);
assert.ok(wiskunde.every((x) => x.period !== 4 && x.period !== 5), "Wiskunde staat nooit op het 5de of 6de lesuur");
const [lo] = await where("LO");
assert.equal(lo.length, 2);
assert.equal(lo[1].period - lo[0].period, 1);
assert.notEqual(lo[0].day, technologie[0].day, "LO en technologie staan op een aparte dag");
await shot("2-rooster");

// 4. Zelf plannen: een blok verhuist in zijn geheel, het lesuur dat je kiest komt op het doel.
const praktijkHour = page.locator("button[data-lesson]", { hasText: /^\s*Praktijk/ }).first();
await praktijkHour.click();
await page.getByText(/Praktijk voor 3A, \S+ het \S+ tot en met het \S+ uur in Werkplaats/).waitFor();
const whole = page.getByLabel("Het hele blok (4 lesuren)");
assert.ok(await whole.isChecked(), "het hele blok gaat standaard mee");
assert.equal(await page.locator("button[data-lesson][aria-pressed=true]").count(), 4, "de vier lesuren van het blok zijn gekozen");
await page.getByRole("button", { name: "Verplaatsen" }).click();
const open = await page.locator("[data-target=goed], [data-target=minder]").evaluateAll((cells) => cells.map((c) => c.dataset.slot));
assert.ok(open.length > 0, "het blok kan ergens anders staan");
const before = (await where("Praktijk")).map((day) => day.map((x) => x.period).join(","));
await page.locator(`[data-slot="${open[0]}"]`).hover();
assert.match(await page.locator("[data-explain]").innerText(), /Het blok staat dan op \S+ van het \S+ tot en met het \S+ uur\./);
await shot("3-blok-verplaatsen");
await page.locator(`[data-slot="${open[0]}"]`).click();
await page.getByRole("button", { name: "Verplaatsing ongedaan maken" }).waitFor();
const movedTo = await where("Praktijk");
assert.equal(movedTo.length, 2, "praktijk staat nog op twee dagen");
for (const day of movedTo) {
  const periods = day.map((x) => x.period).join(",");
  assert.ok(periods === "0,1,2,3" || periods === "4,5,6,7", `praktijk staat na het verplaatsen op lesuren ${periods}`);
  assert.ok(day.every((x) => x.text.includes("Werkplaats")));
}
assert.equal(await page.locator("[data-conflicts]").count(), 0, "het rooster overtreedt nog altijd geen regels");
assert.equal(await page.locator("button[data-lesson][aria-pressed=true]").count(), 4, "het verplaatste blok blijft gekozen");
await shot("4-blok-verplaatst");
await page.getByRole("button", { name: "Verplaatsing ongedaan maken" }).click();
assert.deepEqual((await where("Praktijk")).map((day) => day.map((x) => x.period).join(",")), before);

// Eén lesuur uit een blok van vier halen kan niet, met uitleg.
await praktijkHour.click();
await whole.uncheck();
assert.equal(await page.locator("button[data-lesson][aria-pressed=true]").count(), 1);
await page.getByRole("button", { name: "Verplaatsen" }).click();
const refused = await page.locator("[data-target=kan_niet]").evaluateAll((cells) => cells.map((c) => c.dataset.slot));
let explained = null;
for (const slot of refused) {
  await page.locator(`[data-target=kan_niet][data-slot="${slot}"]`).click();
  const why = await page.locator("[data-explain=kan_niet]").innerText();
  if (/2 blokken van 4 lesuren nodig/.test(why)) {
    explained = why;
    await shot("5-waarom-niet");
    break;
  }
}
assert.ok(explained, `geen enkele geweigerde plek (${refused.length}) noemt het blok`);
await page.keyboard.press("Escape");

// Nederlands naar de namiddag kan niet: die les mag alleen in de voormiddag.
await page.locator("button[data-lesson]", { hasText: /^\s*Nederlands/ }).first().click();
await page.getByRole("button", { name: "Verplaatsen" }).click();
const afternoon = await page.locator("[data-target=kan_niet]").evaluateAll((cells) => cells.map((c) => c.dataset.slot).filter((s) => Number(s.split("-")[1]) >= 4));
assert.ok(afternoon.length > 0);
// De balk met uitleg blijft even hoog, zodat het rooster niet opschuift onder de muis.
const barHeight = async () => (await page.locator("[data-move-bar]").boundingBox()).height;
const heightBefore = await barHeight();
await page.locator(`[data-target=kan_niet][data-slot="${afternoon[0]}"]`).click();
assert.match(await page.locator("[data-explain=kan_niet]").innerText(), /mag alleen in de voormiddag staan/);
assert.equal(await barHeight(), heightBefore, "de balk verandert niet van hoogte door de uitleg");
await shot("6-alleen-voormiddag");
// Toch verplaatsen: de les gaat er toch heen en het rooster toont welke regel het overtreedt.
assert.equal(await page.locator("[data-conflicts]").count(), 0);
await page.locator("[data-force-move]").click();
await page.locator("[data-conflicts]").waitFor();
assert.match(await page.locator("[data-conflicts]").innerText(), /Dit rooster overtreedt (een regel|\d+ regels)[\s\S]*mag alleen in de voormiddag/);
await shot("6b-toch-verplaatst");
// "Toon de les" bij de overtreden regel duidt de les aan die erbij hoort.
await page.keyboard.press("Escape");
assert.equal(await page.locator("button[data-lesson][aria-pressed=true]").count(), 0);
await page.getByRole("button", { name: /^Toon de les in het rooster: .*mag alleen in de voormiddag/ }).click();
await page.locator(`[role=gridcell][data-slot="${afternoon[0]}"] button[data-lesson][aria-pressed=true]`, { hasText: "Nederlands" }).waitFor();
// De vastgezette les die de regel breekt, in één keer losmaken (daarna kan Opnieuw berekenen ze verplaatsen).
const forcedCell = page.locator(`[role=gridcell][data-slot="${afternoon[0]}"] [data-lesson]`, { hasText: "Nederlands" });
assert.notEqual(await forcedCell.getAttribute("data-pinned"), null, "toch verplaatst = vastgezet");
await page.locator("[data-loosen-conflicts]").click();
await page.locator("[data-loosen-conflicts]").waitFor({ state: "detached" });
assert.equal(await forcedCell.getAttribute("data-pinned"), null);
await page.getByRole("button", { name: "Verplaatsing ongedaan maken" }).click();
await page.locator("[data-conflicts]").waitFor({ state: "detached" });
await page.keyboard.press("Escape");

// 5. De werkmap met de gegevens bewaart de lengte van de blokken.
await page.getByRole("button", { name: "Gegevens", exact: true }).click();
const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Gegevens downloaden als Excel" }).click()]);
const file = await download.path();
const { default: readExcelFile } = createRequire(import.meta.url)("read-excel-file/node");
const rows = (await readExcelFile(file)).find((s) => s.sheet === "Lesopdrachten").data;
const column = rows[0].indexOf("Blokuren");
const moment = rows[0].indexOf("Moment");
const notOnColumn = rows[0].indexOf("Niet op lesuur");
assert.equal(rows.find((row) => row[0] === "Wiskunde")[notOnColumn], "5-6");
const notDayColumn = rows[0].indexOf("Niet op dag");
assert.equal(rows.find((row) => row[0] === "Engels")[notDayColumn], "Maandag");
assert.equal(rows.find((row) => row[0] === "Technologie")[notDayColumn], "Dinsdag");
const groupColumn = rows[0].indexOf("Aparte dag");
assert.equal(rows.find((row) => row[0] === "LO")[groupColumn], "sport");
assert.equal(rows.find((row) => row[0] === "Technologie")[groupColumn], "Sport");
assert.deepEqual(
  rows.slice(1).map((row) => [row[0], row[column], row[moment]]),
  [
    ["Praktijk", "2x4", null],
    ["Technologie", "1x3", null],
    ["LO", 1, null],
    ["Nederlands", null, "Alleen voormiddag"],
    ["Wiskunde", null, null],
    ["Engels", null, "Liefst namiddag"],
  ],
);
const staff = (await readExcelFile(file)).find((s) => s.sheet === "Leerkrachten").data;
const janssens = staff.find((row) => row[0] === "Janssens");
assert.equal(janssens[staff[0].indexOf("Max na elkaar")], 2);
assert.equal(janssens[staff[0].indexOf("Min per dag")], 2);

// 6. Een hele praktijkdag: de twee blokken van Praktijk op dezelfde dag.
await page.getByRole("button", { name: /^Lesopdrachten/ }).click();
const sameDay = lessonRow("Praktijk").getByLabel("Blokken van Praktijk per dag");
assert.equal(await sameDay.getAttribute("data-blocks-same-day"), "nee");
assert.equal(await lessonRow("Technologie").getByLabel("Blokken van Technologie per dag").count(), 0, "één blok heeft geen keuze");
await sameDay.selectOption({ label: "per twee op één dag" });
await save();
await page.reload();
await openData(page);
await page.getByRole("button", { name: /^Lesopdrachten/ }).click();
assert.equal(await lessonRow("Praktijk").getByLabel("Blokken van Praktijk per dag").getAttribute("data-blocks-same-day"), "ja");
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
await page.getByLabel("Rekentijd").selectOption("snel");
await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText(/^(Beste rooster|Rooster) gevonden$/).waitFor({ timeout: 90_000 });
await page.locator("[data-lesson]").first().waitFor();
assert.equal(await page.locator("[data-conflicts]").count(), 0, "het rooster met een hele praktijkdag overtreedt geen regels");
const fullDay = await where("Praktijk");
assert.equal(fullDay.length, 1, "praktijk staat op één dag");
assert.equal(fullDay[0].map((x) => x.period).join(","), "0,1,2,3,4,5,6,7", "praktijk vult de hele dag");
await shot("7-hele-praktijkdag");
await page.getByRole("button", { name: "Gegevens", exact: true }).click();
const [again] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Gegevens downloaden als Excel" }).click()]);
const lessonsAgain = (await readExcelFile(await again.path())).find((s) => s.sheet === "Lesopdrachten").data;
assert.equal(lessonsAgain.find((row) => row[0] === "Praktijk")[column], "2x4 op één dag");

// 7. Verspringende middagpauze: niet iedereen eet tegelijk. Met een hele praktijkdag kan 3A dan nooit eten.
await page.getByRole("button", { name: "Dagindeling" }).click();
await page.getByLabel("Middagpauze", { exact: true }).selectOption({ label: "verspringend: niet iedereen tegelijk" });
const lunchWindow = page.locator("[data-lunch-window]");
assert.equal(await lunchWindow.getAttribute("data-lunch-window"), "3,4", "standaard het 4de en 5de lesuur");
await page.getByLabel("Middagpauze kan in lesuur 4").uncheck();
await page.getByText("Kies minstens twee lesuren.").waitFor();
await page.getByLabel("Middagpauze kan in lesuur 6").check();
assert.equal(await lunchWindow.getAttribute("data-lunch-window"), "4,5");
await shot("8-verspringende-middag");
await save();
await page.reload();
await openData(page);
await page.getByRole("button", { name: "Dagindeling" }).click();
assert.equal(await page.locator("[data-lunch-window]").getAttribute("data-lunch-window"), "4,5");
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
await page.getByLabel("Rekentijd").selectOption("snel");
await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText("Geen rooster mogelijk").waitFor({ timeout: 90_000 });
// De hele praktijkdag botst met de middagpauze van 3A en van Aerts; de lijst noemt er minstens een.
const lunchRules = await page.locator('[data-clash-rule="regel_middagpauze"]').allInnerTexts();
assert.ok(
  lunchRules.some((t) => /(Klas 3A|Aerts) krijgt elke dag een middagpauze in lesuur 5 en 6/.test(t)),
  `de botsende regels noemen de middagpauze: ${await page.locator("[data-clash]").innerText()}`,
);
await shot("9-geen-middagpauze");
// Praktijk weer elk blok op een eigen dag: dan krijgt iedereen elke dag een pauze in het 5de of 6de lesuur.
await page.getByRole("button", { name: "Gegevens", exact: true }).click();
await page.getByRole("button", { name: /^Lesopdrachten/ }).click();
await lessonRow("Praktijk").getByLabel("Blokken van Praktijk per dag").selectOption({ label: "elk op een eigen dag" });
await save();
await page.getByRole("button", { name: "Rooster", exact: true }).first().click();
await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText(/^(Beste rooster|Rooster) gevonden$/).waitFor({ timeout: 90_000 });
await page.locator("[data-lesson]").first().waitFor();
assert.equal(await page.locator("[data-conflicts]").count(), 0, "het rooster met een verspringende middag overtreedt geen regels");
const lunchBusy = await page
  .locator("[role=gridcell]", { has: page.locator("[data-lesson]") })
  .evaluateAll((cells) => cells.map((c) => c.dataset.slot).filter((slot) => ["4", "5"].includes(slot.split("-")[1])));
for (let day = 0; day < 5; day++) {
  assert.ok(!(lunchBusy.includes(`${day}-4`) && lunchBusy.includes(`${day}-5`)), `3A heeft op dag ${day} een middagpauze`);
}
// Het rooster toont waar de pauze valt: op elke dag met nog les erna een lesuur "middagpauze" in het 5de of 6de lesuur.
const lunchShown = await page.locator("[role=gridcell]:has([data-lunch-slot])").evaluateAll((cells) => cells.map((c) => c.dataset.slot));
const allBusy = await page.locator("[role=gridcell]", { has: page.locator("[data-lesson]") }).evaluateAll((cells) => cells.map((c) => c.dataset.slot));
for (let day = 0; day < 5; day++) {
  const lessonAfter = allBusy.some((slot) => slot.startsWith(`${day}-`) && Number(slot.split("-")[1]) >= 5);
  const shown = lunchShown.filter((slot) => slot.startsWith(`${day}-`));
  assert.equal(shown.length, lessonAfter && day !== 2 ? 1 : 0, `middagpauze op dag ${day}: ${shown}`);
  assert.ok(shown.every((slot) => ["4", "5"].includes(slot.split("-")[1]) && !allBusy.includes(slot)));
}
await shot("10-verspringende-middag-rooster");

await browser.close();
console.log("Alle controles geslaagd.");
