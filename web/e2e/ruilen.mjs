// End-to-end controle van lesuren ruilen: een leerkracht vraagt een collega van dezelfde klas om op een
// dag twee lessen van uur te wisselen, de collega aanvaardt, de roostermaker ziet de ruil bij de
// vervangingen, en de ruil gaat weer terug.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/ruilen.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const owner = { name: "Ria Roostermaker", email: `ria-ruil-${stamp}@example.com`, password: "geheim-wachtwoord-1" };
// Dezelfde familienaam als "Mevr. Peeters" uit de demoschool: wordt vanzelf gekoppeld.
const katrien = { name: "Katrien Peeters", email: `katrien-ruil-${stamp}@example.com`, password: "geheim-wachtwoord-2" };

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

async function invite(person) {
  await ria.goto(`${schoolUrl}/team`);
  await ria.getByLabel("E-mailadres").fill(person.email);
  await ria.getByRole("button", { name: "Uitnodiging maken" }).click();
  const link = await ria.locator("li, tr", { hasText: person.email }).last().locator("code").innerText();
  const page = await signUp(person, new URL(link).pathname);
  await page.getByRole("button", { name: "Uitnodiging aanvaarden" }).click();
  await page.waitForURL(/\/scholen\/[^/]+$/);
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

// 2. Katrien zoekt een lesdag (vanaf vandaag) waarop ze een lesuur kan ruilen.
const kp = await invite(katrien);
await kp.goto(`${schoolUrl}/mijn-dag`);
let date = "";
for (let i = 0; i < 8; i++) {
  await kp.getByRole("heading", { name: "Mijn dag" }).waitFor();
  date = await kp.locator("[data-my-day]").getAttribute("data-date");
  if ((await kp.getByRole("button", { name: "Een lesuur ruilen" }).count()) > 0) break;
  await kp.getByRole("link", { name: "Volgende lesdag" }).click();
  await kp.locator(`[data-my-day]:not([data-date="${date}"])`).waitFor();
}
await kp.getByRole("button", { name: "Een lesuur ruilen" }).click();
// Een les van één collega (niet van twee leerkrachten samen), zodat die collega een account kan maken.
const option = kp.locator("[data-swap-option]").filter({ hasNotText: / en / }).first();
const optionText = await option.innerText();
// "Ruilen met Wiskunde van Dhr. Janssens, 4de lesuur"
const match = /^Ruilen met (.+) van (.+), (\d+)(ste|de) lesuur$/.exec(optionText.trim());
assert.ok(match, `onverwachte keuze: ${optionText}`);
const colleagueName = match[2];
const subject = match[1];
await shot(kp, "ruilen-1-keuzes");
await option.click();
await kp.getByRole("status").getByText("Je vraag is verstuurd.", { exact: false }).waitFor();
await kp.locator('[data-swap="gevraagd"]').getByText(`Gevraagd aan ${colleagueName}`, { exact: false }).waitFor();
// Dezelfde vraag nog eens kan niet: de keuze staat er niet meer bij als open vraag.
assert.equal(await kp.locator('[data-swap="gevraagd"]').count(), 1);

// 3. De collega maakt een account (zelfde familienaam, dus gekoppeld) en ziet de vraag op Mijn dag.
const colleague = {
  name: `Tom ${colleagueName.replace(/^(Dhr\.|Mevr\.)\s*/, "")}`,
  email: `collega-ruil-${stamp}@example.com`,
  password: "geheim-wachtwoord-3",
};
const co = await invite(colleague);
await co.goto(`${schoolUrl}/mijn-dag?datum=${date}`);
const asked = co.locator('[data-swap="gevraagd"][data-incoming]');
await asked.getByText("Mevr. Peeters vraagt om te ruilen", { exact: false }).waitFor();
await shot(co, "ruilen-2-vraag");
await asked.getByRole("button", { name: "Aanvaarden" }).click();
await co.getByRole("status").getByText("Geruild.", { exact: false }).waitFor();
await co.locator('[data-swap="aanvaard"]').waitFor();
// Op de dag van de collega staat de les op haar nieuwe uur, met de reden erbij.
await co.locator('[data-entry="les"]', { hasText: "geruild met" }).first().waitFor();

// 4. Katrien ziet dat er geruild is: in haar dag en bij haar meldingen.
await kp.goto(`${schoolUrl}/mijn-dag?datum=${date}`);
await kp.locator('[data-swap="aanvaard"]').waitFor();
await kp.locator('[data-entry="les"]', { hasText: `geruild met ${subject} van ${colleagueName}` }).waitFor();
await shot(kp, "ruilen-3-geruild");
await kp.goto(`${schoolUrl}/meldingen`);
await kp.getByText(`${colleagueName} ruilt met je op`, { exact: false }).waitFor();

// 5. Ria ziet de ruil bij de vervangingen van die dag, en kreeg een melding.
await ria.goto(`${schoolUrl}/vervangingen?datum=${date}`);
await ria.locator("[data-swapped]").first().waitFor();
assert.equal(await ria.locator("[data-swapped]").count(), 2);
assert.match(await ria.locator("[data-swapped]").first().innerText(), /geruild met/);
await shot(ria, "ruilen-4-vervangingen");
await ria.goto(`${schoolUrl}/meldingen`);
await ria.getByText(`Mevr. Peeters en ${colleagueName} ruilen op`, { exact: false }).waitFor();

// 6. Katrien zet de ruil terug: de lessen staan weer op hun eigen uur.
await kp.goto(`${schoolUrl}/mijn-dag?datum=${date}`);
await kp.locator('[data-swap="aanvaard"]').getByRole("button", { name: "Terugzetten" }).click();
await kp.getByRole("status").getByText("De ruil is teruggezet.").waitFor();
await kp.locator('[data-swap="ongedaan"]').waitFor();
assert.equal(await kp.locator('[data-entry="les"]', { hasText: "geruild met" }).count(), 0);
await ria.goto(`${schoolUrl}/vervangingen?datum=${date}`);
await ria.getByRole("heading", { name: "Vervangingen" }).first().waitFor();
assert.equal(await ria.locator("[data-swapped]").count(), 0);

await browser.close();
console.log(`Ruilen: ${katrien.name} ruilde op ${date} met ${colleagueName} (${subject}) en zette het terug.`);
console.log("Alle controles geslaagd.");
