// End-to-end controle van de dagplanning met pictogrammen: de dag van een klas met een pictogram per
// vak, de pauzes en het einde van de dag; een vervanging die de dag verandert (zonder de opmerking);
// zelf een pictogram kiezen; het weekrooster; en het digibord in de klas zonder aan te melden.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/dagplanning.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

import { chooseLogo } from "./lib.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const owner = { name: "Ria Roostermaker", email: `ria-dp-${stamp}@example.com`, password: "geheim-wachtwoord-1" };

const browser = await chromium.launch();
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });

const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
const ria = await context.newPage();
const errors = [];
ria.on("pageerror", (e) => errors.push(e.message));
await ria.goto(`${base}/login?mode=registreren&next=/scholen`);
await ria.getByLabel("Naam").fill(owner.name);
await ria.getByLabel("E-mailadres").fill(owner.email);
await ria.getByLabel("Wachtwoord").fill(owner.password);
await ria.getByRole("button", { name: "Account maken" }).click();
await ria.waitForURL((url) => !url.pathname.startsWith("/login"));

// 1. Een school met de demogegevens en een gepubliceerd rooster.
await ria.getByLabel("Naam van de school").fill("De Brug");
await ria.getByLabel(/Begin met de gegevens van de demoschool/).check();
await ria.getByRole("button", { name: "School aanmaken" }).click();
await ria.waitForURL(/\/scholen\/[^/]+$/);
const schoolUrl = ria.url();
await ria.getByRole("button", { name: "Rooster maken" }).click();
await ria.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await ria.getByRole("button", { name: "Bewaren" }).click();
await ria.getByRole("button", { name: "Publiceren" }).click();
await ria.getByText("Gepubliceerd", { exact: true }).waitFor();

// 2. Mevr. Peeters is afwezig op de eerste lesdag waarop zij les heeft; haar eerste les valt weg.
await ria.goto(`${schoolUrl}/vervangingen`);
const planner = ria.locator("[data-substitutions]");
await planner.waitFor();
let date = "";
for (let i = 0; i < 6; i++) {
  date = await planner.getAttribute("data-date");
  await ria.getByLabel("Afwezige leerkracht toevoegen").selectOption({ label: "Mevr. Peeters" });
  await ria.locator('[data-absent="Mevr. Peeters"]').waitFor();
  if ((await ria.locator("[data-affected]").count()) > 0) break;
  await ria.getByRole("button", { name: "Mevr. Peeters is toch aanwezig" }).click();
  await ria.getByRole("link", { name: "Volgende lesdag" }).click();
  await ria.waitForURL((url) => url.searchParams.get("datum") !== date);
  await ria.locator(`[data-substitutions]:not([data-date="${date}"])`).waitFor();
}
const rows = ria.locator("[data-affected]");
assert.ok((await rows.count()) > 0, "Mevr. Peeters heeft les op een van de komende lesdagen");
const klass = (await rows.first().locator("td").nth(1).innerText()).trim().split(/,\s*/)[0];
await ria.getByRole("button", { name: "Vul de beste vervangers in" }).click();
await ria.locator('[data-open-count="0"]').getByText("Alles is geregeld.").waitFor();
await rows.first().getByLabel(/^Wat gebeurt er met /).selectOption("vervalt");
await ria.getByLabel(/^Opmerking bij de afwezigheid/).fill("Nascholing");
await ria.getByRole("button", { name: "Vervangingen bewaren" }).click();
await ria.getByRole("status").getByText("De vervangingen zijn bewaard.").waitFor();

// 3. De dagplanning van die klas op die dag: pictogrammen, pauzes, naar huis, en wat wegvalt.
await ria.getByRole("link", { name: "Dagplanning", exact: true }).click();
const page = ria.locator("[data-dagplanning]");
await page.waitFor();
await page.getByLabel("Klas").selectOption({ label: klass });
await page.getByLabel("Datum").fill(date);
await page.getByRole("button", { name: "Tonen" }).click();
await ria.waitForURL((url) => url.searchParams.get("datum") === date);
const list = ria.locator("[data-class-day]");
await list.waitFor();
const lessons = list.locator('[data-item="les"]');
const lessonCount = await lessons.count();
assert.ok(lessonCount > 0, "de klas heeft les");
await list.locator('[data-item="einde"]').getByText("Naar huis").waitFor();
assert.ok((await list.locator('[data-item="speeltijd"], [data-item="middag"]').count()) > 0, "er staat een pauze tussen");
for (let i = 0; i < lessonCount; i++) {
  const picto = await lessons.nth(i).locator("[data-picto]").getAttribute("data-picto");
  assert.notEqual(picto, "les", `elk vak van de demoschool heeft een eigen pictogram (${await lessons.nth(i).innerText()})`);
}
await list.locator('[data-status="vervalt"]').getByText("Deze les valt vandaag weg").waitFor();
assert.equal(await ria.getByText("Nascholing").count(), 0, "geen opmerking bij de afwezigheid");
// Op de dag zelf staat bij wat nu bezig is "Nu" (?uur= doet alsof het dat uur is).
const isToday = (await ria.getByText("(vandaag)").count()) > 0;
if (isToday) {
  const start = await lessons.first().getAttribute("data-start");
  await ria.goto(`${ria.url()}&uur=${start}`);
  await list.locator("li[data-now]").first().getByText("Nu", { exact: true }).waitFor();
}
await shot(ria, "dagplanning-1-dag");

// 3b. Waar is wie? Op het eerste lesuur van de klas: Mevr. Peeters is afwezig (zonder de opmerking), de klas staat erbij.
// Een les die doorgaat (de eerste les van Mevr. Peeters valt weg).
const firstStart = await list.locator('[data-item="les"]:not(:has([data-status="vervalt"]))').first().getAttribute("data-start");
const dayUrl = ria.url();
await ria.getByRole("link", { name: "Waar is wie?", exact: true }).click();
await ria.waitForURL(/\/waar/);
await ria.goto(`${schoolUrl}/waar?datum=${date}`);
const periodLinks = ria.locator('[aria-label="Lesuur"] a');
await periodLinks.first().waitFor();
let firstPeriod = 1;
for (let i = 0; i < (await periodLinks.count()); i++) {
  if ((await periodLinks.nth(i).getAttribute("title"))?.startsWith(`${firstStart} `)) firstPeriod = i + 1;
}
await periodLinks.nth(firstPeriod - 1).click();
await ria.locator(`[data-where="${date}@${firstPeriod}"]`).waitFor();
await ria.locator('[data-where-row="Mevr. Peeters"][data-kind="afwezig"]').waitFor();
assert.equal(await ria.getByText("Nascholing").count(), 0);
const classRow = ria.locator(`[data-where-table="klas"] [data-where-row="${klass}"]`);
await classRow.waitFor();
assert.notEqual(await classRow.getAttribute("data-kind"), "geen-les", `${klass} heeft les op het ${firstPeriod}ste/de lesuur`);
await ria.getByLabel("Zoeken").fill(klass);
await ria.locator('[data-where-table="klas"] [data-where-row]:visible').first().waitFor();
assert.equal(await ria.locator('[data-where-table="klas"] [data-where-row]:visible').count(), 1, "alleen die klas blijft over");
await shot(ria, "dagplanning-1b-waar-is-wie");
await ria.goto(dayUrl);
await list.waitFor();

// 4. Zelf een ander pictogram kiezen voor het vak van het eerste lesuur.
const subject = (await lessons.first().locator("span.text-lg").first().innerText()).split(" of ")[0].trim();
await ria.locator("[data-picto-editor] summary").click();
await ria.getByLabel(`Pictogram voor ${subject}`, { exact: true }).selectOption({ label: "Muziek" });
await ria.getByRole("button", { name: "Pictogrammen bewaren" }).click();
await ria.getByRole("status").getByText("De pictogrammen zijn bewaard.").waitFor();
await ria.reload();
await list.waitFor();
assert.equal(await lessons.first().locator("[data-picto]").getAttribute("data-picto"), "muziek");

// 5. Het weekrooster met pictogrammen, om af te drukken.
await ria.getByRole("link", { name: "Week", exact: true }).click();
await ria.locator("[data-class-week]").waitFor();
assert.ok((await ria.locator("[data-class-week] [data-picto]").count()) >= lessonCount, "het weekrooster heeft minstens de lessen van die dag");
await shot(ria, "dagplanning-2-week");
// 6. Het digibord in de klas: een geheime link, zonder aanmelden. Eerst krijgt de school een logo, dat er bovenaan op staat.
const planUrl = ria.url();
await ria.goto(planUrl.replace(/(\/scholen\/[^/]+).*$/, "$1/team"));
await chooseLogo(ria);
await ria.getByRole("button", { name: "Logo bewaren" }).click();
await ria.getByRole("status").getByText("Het logo is bewaard.").waitFor();
await ria.goto(planUrl);
await ria.getByRole("link", { name: "Dag", exact: true }).click();
await list.waitFor();
await ria.locator("[data-class-screen-link] summary").click();
await ria.getByRole("button", { name: "Link maken" }).click();
await ria.getByRole("status").getByText("De link is klaar.").waitFor();
const screenUrl = await ria.getByLabel("Link voor het digibord").inputValue();
assert.match(screenUrl, /\/klas\/[A-Za-z0-9_-]{32}\?klas=/);
const board = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
await board.goto(`${screenUrl}&datum=${date}`);
await board.locator("[data-class-screen]").waitFor();
await board.getByRole("heading", { name: klass, exact: true }).waitFor();
assert.equal(await board.locator('[data-class-day] [data-item="les"]').count(), lessonCount);
assert.equal(await board.getByText("Nascholing").count(), 0);
await board.locator('[data-status="vervalt"]').waitFor();
const boardLogo = board.locator("[data-class-screen] header [data-school-logo]");
assert.ok(await boardLogo.evaluate((img) => img.complete && img.naturalWidth === 480), "het logo van de school staat op het digibord");
await shot(board, "dagplanning-3-digibord");
// Zonder klas: kiezen.
await board.goto(screenUrl.replace(/\?.*$/, ""));
await board.locator("[data-class-screen-picker]").getByRole("link", { name: klass, exact: true }).waitFor();

// 6b. Het deurbordje van het lokaal waar de klas een gewone les heeft: wie er les heeft en wanneer het vrij is.
await board.goto(`${screenUrl}&datum=${date}`);
const usual = (await board.locator('[data-class-day] [data-status="gewoon"]').first().innerText()).trim();
const roomName = usual.split(", ").at(-1);
await board.goto(screenUrl.replace(/\?.*$/, ""));
await board.locator("[data-room-picker]").getByRole("link", { name: roomName, exact: true }).click();
await board.waitForURL((url) => url.searchParams.has("lokaal"));
await board.goto(`${board.url()}&datum=${date}`);
await board.locator(`[data-room-screen="${roomName}"]`).waitFor();
await board.getByRole("heading", { name: roomName, exact: true }).waitFor();
assert.equal(await board.locator("header [data-school-logo]").count(), 1, "het logo van de school staat op het deurbordje");
const door = board.locator("[data-room-day]");
assert.ok((await door.locator('[data-item="les"]').filter({ hasText: klass }).count()) > 0, `${klass} heeft les in ${roomName}`);
assert.equal(await board.getByText("Nascholing").count(), 0);
if (isToday) {
  // De eerste les die doorgaat: een les van de afwezige zonder vervanger valt weg, dan is het lokaal vrij.
  const going = door.locator('[data-item="les"]').filter({ hasNot: board.locator('[data-status="vervalt"]') });
  const start = await going.first().getAttribute("data-start");
  await board.goto(`${board.url()}&uur=${start}`);
  await board.locator('[data-room-now="bezet"]').waitFor();
  await door.locator("li[data-now]").first().waitFor();
}
await shot(board, "dagplanning-4-deurbordje");

// 7. Een nieuwe link maken: de oude werkt niet meer.
await ria.getByRole("button", { name: "Nieuwe link maken" }).click();
await ria.getByRole("status").getByText(/De vorige werkt niet meer/).waitFor();
await board.goto(screenUrl);
await board.getByText("Deze pagina is niet gevonden").waitFor();

// 8. Alle klassen na elkaar, elk op een eigen blad.
await ria.getByRole("link", { name: "Week", exact: true }).click();
await ria.locator("[data-class-week]").waitFor();
await page.getByLabel("Klas").selectOption({ label: "Alle klassen" });
await page.getByRole("button", { name: "Tonen" }).click();
await ria.waitForURL((url) => url.searchParams.get("klas") === "alle");
await ria.locator("[data-week-of]").nth(1).waitFor();
const classCount = await page.getByLabel("Klas").locator("option").count() - 1;
assert.equal(await ria.locator("[data-week-of]").count(), classCount, "een weekrooster per klas");


assert.deepEqual(errors, []);
await browser.close();
console.log(`Dagplanning: ${klass} op ${date}, ${lessonCount} lessen; pictogram gekozen voor ${subject}; digibord en deurbordje werken.`);
