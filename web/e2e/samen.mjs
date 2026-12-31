// End-to-end controle van samen aan de gegevens werken: twee collega's bewerken tegelijk, Roostr
// toont wie er nog bezig is, voegt hun wijzigingen samen in plaats van ze weg te gooien, werkt een
// scherm zonder eigen wijzigingen vanzelf bij, en laat kiezen als ze allebei hetzelfde wijzigden.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/samen.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { openData } from "./lib.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const owner = { name: "Ria Roostermaker", email: `ria-samen-${stamp}@example.com`, password: "geheim-wachtwoord-1" };
const colleague = { name: "Rob Collega", email: `rob-samen-${stamp}@example.com`, password: "geheim-wachtwoord-2" };

const browser = await chromium.launch();
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png` });
// De werkruimte vraagt elke 20 seconden naar de nieuwste versie.
const POLL = { timeout: 30_000 };

async function signUp(person, next = "/scholen") {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: shots ? 2 : 1 });
  const page = await context.newPage();
  page.on("dialog", (d) => d.accept());
  await page.goto(`${base}/login?mode=registreren&next=${encodeURIComponent(next)}`);
  await page.getByLabel("Naam").fill(person.name);
  await page.getByLabel("E-mailadres").fill(person.email);
  await page.getByLabel("Wachtwoord").fill(person.password);
  await page.getByRole("button", { name: "Account maken" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}

const section = async (page, name) => {
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
};
const nameInput = (page, value) => page.locator(`input[aria-label="Naam"][value="${value}"]`);
const teacherRow = (page, name) => page.locator("tbody tr", { has: nameInput(page, name) });
const target = (page, name) => teacherRow(page, name).getByLabel("Opdracht in lesuren per week");
async function save(page) {
  await page.getByRole("button", { name: "Wijzigingen bewaren" }).click();
}
async function saved(page) {
  await page.getByRole("button", { name: /^(Wijzigingen bewaren|Bezig…)$/ }).waitFor({ state: "detached", timeout: 30_000 });
}
async function addRoom(page, name) {
  await section(page, "Lokalen");
  await page.getByLabel("Lokalen toevoegen").fill(name);
  await page.getByLabel("Lokalen toevoegen").press("Enter");
  await nameInput(page, name).waitFor();
}
async function addTeacher(page, name) {
  await section(page, "Leerkrachten");
  await page.getByLabel("Meerdere leerkrachten tegelijk toevoegen").fill(name);
  await page.getByLabel("Meerdere leerkrachten tegelijk toevoegen").press("Enter");
  await nameInput(page, name).waitFor();
}

// 1. Ria maakt een school met de demo en nodigt Rob uit als roostermaker.
const ria = await signUp(owner);
await ria.getByLabel("Naam van de school").fill("College Samen");
await ria.getByLabel(/Begin met de gegevens van de demoschool/).check();
await ria.getByRole("button", { name: "School aanmaken" }).click();
await ria.waitForURL(/\/scholen\/[^/]+$/);
const schoolUrl = ria.url();
await ria.goto(`${schoolUrl}/team`);
await ria.getByLabel("E-mailadres").fill(colleague.email);
await ria.locator("form").getByRole("combobox").selectOption("roostermaker");
await ria.getByRole("button", { name: "Uitnodiging maken" }).click();
const row = ria.locator("li, tr", { hasText: colleague.email }).last();
await row.locator("code").waitFor();
const link = await row.locator("code").innerText();
const rob = await signUp(colleague, new URL(link).pathname);
await rob.getByRole("button", { name: "Uitnodiging aanvaarden" }).click();
await rob.waitForURL(/\/scholen\/[^/]+$/);

await ria.goto(schoolUrl);
await openData(ria);
await openData(rob);

// 2. Ria voegt een lokaal toe en bewaart nog niet: Rob ziet dat ze bezig is.
await addRoom(ria, "Turnzaal Samen");
await rob.locator("[data-presence]", { hasText: "Ria Roostermaker" }).waitFor(POLL);
await shot(rob, "samen-1-ook-bezig");

// 3. Rob voegt intussen een leerkracht toe en bewaart eerst. Ria ziet dat er een nieuwere versie is.
await addTeacher(rob, "Mevr. Nieuw");
await save(rob);
await saved(rob);
await ria.locator("[data-remote-change]", { hasText: "Rob Collega bewaarde de gegevens" }).waitFor(POLL);

// 4. Ria bewaart: niets gaat verloren, beide wijzigingen staan erin.
await save(ria);
await ria.locator("[data-sync-notice]", { hasText: "Bewaard en samengevoegd met de wijzigingen van Rob Collega." }).waitFor();
await saved(ria);
await shot(ria, "samen-2-samengevoegd");
await ria.reload();
await openData(ria);
await section(ria, "Lokalen");
await nameInput(ria, "Turnzaal Samen").waitFor();
await section(ria, "Leerkrachten");
await nameInput(ria, "Mevr. Nieuw").waitFor();

// 5. Rob had niets meer gewijzigd: zijn scherm werkt vanzelf bij met het lokaal van Ria.
await rob.locator("[data-sync-notice]", { hasText: /Bijgewerkt met de wijzigingen van Ria Roostermaker \(\d\d:\d\d\): 1 lokaal erbij/ }).waitFor(POLL);
await section(rob, "Lokalen");
await nameInput(rob, "Turnzaal Samen").waitFor();

// 6. Allebei een andere opdracht voor Dhr. Janssens: Ria kiest welke blijft.
await section(rob, "Leerkrachten");
await section(ria, "Leerkrachten");
await target(rob, "Dhr. Janssens").fill("18");
await target(ria, "Dhr. Janssens").fill("20");
// Ria wijzigt ook iets wat niet botst: dat blijft gewoon.
await target(ria, "Mevr. Peeters").fill("22");
await save(rob);
await saved(rob);
await save(ria);
const dialog = ria.locator("[data-merge-dialog]");
await dialog.waitFor();
assert.match(await dialog.getByRole("heading").innerText(), /Jij en Rob Collega wijzigden hetzelfde/);
const conflicts = dialog.locator("[data-conflict]");
assert.equal(await conflicts.count(), 1);
assert.match(await conflicts.first().innerText(), /Leerkracht Dhr\. Janssens: opdracht/);
assert.ok(await dialog.getByLabel("Jouw versie: 20").isChecked(), "standaard blijft jouw versie");
await shot(ria, "samen-3-botsing");
await dialog.getByLabel("Versie van Rob Collega: 18").check();
await dialog.getByRole("button", { name: "Samenvoegen en bewaren" }).click();
await ria.locator("[data-sync-notice]", { hasText: "Bewaard en samengevoegd" }).waitFor();
await saved(ria);
await ria.reload();
await openData(ria);
await section(ria, "Leerkrachten");
assert.equal(await target(ria, "Dhr. Janssens").inputValue(), "18");
assert.equal(await target(ria, "Mevr. Peeters").inputValue(), "22");

// 7. De vorige versies tonen wie wat bewaarde.
await ria.goto(`${schoolUrl}/gegevens/geschiedenis`);
await ria.getByText("Rob Collega").first().waitFor();

await browser.close();
console.log("Samen bewerken werkt: wie bezig is, samenvoegen, vanzelf bijwerken en kiezen bij een botsing.");
