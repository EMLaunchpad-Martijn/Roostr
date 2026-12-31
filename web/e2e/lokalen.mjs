// End-to-end controle van lokalen reserveren: een vrij lesuur boeken, de bezetting zien, en wie een
// reservatie mag weghalen.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/lokalen.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

import { openData } from "./lib.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const owner = { name: "Ria Roostermaker", email: `ria-lk-${stamp}@example.com`, password: "geheim-wachtwoord-1" };
const katrien = { name: "Katrien Peeters", email: `katrien-lk-${stamp}@example.com`, password: "geheim-wachtwoord-2" };

const browser = await chromium.launch();
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });

async function signUp(person, next = "/scholen") {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  await page.goto(`${base}/login?mode=registreren&next=${encodeURIComponent(next)}`);
  await page.getByLabel("Naam").fill(person.name);
  await page.getByLabel("E-mailadres").fill(person.email);
  await page.getByLabel("Wachtwoord").fill(person.password);
  await page.getByRole("button", { name: "Account maken" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}

// 1. Een school met de demogegevens en een gepubliceerd rooster.
const ria = await signUp(owner);
await ria.getByLabel("Naam van de school").fill("Sint-Jozefscollege");
await ria.getByLabel(/Begin met de gegevens van de demoschool/).check();
await ria.getByRole("button", { name: "School aanmaken" }).click();
await ria.waitForURL(/\/scholen\/[^/]+$/);
const schoolUrl = ria.url();
// De gemeente gebruikt de sporthal elke dag het eerste lesuur: daar komt geen les en niemand reserveert ze dan.
await openData(ria);
await ria.getByRole("button", { name: /^Lokalen/ }).click();
await ria.getByRole("button", { name: "wanneer Sporthal niet beschikbaar is" }).click();
const closedDialog = ria.getByRole("dialog");
for (const day of ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag"]) {
  await closedDialog.getByRole("button", { name: `${day}, lesuur 1: vrij` }).click();
}
assert.equal(await closedDialog.getByRole("button", { name: /: niet beschikbaar$/ }).count(), 5);
await shot(ria, "lokalen-0-sporthal");
await closedDialog.getByRole("button", { name: "Klaar" }).click();
assert.equal((await ria.getByRole("button", { name: "wanneer Sporthal niet beschikbaar is" }).innerText()).trim(), "5 u niet");
await ria.getByRole("button", { name: "Wijzigingen bewaren" }).click();
await ria.getByRole("button", { name: /^(Wijzigingen bewaren|Bezig…)$/ }).waitFor({ state: "detached" });
await ria.getByRole("button", { name: "Rooster", exact: true }).first().click();
await ria.getByRole("button", { name: "Rooster maken" }).click();
await ria.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await ria.getByRole("button", { name: "Bewaren" }).click();
await ria.getByRole("button", { name: "Publiceren" }).click();
await ria.getByText("Gepubliceerd", { exact: true }).waitFor();

// In het rooster van de sporthal staat niets op het eerste lesuur.
await ria.getByRole("tab", { name: "Lokalen" }).click();
await ria.getByRole("button", { name: /^Sporthal/ }).click();
for (const day of [0, 1, 2, 3, 4]) {
  assert.equal(await ria.locator(`[role=gridcell][data-slot="${day}-0"] [data-lesson]`).count(), 0, `geen les in de sporthal op dag ${day + 1}, lesuur 1`);
}
assert.ok((await ria.locator("[data-lesson]").count()) > 0, "er staan wel lessen LO in de sporthal");

// 2. Ria reserveert de eerste vrije plek met een opmerking.
await ria.getByRole("link", { name: "Lokalen", exact: true }).click();
await ria.waitForURL(/\/lokalen$/);
await ria.getByRole("heading", { name: "Bezetting" }).waitFor();
// De sporthal is het eerste lesuur niet beschikbaar (op een lesdag).
const hall = ria.locator('[data-cell="Sporthal@0"]');
assert.match(await hall.getAttribute("data-use"), /^(niet_beschikbaar|dicht)$/);
assert.ok((await ria.locator('[data-use="les"]').count()) > 0, "bezette lesuren staan erbij");
const freeCell = ria.locator('[data-use="vrij"]').first();
const cellKey = await freeCell.getAttribute("data-cell");
const [roomName, period] = cellKey.split("@");
await freeCell.getByRole("button").click();
await ria.locator("[data-booking-form]").getByText(`${roomName} reserveren`).waitFor();
await ria.getByLabel("Waarvoor").fill("Toets 2A");
await ria.getByRole("button", { name: "Reserveren" }).click();
await ria.getByRole("status").getByText(`${roomName} is gereserveerd`).waitFor();
const booked = ria.locator(`[data-cell="${cellKey}"]`);
await booked.locator('[data-booked="Ria Roostermaker"]').getByText("Toets 2A").waitFor();
await ria.locator('[data-my-bookings="1"]').getByText(roomName).waitFor();
await shot(ria, "lokalen-1-gereserveerd");

// 3. Katrien (leerkracht) ziet de reservatie, kan ze niet weghalen, en reserveert zelf iets.
await ria.goto(`${schoolUrl}/team`);
await ria.getByLabel("E-mailadres").fill(katrien.email);
await ria.getByRole("button", { name: "Uitnodiging maken" }).click();
const invite = await ria.locator("li, tr", { hasText: katrien.email }).last().locator("code").innerText();
const kp = await signUp(katrien, new URL(invite).pathname);
await kp.getByRole("button", { name: "Uitnodiging aanvaarden" }).click();
await kp.waitForURL(/\/scholen\/[^/]+$/);
const date = await ria.goto(`${schoolUrl}/lokalen`).then(() => ria.locator("[data-rooms]").getAttribute("data-date"));
await kp.goto(`${schoolUrl}/lokalen?datum=${date}`);
const seen = kp.locator(`[data-cell="${cellKey}"] [data-booked="Ria Roostermaker"]`);
await seen.waitFor();
assert.equal(await seen.getByRole("button", { name: /^Reservatie weghalen/ }).count(), 0, "een leerkracht haalt de reservatie van een ander niet weg");
const other = kp.locator('[data-use="vrij"]').first();
const otherKey = await other.getAttribute("data-cell");
await other.getByRole("button").click();
await kp.getByRole("button", { name: "Reserveren" }).click();
await kp.getByRole("status").getByText(/is gereserveerd/).waitFor();
await kp.locator(`[data-cell="${otherKey}"] [data-booked="Katrien Peeters"]`).waitFor();
await shot(kp, "lokalen-2-leerkracht");

// 4. Ria (roostermaker) haalt de reservatie van Katrien weg; die van haarzelf blijft.
await ria.reload();
await ria.locator(`[data-cell="${otherKey}"] [data-booked="Katrien Peeters"]`).waitFor();
await ria.locator(`[data-cell="${otherKey}"]`).getByRole("button", { name: /^Reservatie weghalen/ }).click();
await ria.getByRole("status").getByText("is weggehaald").waitFor();
await ria.locator(`[data-cell="${otherKey}"][data-use="vrij"]`).waitFor();
await ria.locator(`[data-cell="${cellKey}"][data-use="reservatie"]`).waitFor();

await browser.close();
console.log(`Lokalen: ${roomName} gereserveerd voor lesuur ${Number(period) + 1} op ${date}; Katrien reserveerde ${otherKey}, Ria haalde dat weg.`);
