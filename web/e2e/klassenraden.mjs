// End-to-end controle van de klassenraden: momenten kiezen, verdelen zonder dat iemand op twee
// plaatsen tegelijk moet zijn, met de hand verplaatsen, bewaren, naar Excel, en een leerkracht ziet
// de eigen klassenraden, ook bij "Mijn dag".
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/klassenraden.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { downloadWorkbook } from "./lib.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const owner = { name: "Ria Roostermaker", email: `ria-kr-${stamp}@example.com`, password: "geheim-wachtwoord-1" };
const katrien = { name: "Katrien Peeters", email: `katrien-kr-${stamp}@example.com`, password: "geheim-wachtwoord-2" };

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

// 1. Een school met de demogegevens en een gepubliceerd rooster (voor Mijn dag).
const ria = await signUp(owner);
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

// 2. Twee momenten: dinsdag van 13 tot 14 uur, woensdag van 13 tot 15 uur, klassenraden van 30 minuten.
await ria.getByRole("link", { name: "Klassenraden", exact: true }).click();
await ria.waitForURL(/\/klassenraden$/);
const setup = ria.locator("[data-council-setup]");
await setup.getByText("Nog geen momenten").waitFor();
await ria.getByLabel("Naam van de klassenraden").fill("Klassenraden juni");
await setup.getByRole("button", { name: "Moment toevoegen" }).click();
await setup.getByRole("button", { name: "Moment toevoegen" }).click();
await ria.getByLabel("Datum van moment 1").fill("2027-06-22");
await ria.getByLabel("Begin van moment 1").fill("13:00");
await ria.getByLabel("Einde van moment 1").fill("14:00");
await ria.getByLabel("Datum van moment 2").fill("2027-06-23");
await ria.getByLabel("Begin van moment 2").fill("13:00");
await ria.getByLabel("Einde van moment 2").fill("15:00");
const capacity = await setup.locator("[data-council-capacity]").innerText();
const [, needed] = /^(\d+) klassenra/.exec(capacity);
assert.match(capacity, / en 6 plaatsen\./, capacity);
assert.ok(Number(needed) >= 2 && Number(needed) <= 6, capacity);

// 3. Verdelen: elke klas een plaats, niemand dubbel.
await ria.getByRole("button", { name: "Klassenraden verdelen" }).click();
await ria.getByText(`Alle ${needed} klassenraden hebben een plaats.`, { exact: false }).waitFor();
assert.equal(await ria.locator("[data-council-issues]").count(), 0);
assert.equal(await ria.locator("[data-council]").count(), Number(needed));
const headings = await ria.locator("[data-council-overview] h3").allInnerTexts();
assert.deepEqual(headings, ["dinsdag 22 juni 2027, 13.00 tot 14.00 uur", "woensdag 23 juni 2027, 13.00 tot 15.00 uur"]);
// Alle vier de klassen passen na elkaar op woensdag: iedereen komt één keer, niemand wacht.
await ria.locator("[data-council-totals]").getByText("Samen komen de leerkrachten 12 keer en niemand moet wachten tussen twee klassenraden.").waitFor();
await shot(ria, "klassenraden-1-verdeeld");

// 4. Met de hand twee klassen op hetzelfde uur zetten: Roostr waarschuwt.
await ria.getByText("Een klassenraad verplaatsen").click();
const classNames = await ria.locator("[data-council]").evaluateAll((rows) => rows.map((r) => r.getAttribute("data-council")));
const [first, second] = classNames;
const target = await ria.getByLabel(`Plaats van ${first}`).inputValue();
await ria.getByLabel(`Plaats van ${second}`).selectOption(target);
await ria.locator("[data-council-issues]").getByText(/staan 2 klassenraden tegelijk, er kunnen er 1\./).waitFor();
assert.ok((await ria.locator("[data-trouble]").count()) >= 2);
// Opnieuw verdelen lost het op; dan bewaren.
await ria.getByRole("button", { name: "Klassenraden verdelen" }).click();
await ria.locator("[data-council-issues]").waitFor({ state: "detached" });
await ria.getByRole("button", { name: "Klassenraden bewaren" }).click();
await ria.getByText("De klassenraden zijn bewaard.").waitFor();

// 5. Na herladen staat alles er nog.
await ria.reload();
await ria.getByRole("heading", { name: "Klassenraden juni", level: 1 }).waitFor();
assert.equal(await ria.locator("[data-council]").count(), Number(needed));
assert.equal(await ria.getByLabel("Duur van een klassenraad").inputValue(), "30");

// 6. Naar Excel: elke klassenraad met wie erbij moet zijn, en per leerkracht.
const book = await downloadWorkbook(ria, ria.getByRole("button", { name: "Naar Excel" }));
assert.equal(book.name, "sint-jozefscollege-klassenraden.xlsx");
assert.deepEqual(book.sheets, ["Klassenraden", "Per leerkracht"]);
assert.ok(book.logo && book.text.includes("Klassenraden juni Sint-Jozefscollege") && book.text.includes("woensdag 23 juni 2027"), book.text.slice(0, 300));

// 7. Katrien (Mevr. Peeters) ziet haar eigen klassenraden en kan niets wijzigen.
await ria.goto(`${schoolUrl}/team`);
await ria.getByLabel("E-mailadres").fill(katrien.email);
await ria.getByRole("button", { name: "Uitnodiging maken" }).click();
const invite = await ria.locator("li, tr", { hasText: katrien.email }).last().locator("code").innerText();
const kp = await signUp(katrien, new URL(invite).pathname);
await kp.getByRole("button", { name: "Uitnodiging aanvaarden" }).click();
await kp.waitForURL(/\/scholen\/[^/]+$/);
await kp.goto(`${schoolUrl}/klassenraden`);
const mine = Number(await kp.locator("[data-my-councils]").getAttribute("data-my-councils"));
assert.ok(mine > 0, "Mevr. Peeters heeft klassenraden");
assert.equal(await kp.getByRole("button", { name: "Klassenraden verdelen" }).count(), 0);
assert.equal(await kp.locator("[data-council-setup]").count(), 0);
const myText = await kp.locator("[data-my-councils]").innerText();
await kp.getByRole("heading", { name: "Jouw klassenraden" }).waitFor();
await shot(kp, "klassenraden-2-leerkracht");
// In de eigen agenda: elke klassenraad een afspraak.
const calendar = kp.waitForEvent("download");
await kp.getByRole("button", { name: "Zet in je agenda" }).click();
const ics = await calendar;
assert.equal(ics.suggestedFilename(), "klassenraden-mevr-peeters.ics");
const icsText = await readFile(await ics.path(), "utf8");
assert.ok(icsText.includes("SUMMARY:Klassenraad 1A") && icsText.includes("DTSTART;TZID=Europe/Brussels:202706"), icsText.slice(0, 400));

// 8. Bij Mijn dag staat de klassenraad na de lessen.
const date = myText.includes("dinsdag 22 juni 2027") ? "2027-06-22" : "2027-06-23";
await kp.goto(`${schoolUrl}/mijn-dag?datum=${date}`);
const council = kp.locator("[data-entry]", { hasText: "Klassenraad" }).first();
await council.waitFor();
assert.match(await council.innerText(), /13\.\d\d tot 1\d\.\d\d/);

await browser.close();
console.log(`Klassenraden: ${needed} klassen verdeeld; Mevr. Peeters heeft er ${mine === 1 ? "1 moment" : `${mine} momenten`}.`);
console.log("Alle controles geslaagd.");
