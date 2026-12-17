// End-to-end controle van leerkrachten met een eigen account: "Mijn rooster",
// zelf wensen doorgeven, en de roostermaker die ze overneemt of niet.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/leerkracht.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const owner = { name: "Ria Roostermaker", email: `ria-lk-${stamp}@example.com`, password: "geheim-wachtwoord-1" };
// Dezelfde familienaam als "Mevr. Peeters" uit de demoschool: wordt vanzelf gekoppeld.
const katrien = { name: "Katrien Peeters", email: `katrien-${stamp}@example.com`, password: "geheim-wachtwoord-2" };
const tom = { name: "Tom Leerkracht", email: `tom-lk-${stamp}@example.com`, password: "geheim-wachtwoord-3" };

const browser = await chromium.launch();
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png` });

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

// 1. Ria maakt een school met de demogegevens en publiceert een rooster.
const ria = await signUp(owner);
await ria.getByLabel("Naam van de school").fill("Sint-Jozefscollege");
await ria.getByRole("button", { name: "School aanmaken" }).click();
await ria.waitForURL(/\/scholen\/[^/]+$/);
const schoolUrl = ria.url();
assert.equal(await ria.getByRole("button", { name: "Mijn rooster" }).count(), 0, "de roostermaker is geen leerkracht");
await ria.getByRole("button", { name: "Rooster maken" }).click();
await ria.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 60_000 });
await ria.getByRole("button", { name: "Bewaren" }).click();
await ria.getByRole("button", { name: "Publiceren" }).click();
await ria.getByText("Gepubliceerd", { exact: true }).waitFor();

// 2. Twee leerkrachten uitnodigen.
async function invite(email) {
  await ria.goto(`${schoolUrl}/team`);
  await ria.getByLabel("E-mailadres").fill(email);
  await ria.getByRole("button", { name: "Uitnodiging maken" }).click();
  const row = ria.locator("li, tr", { hasText: email }).last();
  await row.waitFor();
  return row.locator("code").innerText();
}
const linkKatrien = await invite(katrien.email);
const linkTom = await invite(tom.email);

// 3. Katrien aanvaardt: haar naam past bij één leerkracht, dus ze begint bij haar eigen rooster.
const kp = await signUp(katrien, new URL(linkKatrien).pathname);
await kp.getByRole("button", { name: "Uitnodiging aanvaarden" }).click();
await kp.waitForURL(/\/scholen\/[^/]+$/);
await kp.getByRole("button", { name: "Mijn rooster", pressed: true }).waitFor();
await kp.getByRole("heading", { name: "Mevr. Peeters" }).waitFor();
assert.ok((await kp.locator("[data-lesson]").count()) >= 8, "haar lessen staan in het rooster");
await shot(kp, "1-mijn-rooster");

// 4. Tom heeft een naam die bij geen leerkracht past: nog geen eigen rooster.
const tp = await signUp(tom, new URL(linkTom).pathname);
await tp.getByRole("button", { name: "Uitnodiging aanvaarden" }).click();
await tp.waitForURL(/\/scholen\/[^/]+$/);
await tp.getByRole("tab", { name: "Klassen" }).waitFor();
assert.equal(await tp.getByRole("button", { name: "Mijn rooster" }).count(), 0);

// 5. Ria koppelt Tom aan Dhr. Janssens; Katrien staat al gekoppeld.
await ria.goto(`${schoolUrl}/team`);
assert.equal(await ria.getByLabel(`Leerkracht in het rooster voor ${katrien.name}`).inputValue(), "peeters");
await ria.getByLabel(`Leerkracht in het rooster voor ${tom.name}`).selectOption({ label: "Dhr. Janssens" });
await ria.getByLabel(`Leerkracht in het rooster voor ${tom.name}`).and(ria.locator(":not([disabled])")).waitFor();
await shot(ria, "2-team");
await tp.reload();
await tp.getByRole("button", { name: "Mijn rooster", pressed: true }).waitFor();
await tp.getByRole("heading", { name: "Dhr. Janssens" }).waitFor();
// Een leerkracht kan zelf niemand koppelen.
await tp.goto(`${schoolUrl}/team`);
assert.equal(await tp.getByLabel(/Leerkracht in het rooster voor/).count(), 0);
await tp.goto(schoolUrl);

// 6. Katrien geeft door dat ze maandag de eerste twee lesuren niet kan.
await kp.getByRole("button", { name: "Mijn wensen doorgeven" }).click();
const mine = kp.getByRole("dialog");
assert.ok(await mine.getByRole("button", { name: "Doorgeven aan de roostermaker" }).isDisabled(), "zonder wijziging valt er niets door te geven");
await mine.getByRole("button", { name: "Maandag, lesuur 1: vrij" }).click();
await mine.getByRole("button", { name: "Maandag, lesuur 2: vrij" }).click();
await mine.getByLabel(/Uitleg voor de roostermaker/).fill("Op maandagochtend breng ik de kinderen naar school.");
await shot(kp, "3-mijn-wensen");
await mine.getByRole("button", { name: "Doorgeven aan de roostermaker" }).click();
await mine.waitFor({ state: "detached" });
await kp.getByRole("button", { name: "Mijn wensen doorgeven" }).click();
await kp.locator('[data-wish-status="nieuw"]').waitFor();
await kp.getByRole("button", { name: "Maandag, lesuur 1: niet beschikbaar" }).waitFor();
await kp.getByRole("dialog").getByRole("button", { name: "Sluiten" }).click();

// Tom geeft ook iets door.
await tp.getByRole("button", { name: "Mijn wensen doorgeven" }).click();
await tp.getByRole("button", { name: "Donderdag, lesuur 8: vrij" }).click();
await tp.getByRole("button", { name: "Doorgeven aan de roostermaker" }).click();
await tp.getByRole("dialog").waitFor({ state: "detached" });

// 7. Ria ziet beide, neemt die van Katrien over en die van Tom niet.
await ria.goto(schoolUrl);
await ria.locator('[data-wish-requests="2"]').getByRole("button", { name: "Bekijken" }).click();
const requests = ria.getByRole("dialog");
const fromKatrien = requests.locator('[data-wish-request="Mevr. Peeters"]');
await fromKatrien.getByText("door Katrien Peeters").waitFor();
await fromKatrien.getByText("Op maandagochtend breng ik de kinderen naar school.").waitFor();
await fromKatrien.getByText("Gevraagd: 2 lesuren niet beschikbaar, 4 liever niet").waitFor();
await shot(ria, "4-wensen-bekijken");
await fromKatrien.getByRole("button", { name: "Overnemen", exact: true }).click();
await fromKatrien.waitFor({ state: "detached" });
await requests.locator('[data-wish-request="Dhr. Janssens"]').getByRole("button", { name: "Niet overnemen" }).click();
await requests.getByText("Alle wensen zijn behandeld.").waitFor();
await requests.getByRole("button", { name: "Sluiten" }).last().click();
assert.equal(await ria.locator("[data-wish-requests]").count(), 0, "de melding verdwijnt als alles behandeld is");

// De beschikbaarheid staat in de gegevens, en na herberekenen heeft Peeters maandagochtend vrij.
await ria.getByRole("button", { name: "Gegevens", exact: true }).click();
await ria.getByRole("button", { name: /^Leerkrachten/ }).click();
await ria.getByRole("button", { name: "2 u niet, 4 u liever niet" }).waitFor();
assert.equal(await ria.getByRole("button", { name: "Wijzigingen bewaren" }).count(), 0, "overnemen bewaart meteen");
await ria.getByRole("button", { name: "Rooster", exact: true }).first().click();
await ria.getByRole("button", { name: "Opnieuw berekenen" }).click();
await ria.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 60_000 });
await ria.getByRole("tab", { name: "Leerkrachten" }).click();
await ria.getByRole("button", { name: /^Mevr\. Peeters/ }).click();
const monday = ria.locator('[role=gridcell][data-slot="0-0"], [role=gridcell][data-slot="0-1"]');
assert.equal(await monday.count(), 2);
assert.equal(await monday.locator("[data-lesson]").count(), 0, "Peeters heeft maandag de eerste twee lesuren vrij");
await shot(ria, "5-na-overnemen");

// 8. Beide leerkrachten zien wat er met hun wensen gebeurd is.
await kp.reload();
await kp.getByRole("button", { name: "Mijn wensen doorgeven" }).click();
await kp.locator('[data-wish-status="overgenomen"]').waitFor();
await tp.reload();
await tp.getByRole("button", { name: "Mijn wensen doorgeven" }).click();
await tp.locator('[data-wish-status="geweigerd"]').waitFor();
await shot(tp, "6-niet-overgenomen");

await browser.close();
console.log("Alle controles geslaagd.");
