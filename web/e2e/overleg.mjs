// End-to-end controle van het overleg (MDO): het klasteam van 1A kiezen, een uur waarop iedereen vrij is en een uur
// waarop iemand les geeft, bewaren, een nieuw rooster berekenen dat die uren vrijhoudt, en Waar is wie? toont het overleg.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/overleg.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const owner = { name: "Ria Roostermaker", email: `ria-ov-${stamp}@example.com`, password: "geheim-wachtwoord-1" };

const browser = await chromium.launch();
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });

const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
const ria = await context.newPage();
await ria.goto(`${base}/login?mode=registreren&next=${encodeURIComponent("/scholen")}`);
await ria.getByLabel("Naam").fill(owner.name);
await ria.getByLabel("E-mailadres").fill(owner.email);
await ria.getByLabel("Wachtwoord").fill(owner.password);
await ria.getByRole("button", { name: "Account maken" }).click();
await ria.waitForURL((url) => !url.pathname.startsWith("/login"));

// 1. Een school met de demogegevens en een gepubliceerd rooster.
await ria.getByLabel("Naam van de school").fill("Sint-Jozefscollege");
await ria.getByLabel(/Begin met de gegevens van de demoschool/).check();
await ria.getByRole("button", { name: "School aanmaken" }).click();
await ria.waitForURL(/\/scholen\/[^/]+$/);
const schoolUrl = ria.url();
await ria.getByRole("button", { name: "Rooster maken" }).click();
await ria.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await ria.getByRole("button", { name: "Bewaren" }).click();
await ria.getByRole("button", { name: "Publiceren" }).click();
await ria.getByText("Gepubliceerd", { exact: true }).waitFor();

// De navigatie past nog op een scherm van 1280 pixels breed.
const nav = ria.locator('nav[aria-label="School"]');
const overflow = await nav.evaluate((el) => el.scrollWidth - el.clientWidth);
assert.ok(overflow <= 0, `de navigatie schuift ${overflow} pixels`);

// 2. Het MDO van 1A: het klasteam, één lesuur per week.
await ria.getByRole("link", { name: "Overleg", exact: true }).click();
await ria.waitForURL(/\/overleg$/);
await ria.getByRole("heading", { name: "Overleg", exact: true }).waitFor();
await ria.getByLabel("Klasteam kiezen").selectOption({ label: "1A" });
assert.equal(await ria.getByLabel("Naam", { exact: true }).inputValue(), "MDO 1A");
const team = Number((await ria.getByText(/\(\d+ gekozen\)/).first().innerText()).match(/\d+/)[0]);
assert.ok(team >= 3, `het klasteam van 1A telt ${team} collega's`);
await ria.getByRole("button", { name: "Toevoegen", exact: true }).click();
const mdo = ria.locator('[data-meeting="MDO 1A"]');
await mdo.locator('[data-meeting-short="1"]').waitFor();
await shot(ria, "overleg-1-voorstellen");

// Zelf een uur waarop iemand van het klasteam les geeft (niet een uur waarop iemand er niet is).
const picker = mdo.getByLabel("Zelf een uur kiezen voor MDO 1A");
let manualKey = null;
for (const value of await picker.locator("option").evaluateAll((els) => els.map((e) => e.value).filter(Boolean))) {
  await picker.selectOption(value);
  const row = mdo.locator(`[data-meeting-slot="${value}"]`);
  const text = await row.textContent();
  if ((await row.getAttribute("data-ok")) === "nee" && /geeft/.test(text) && !/niet beschikbaar/.test(text)) {
    manualKey = value;
    break;
  }
  await row.getByRole("button", { name: /weghalen/ }).click();
}
assert.ok(manualKey, "een uur waarop iemand van het klasteam lesgeeft");
// Een werkgroep van twee collega's op een voorgesteld uur waarop beiden vrij zijn.
await ria.getByLabel("Naam", { exact: true }).fill("Werkgroep ICT");
await ria.getByRole("checkbox", { name: "Dhr. Dubois" }).check();
await ria.getByRole("checkbox", { name: "Mevr. Mertens" }).check();
await ria.getByRole("button", { name: "Toevoegen", exact: true }).click();
const group = ria.locator('[data-meeting="Werkgroep ICT"]');
const option = group.locator("[data-meeting-option]").first();
const optionKey = await option.getAttribute("data-meeting-option");
await option.locator("button").click();
await group.locator(`[data-meeting-slot="${optionKey}"][data-ok="ja"]`).waitFor();
await ria.getByRole("button", { name: "Overleg bewaren" }).click();
await ria.getByRole("status").getByText("Het overleg is bewaard.").waitFor();
await shot(ria, "overleg-2-gekozen");

// 3. Een nieuw rooster houdt de gekozen uren vrij.
await ria.goto(schoolUrl);
await ria.getByRole("button", { name: "Opnieuw berekenen" }).click();
await ria.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 90_000 });
await ria.getByRole("button", { name: "Bewaren" }).click();
await ria.getByRole("button", { name: /^Versie 2/ }).waitFor();
await ria.getByRole("button", { name: "Publiceren" }).click();
await ria.getByText("Gepubliceerd", { exact: true }).waitFor();
await ria.goto(`${schoolUrl}/overleg`);
await ria.locator(`[data-meeting="MDO 1A"] [data-meeting-slot="${manualKey}"][data-ok="ja"]`).waitFor();
await ria.locator('[data-meeting-conflicts="0"]').waitFor();
await ria.locator("[data-meeting-week]").getByText("MDO 1A").first().waitFor();

// 4. Waar is wie? op die dag en dat lesuur: het klasteam zit in het MDO.
const [manualDay, manualPeriod] = manualKey.split("-").map(Number);
let rows = 0;
for (let i = 0; i < 35 && rows === 0; i++) {
  const d = new Date(Date.now() + i * 86400000);
  if ((d.getDay() + 6) % 7 !== manualDay) continue;
  await ria.goto(`${schoolUrl}/waar?datum=${d.toISOString().slice(0, 10)}&lesuur=${manualPeriod + 1}`);
  await ria.getByRole("heading", { name: "Waar is wie?" }).waitFor();
  rows = await ria.locator('[data-where-row][data-kind="overleg"]').count();
}
assert.equal(rows, team, "het hele klasteam staat in Waar is wie? bij het MDO");
assert.match(await ria.locator('[data-where-row][data-kind="overleg"]').first().innerText(), /MDO 1A/);
await shot(ria, "overleg-3-waar");

// 5. Permanentie: Dhr. De Smet staat drie uren per week klaar; bij een afwezigheid op zo'n uur komt hij eerst.
await ria.goto(`${schoolUrl}/overleg`);
await ria.getByLabel("Collega voor permanentie").selectOption({ label: "Dhr. De Smet" });
await ria.getByLabel("Uren per week permanentie").fill("3");
await ria.getByRole("button", { name: "Permanentie toevoegen" }).click();
const standby = ria.locator('[data-standby="Dhr. De Smet"]');
await standby.locator('[data-meeting-short="3"]').waitFor();
await ria.getByRole("button", { name: "Verdeel de permanenties" }).click();
await ria.locator('[data-standby-short="0"]').waitFor();
assert.equal(await standby.locator('[data-meeting-slot][data-ok="ja"]').count(), 3);
await ria.getByRole("button", { name: "Overleg bewaren" }).click();
await ria.getByRole("status").getByText("Het overleg is bewaard.").waitFor();
await ria.locator("[data-meeting-week]").getByText(/Permanentie: Dhr\. De Smet/).first().waitFor();
await shot(ria, "overleg-4-permanentie");
const standbySlots = await standby.locator("[data-meeting-slot]").evaluateAll((els) => els.map((e) => e.dataset.meetingSlot));

// Een lesdag en een permanentie-uur waarop iemand anders lesgeeft: die collega afwezig melden.
let found = null;
for (let i = 0; i < 21 && !found; i++) {
  const d = new Date(Date.now() + i * 86400000);
  const day = (d.getDay() + 6) % 7;
  for (const slot of standbySlots.filter((k) => Number(k.split("-")[0]) === day)) {
    const period = Number(slot.split("-")[1]);
    const date = d.toISOString().slice(0, 10);
    await ria.goto(`${schoolUrl}/waar?datum=${date}&lesuur=${period + 1}`);
    await ria.getByRole("heading", { name: "Waar is wie?" }).waitFor();
    if ((await ria.locator('[data-where-row="Dhr. De Smet"][data-kind="permanentie"]').count()) === 0) continue;
    const teaching = ria.locator('[data-where-table="leerkracht"] [data-where-row][data-kind="les"]');
    if ((await teaching.count()) === 0) continue;
    found = { date, period, teacher: await teaching.first().getAttribute("data-where-row") };
    break;
  }
}
assert.ok(found, "een permanentie-uur waarop iemand lesgeeft");
await ria.goto(`${schoolUrl}/vervangingen?datum=${found.date}`);
await ria.getByLabel("Afwezige leerkracht toevoegen").selectOption({ label: found.teacher });
const lessonRow = ria.locator(`[data-affected][data-period="${found.period}"]`).first();
await lessonRow.getByLabel(/^Wat gebeurt er met /).selectOption("vervanger");
const first = (await lessonRow.locator("[data-substitute] option").allInnerTexts())[1];
assert.match(first, /^Dhr\. De Smet: heeft permanentie/);
await shot(ria, "overleg-5-vervanging");

await browser.close();
console.log(`Overleg: MDO 1A met ${team} collega's op ${manualKey} (eerst les, na het nieuwe rooster vrij) en ${optionKey}; permanentie van Dhr. De Smet eerst voorgesteld voor ${found.teacher} op ${found.date}.`);
