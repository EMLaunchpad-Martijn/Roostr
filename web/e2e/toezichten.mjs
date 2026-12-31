// End-to-end controle van toezichten: plaatsen kiezen, eerlijk verdelen, bewaren, de leerkracht
// ziet de eigen toezichten, en bij een afwezigheid staat het toezicht bij de vervangingen.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/toezichten.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { downloadWorkbook } from "./lib.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const owner = { name: "Ria Roostermaker", email: `ria-tz-${stamp}@example.com`, password: "geheim-wachtwoord-1" };
const katrien = { name: "Katrien Peeters", email: `katrien-tz-${stamp}@example.com`, password: "geheim-wachtwoord-2" };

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
await ria.getByRole("button", { name: "Rooster maken" }).click();
await ria.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await ria.getByRole("button", { name: "Bewaren" }).click();
await ria.getByRole("button", { name: "Publiceren" }).click();
await ria.getByText("Gepubliceerd", { exact: true }).waitFor();

// 2. Plaatsen kiezen: de speelplaats op elke pauze, de refter met twee mensen maar niet voor de eerste les op woensdag.
await ria.getByRole("link", { name: "Toezichten", exact: true }).click();
await ria.waitForURL(/\/toezichten$/);
await ria.getByRole("button", { name: "Speelplaats", exact: true }).click();
await ria.getByLabel("Nieuwe plaats").fill("Refter");
await ria.getByRole("button", { name: "Plaats toevoegen" }).click();
const refter = ria.locator('[data-post="Refter"]');
await refter.getByLabel("Aantal mensen op Refter").selectOption("2");
// De demoschool heeft vier pauzes per dag (voor de eerste les, twee speeltijden, de middag), op woensdag twee.
await refter.getByText("op alle pauzes").waitFor();
await refter.getByLabel("Refter: Woensdag, voor de eerste les").uncheck();
await refter.getByText("op 17 van de 18 pauzes").waitFor();
assert.equal(await refter.getByLabel("Refter: Woensdag, middagpauze").count(), 0, "op woensdag is er na de middag geen les");
// De bus: alleen na de laatste les, elke dag (op woensdag na de middag). Een vinkje voor de eerste les erbij en weer weg.
await ria.getByLabel("Nieuwe plaats").fill("Bus");
await ria.getByRole("button", { name: "Plaats toevoegen" }).click();
const bus = ria.locator('[data-post="Bus"]');
await bus.getByText("alleen elke dag na de laatste les").waitFor();
assert.ok(await bus.getByLabel("Bus: Woensdag, na de laatste les").isChecked());
assert.equal(await bus.getByRole("button", { name: "Alleen na de laatste les" }).count(), 0);
await bus.getByLabel("Bus: Maandag, voor de eerste les").check();
await bus.getByText("op 1 van de 18 pauzes, en elke dag na de laatste les").waitFor();
await bus.getByRole("button", { name: "Alleen na de laatste les" }).click();
await bus.getByText("alleen elke dag na de laatste les").waitFor();
await refter.getByText("op 17 van de 18 pauzes").waitFor();

// 3. Eerlijk verdelen: elke plek bezet, zonder botsingen.
await ria.getByRole("button", { name: "Verdeel eerlijk" }).click();
await ria.locator('[data-duty-open="0"]').getByText("Elke plaats is bezet.").waitFor();
assert.equal(await ria.locator('[data-duties] [role="alert"]').count(), 0);
const filled = await ria.locator("[data-duty] select").evaluateAll((els) => els.filter((e) => e.value).length);
assert.equal(filled, 18 + 17 * 2 + 5);
// De gekozen naam staat zonder uitleg in de lijst: even leegmaken om bij iedereen de reden te zien, dan terugzetten.
// Op een dag zonder les op het laatste lesuur (het berekende rooster verschilt) is iedereen "al klaar": kijk dus alle dagen na.
const busReasons = [];
for (const day of ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag"]) {
  const busSelect = ria.getByLabel(`Bus, ${day}, na de laatste les`);
  if ((await busSelect.count()) === 0) continue;
  const busChoice = await busSelect.inputValue();
  await busSelect.selectOption("");
  busReasons.push(...(await busSelect.locator("option").allInnerTexts()));
  await busSelect.selectOption(busChoice);
}
assert.ok(busReasons.some((o) => /geeft het laatste lesuur/.test(o)), busReasons.join(" | "));
// Bij een keuzelijst staat waarom iemand past.
const options = await ria.getByLabel("Speelplaats, Maandag, voor de eerste les").locator("option").allInnerTexts();
assert.ok(options.some((o) => /les na de pauze|voor en na de pauze/.test(o)), options.join(" | "));
await ria.locator("[data-duty-load] summary").click();
const loads = await ria.locator("[data-load]").count();
assert.ok(loads >= 10, "de verdeling per leerkracht staat erbij");
await shot(ria, "toezichten-1-verdeeld");
await ria.getByRole("button", { name: "Toezichten bewaren" }).click();
await ria.getByRole("status").getByText("De toezichten zijn bewaard.").waitFor();
await ria.reload();
await ria.locator('[data-duty-open="0"]').waitFor();
assert.equal(await ria.locator("[data-duty] select").evaluateAll((els) => els.filter((e) => e.value).length), filled);

// Afdrukken: namen in plaats van keuzelijsten.
await ria.emulateMedia({ media: "print" });
assert.equal(await ria.getByRole("button", { name: "Verdeel eerlijk" }).isVisible(), false);
assert.ok(await ria.locator("[data-duty-names]").first().isVisible());
await shot(ria, "toezichten-2-afdruk");
await ria.emulateMedia({ media: "screen" });
// Het toezichtrooster als Excel-werkmap: elke pauze met wie er staat, en een telling per leerkracht.
const dutyBook = await downloadWorkbook(ria, ria.getByRole("button", { name: "Naar Excel" }));
assert.equal(dutyBook.name, "sint-jozefscollege-toezichten.xlsx");
assert.deepEqual(dutyBook.sheets, ["Toezichten", "Per leerkracht"]);
assert.ok(dutyBook.logo && dutyBook.text.includes("Toezichten Sint-Jozefscollege") && dutyBook.text.includes("Speelplaats"), dutyBook.text.slice(0, 300));

// 4. Katrien (Mevr. Peeters) ziet haar eigen toezichten en kan niets wijzigen.
await ria.goto(`${schoolUrl}/team`);
await ria.getByLabel("E-mailadres").fill(katrien.email);
await ria.getByRole("button", { name: "Uitnodiging maken" }).click();
const invite = await ria.locator("li, tr", { hasText: katrien.email }).last().locator("code").innerText();
const kp = await signUp(katrien, new URL(invite).pathname);
await kp.getByRole("button", { name: "Uitnodiging aanvaarden" }).click();
await kp.waitForURL(/\/scholen\/[^/]+$/);
await kp.getByRole("button", { name: "Mijn rooster", pressed: true }).waitFor();
const mine = Number(await kp.locator("[data-my-duties]").getAttribute("data-my-duties"));
assert.ok(mine > 0, "Mevr. Peeters heeft toezichten");
// Onder haar rooster staan haar toezichten.
await kp.locator(`[data-outside-duties="${mine}"]`).getByText("Toezichten:").waitFor();
await kp.getByRole("link", { name: `Mijn toezichten (${mine})` }).click();
await kp.waitForURL(/\/toezichten$/);
await kp.locator(`[data-my-duties="${mine}"]`).getByRole("heading", { name: "Jouw toezichten" }).waitFor();
assert.equal(await kp.getByRole("button", { name: "Verdeel eerlijk" }).count(), 0);
assert.equal(await kp.locator("[data-duty] select").count(), 0);
await shot(kp, "toezichten-3-leerkracht");
// In de eigen agenda: elke week, zonder vakanties.
const calendar = kp.waitForEvent("download");
await kp.getByRole("button", { name: "Zet in je agenda" }).click();
const ics = await calendar;
assert.equal(ics.suggestedFilename(), "toezichten-mevr-peeters.ics");
const icsText = await readFile(await ics.path(), "utf8");
assert.ok(icsText.startsWith("BEGIN:VCALENDAR") && icsText.includes("RRULE:FREQ=WEEKLY") && icsText.includes("SUMMARY:Toezicht "), icsText.slice(0, 400));


// 5. Mevr. Peeters is afwezig op een dag met een toezicht: het staat bij de vervangingen.
await ria.goto(`${schoolUrl}/vervangingen`);
const planner = ria.locator("[data-substitutions]");
let date = "";
for (let i = 0; i < 6; i++) {
  date = await planner.getAttribute("data-date");
  await ria.getByLabel("Afwezige leerkracht toevoegen").selectOption({ label: "Mevr. Peeters" });
  await ria.locator('[data-absent="Mevr. Peeters"]').waitFor();
  if ((await ria.locator("[data-affected-duty]").count()) > 0) break;
  await ria.getByRole("button", { name: "Mevr. Peeters is toch aanwezig" }).click();
  await ria.getByRole("link", { name: "Volgende lesdag" }).click();
  await ria.locator(`[data-substitutions]:not([data-date="${date}"])`).waitFor();
}
const duty = ria.locator("[data-affected-duty]").first();
assert.ok((await duty.count()) > 0, "Mevr. Peeters heeft een toezicht op een van de komende lesdagen");
const dutySelect = duty.getByLabel(/^Wie neemt het toezicht over: /);
const choices = await dutySelect.locator("option").allInnerTexts();
assert.ok(!choices.some((o) => o.startsWith("Mevr. Peeters")));
await dutySelect.selectOption({ index: 2 });
const substitute = choices[2].split(":")[0];
await ria.getByRole("button", { name: "Vervangingen bewaren" }).click();
await ria.getByRole("status").getByText("De vervangingen zijn bewaard.").waitFor();
await ria.reload();
assert.equal(await ria.locator("[data-affected-duty]").first().getAttribute("data-decided"), "ja");
await ria.getByRole("heading", { name: "Toezichten zonder toezichthouder" }).waitFor();
await ria.waitForTimeout(300);
await shot(ria, "toezichten-4-vervanging");

await kp.goto(`${schoolUrl}/vervangingen?datum=${date}`);
await kp.locator('[data-mine-item="toezicht-afwezig"]').first().getByText(`${substitute} neemt het toezicht op`).waitFor();

await browser.close();
console.log(`Toezichten: ${filled} plekken verdeeld; Mevr. Peeters heeft er ${mine}; op ${date} neemt ${substitute} er een over.`);
