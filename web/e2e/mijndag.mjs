// End-to-end controle van "Mijn dag": een leerkracht ziet de eigen lessen van de dag, en na een
// afwezigheid wat wegvalt en een opdracht voor de vervanger; de roostermaker bekijkt de dag van elke
// leerkracht, ook die van de vervanger (met de opdracht).
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/mijndag.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const owner = { name: "Ria Roostermaker", email: `ria-md-${stamp}@example.com`, password: "geheim-wachtwoord-1" };
// Dezelfde familienaam als "Mevr. Peeters" uit de demoschool: wordt vanzelf gekoppeld.
const katrien = { name: "Katrien Peeters", email: `katrien-md-${stamp}@example.com`, password: "geheim-wachtwoord-2" };

const browser = await chromium.launch();
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });

async function signUp(person, next = "/scholen") {
  const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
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
await ria.getByRole("button", { name: "Rooster maken" }).click();
await ria.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await ria.getByRole("button", { name: "Bewaren" }).click();
await ria.getByRole("button", { name: "Publiceren" }).click();
await ria.getByText("Gepubliceerd", { exact: true }).waitFor();

// 2. Ria is niet gekoppeld: ze kiest een leerkracht om diens dag te zien.
await ria.getByRole("link", { name: "Mijn dag", exact: true }).click();
await ria.waitForURL(/\/mijn-dag$/);
await ria.locator("[data-not-linked]").waitFor();
await ria.getByLabel("Leerkracht").selectOption({ label: "Mevr. Peeters" });
await ria.getByRole("heading", { name: "De dag van Mevr. Peeters" }).waitFor();

// 3. Katrien (gekoppeld aan Mevr. Peeters) ziet haar eigen dag, zonder keuzelijst.
await ria.goto(`${schoolUrl}/team`);
await ria.getByLabel("E-mailadres").fill(katrien.email);
await ria.getByRole("button", { name: "Uitnodiging maken" }).click();
const invite = await ria.locator("li, tr", { hasText: katrien.email }).last().locator("code").innerText();
const kp = await signUp(katrien, new URL(invite).pathname);
await kp.getByRole("button", { name: "Uitnodiging aanvaarden" }).click();
await kp.waitForURL(/\/scholen\/[^/]+$/);
// De eerste lesdag (vanaf vandaag) waarop Mevr. Peeters les heeft.
let date = "";
await kp.goto(`${schoolUrl}/mijn-dag`);
for (let i = 0; i < 6; i++) {
  await kp.getByRole("heading", { name: "Mijn dag" }).waitFor();
  date = await kp.locator("[data-my-day]").getAttribute("data-date");
  if ((await kp.locator('[data-entry="les"]').count()) > 0) break;
  await kp.getByRole("link", { name: "Volgende lesdag" }).click();
  await kp.locator(`[data-my-day]:not([data-date="${date}"])`).waitFor();
}
const lessons = await kp.locator('[data-entry="les"]').count();
assert.ok(lessons > 0, "Mevr. Peeters heeft les op een van de komende lesdagen");
assert.equal(await kp.getByLabel("Leerkracht").count(), 0, "een leerkracht kiest geen andere leerkracht");
assert.equal(await kp.locator('[data-entry="les"][data-status="gewoon"]').count(), lessons);
await kp.locator("[data-day-summary]").getByText(/^\d+ less?en?\.$/).waitFor();
await shot(kp, "mijndag-1-leerkracht");

// 4. Katrien meldt zich zelf afwezig, trekt dat in (er is nog niets geregeld) en meldt het opnieuw.
await kp.getByRole("button", { name: "Afwezig melden" }).click();
await kp.getByLabel("Opmerking voor de vervanger").fill("Taken in de map");
await kp.getByRole("button", { name: "Afwezigheid melden" }).click();
await kp.getByRole("status").getByText(/^Je afwezigheid is gemeld\./).waitFor();
await kp.locator("[data-absent]").getByText("Je bent afwezig gemeld voor de hele dag (Taken in de map).").waitFor();
await kp.getByRole("button", { name: "Afwezigheid intrekken" }).click();
await kp.getByRole("status").getByText("Je afwezigheid is ingetrokken.").waitFor();
await kp.getByRole("button", { name: "Afwezig melden" }).waitFor();
assert.equal(await kp.locator("[data-absent]").count(), 0);
await kp.getByRole("button", { name: "Afwezig melden" }).click();
await kp.getByLabel("Opmerking voor de vervanger").fill("Taken in de map");
await kp.getByRole("button", { name: "Afwezigheid melden" }).click();
await kp.locator("[data-absent]").waitFor();
// Per les een opdracht voor wie overneemt: één klaarzetten.
const tasks = kp.locator("[data-own-tasks]");
await tasks.waitFor();
assert.equal(Number(await tasks.getAttribute("data-own-tasks")), lessons, "elke les van die dag");
await tasks.getByRole("textbox").first().fill("Werkbundel blz. 12 tot 14");
await tasks.getByRole("button", { name: "Opdrachten bewaren" }).click();
await kp.getByText("Je opdrachten zijn bewaard.", { exact: false }).waitFor();

// Ria ziet de afwezigheid bij de vervangingen, met "zelf gemeld", en laat de vervangers invullen.
await ria.goto(`${schoolUrl}/vervangingen?datum=${date}`);
await ria.locator("[data-substitutions]").waitFor();
await ria.locator('[data-absent="Mevr. Peeters"] [data-self-reported]').getByText("zelf gemeld").waitFor();
assert.equal(await ria.getByLabel(/^Opmerking bij de afwezigheid van Mevr\. Peeters/).inputValue(), "Taken in de map");
await ria.locator("[data-task]").getByText("Opdracht: Werkbundel blz. 12 tot 14").waitFor();
await ria.getByRole("button", { name: "Vul de beste vervangers in" }).click();
await ria.locator('[data-open-count="0"]').getByText("Alles is geregeld.").waitFor();
await ria.getByRole("button", { name: "Vervangingen bewaren" }).click();
await ria.getByRole("status").getByText("De vervangingen zijn bewaard.").waitFor();

// 5. Katrien ziet dat ze afwezig staat en wie haar lessen overneemt.
await kp.goto(`${schoolUrl}/mijn-dag?datum=${date}`);
await kp.locator("[data-absent]").getByText("Je bent afwezig gemeld voor de hele dag (Taken in de map).").waitFor();
// Nu de lessen geregeld zijn, trekt ze de afwezigheid niet meer zelf in.
await kp.locator("[data-arranged]").getByText(/regelde je lessen al/).waitFor();
assert.equal(await kp.getByRole("button", { name: "Afwezigheid intrekken" }).count(), 0);
assert.equal(await kp.locator('[data-entry="les"][data-status="vervalt"]').count(), lessons, "al haar lessen vallen weg");
const note = await kp.locator('[data-entry="les"][data-status="vervalt"]').first().innerText();
const substitute = /Vervangen door ([^\n]+)\.$/m.exec(note)?.[1];
assert.ok(substitute, `de vervanger staat erbij: ${note}`);
assert.equal(await kp.locator("[data-own-tasks]").getByRole("textbox").first().inputValue(), "Werkbundel blz. 12 tot 14", "de opdracht blijft na het bewaren door de roostermaker");
await shot(kp, "mijndag-2-afwezig");

// 5b. Hele week: die dag staat erin met de afwezigheid en de lessen die wegvallen.
await kp.getByRole("link", { name: "Hele week" }).click();
await kp.getByRole("heading", { name: "Mijn week" }).waitFor();
const weekDay = kp.locator(`[data-week-day="${date}"]`);
await weekDay.locator("[data-absent]").getByText("Je bent afwezig, de hele dag").waitFor();
assert.equal(await weekDay.locator('[data-entry="les"][data-status="vervalt"]').count(), lessons, "dezelfde lessen vallen weg in de week");
assert.ok((await kp.locator("[data-week-day]").count()) >= 4, "de lesdagen van de week");
await kp.locator("[data-week-summary]").getByText(/^(Deze|Volgende) week: .*1 dag afwezig\.$/).waitFor();
assert.equal(await weekDay.getByText("Taken in de map").count(), 0, "geen opmerking bij de afwezigheid in de week");
await shot(kp, "mijndag-2b-week");
await kp.getByRole("link", { name: "Volgende week" }).click();
await kp.waitForURL((u) => u.searchParams.get("datum") !== null && !kp.url().includes(`datum=${date}`));
await kp.locator("[data-my-week]").waitFor();
assert.equal(await kp.locator(`[data-week-day="${date}"]`).count(), 0);

// 6. Ria bekijkt de dag van de vervanger: de overgenomen les staat erbij.
await ria.goto(`${schoolUrl}/mijn-dag?datum=${date}`);
await ria.getByLabel("Leerkracht").selectOption({ label: substitute });
await ria.getByRole("heading", { name: `De dag van ${substitute}` }).waitFor();
const extra = ria.locator('[data-entry="overname"][data-status="erbij"]');
await extra.first().getByText(/Vervanger voor Mevr\. Peeters/).waitFor();
await ria.locator("[data-day-summary]").getByText(/overnames?/).waitFor();
await ria.locator('[data-entry="overname"]', { hasText: "Opdracht: Werkbundel blz. 12 tot 14" }).waitFor();
assert.equal(new URL(ria.url()).searchParams.get("datum"), date, "de datum blijft bij het kiezen van een leerkracht");
await shot(ria, "mijndag-3-vervanger");
// En de week van de vervanger, met de overname.
await ria.goto(`${schoolUrl}/mijn-dag/week?datum=${date}&leerkracht=${encodeURIComponent(new URL(ria.url()).searchParams.get("leerkracht") ?? "")}`);
await ria.getByRole("heading", { name: `De week van ${substitute}` }).waitFor();
await ria.locator(`[data-week-day="${date}"] [data-entry="overname"][data-status="erbij"]`).first().waitFor();
const taken = await extra.count();

// 7. Katrien zet haar dag in haar eigen agenda: een link die zonder aanmelden werkt.
await kp.goto(`${schoolUrl}/mijn-dag?datum=${date}`);
await kp.locator('[data-feed-link="uit"] summary').click();
await kp.getByRole("button", { name: "Link maken" }).click();
await kp.getByRole("status").getByText("De link is klaar.").waitFor();
await kp.locator('[data-feed-link="aan"]').waitFor();
const feedUrl = await kp.getByLabel("Link voor je agenda").inputValue();
assert.match(feedUrl, /\/agenda\/[A-Za-z0-9_-]{32}\.ics$/);
const feed = await fetch(feedUrl);
assert.equal(feed.status, 200);
assert.match(feed.headers.get("content-type") ?? "", /text\/calendar/);
const ics = await feed.text();
assert.match(ics, /BEGIN:VEVENT/);
assert.match(ics, /REFRESH-INTERVAL;VALUE=DURATION:PT2H/);
assert.match(ics, new RegExp(`DTSTART;TZID=Europe/Brussels:${date.replaceAll("-", "")}T`), "de lessen van die dag staan erin");
assert.match(ics, /SUMMARY:Valt weg: /, "de lessen die wegvallen omdat ze afwezig is");
await shot(kp, "mijndag-4-agenda");
// Ze zet het abonnement uit: de oude link werkt niet meer.
await kp.getByRole("button", { name: "Abonnement uitzetten" }).click();
await kp.getByRole("status").getByText(/Het abonnement werkt niet meer/).waitFor();
assert.equal((await fetch(feedUrl)).status, 404);

await browser.close();
console.log(`Mijn dag: Mevr. Peeters ${lessons} lessen op ${date}, afwezig; ${substitute} neemt er ${taken} over.`);
