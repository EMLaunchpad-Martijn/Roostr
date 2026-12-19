// End-to-end controle van het oudercontact: de avond kiezen, gezinnen invullen en plakken uit Excel,
// de gesprekken verdelen zonder dubbele afspraken, briefjes voor de ouders, Excel, en een leerkracht
// ziet alleen de eigen gesprekken, ook bij "Mijn dag".
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/oudercontact.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { downloadWorkbook } from "./lib.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const owner = { name: "Ria Roostermaker", email: `ria-oc-${stamp}@example.com`, password: "geheim-wachtwoord-1" };
const katrien = { name: "Katrien Peeters", email: `katrien-oc-${stamp}@example.com`, password: "geheim-wachtwoord-2" };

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

// 2. De avond: donderdag 4 maart 2027 van 17 tot 18 uur, gesprekken van 10 minuten.
await ria.getByRole("link", { name: "Oudercontact", exact: true }).click();
await ria.waitForURL(/\/oudercontact$/);
const setup = ria.locator("[data-evening-setup]");
await setup.getByText("Nog geen gezinnen").waitFor();
await ria.getByLabel("Naam van het oudercontact").fill("Oudercontact maart");
await ria.getByLabel("Datum van het oudercontact").fill("2027-03-04");
await ria.getByLabel("Begin van het oudercontact").fill("17:00");
await ria.getByLabel("Einde van het oudercontact").fill("18:00");
await ria.locator("[data-evening-label]").getByText("donderdag 4 maart 2027, 17.00 tot 18.00 uur").waitFor();
await setup.locator("[data-evening-capacity]").getByText(/^Elke leerkracht heeft plaats voor 6 gesprekken\./).waitFor();

// 3. Een gezin met de hand: Lotte uit 1A wil Mevr. Peeters en Dhr. Janssens spreken, liefst vroeg.
await setup.getByRole("button", { name: "Gezin toevoegen" }).click();
await ria.getByLabel("Naam of code van leerling 1").fill("Lotte V.");
await ria.getByLabel("Klas van Lotte V.").selectOption({ label: "1A" });
await ria.getByLabel("Lotte V. wil Mevr. Peeters spreken").check();
await ria.getByLabel("Lotte V. wil Dhr. Janssens spreken").check();
await ria.getByLabel("Voorkeur van Lotte V.").selectOption("vroeg");

// 4. Drie strookjes plakken uit Excel, één met een leerkracht die niet bestaat.
await setup.getByText("Plakken uit Excel").click();
await ria.getByLabel("Geplakte strookjes").fill(
  ["Leerling\tKlas\tLeerkrachten\tVoorkeur", "Sem D.\t1B\tPeeters, Janssens, Claes\t", "Noor B.\t2A\tJanssens\tlaat", "Jan K.\t2B\tPeeters, Meneer X\t"].join("\n"),
);
await ria.getByRole("button", { name: "Gezinnen toevoegen" }).click();
await ria.getByText("3 gezinnen toegevoegd.").waitFor();
await ria.locator("[data-paste-problems]").getByText('Rij 4: leerkracht "Meneer X" bestaat niet.').waitFor();
assert.equal(await ria.locator("[data-family]").count(), 4);
await setup.locator("[data-evening-capacity]").getByText(/4 gezinnen vragen samen 7 gesprekken, de drukste leerkracht heeft er 3\./).waitFor();

// 5. Verdelen en bewaren.
await ria.getByRole("button", { name: "Gesprekken verdelen" }).click();
await ria.getByText("Alle 7 gesprekken hebben een plaats.", { exact: false }).waitFor();
assert.equal(await ria.locator("[data-evening-issues]").count(), 0);
await ria.locator("[data-evening-totals]").getByText("7 gesprekken. Geen enkel gezin moet wachten tussen twee gesprekken.").waitFor();
const peeters = await ria.locator('[data-teacher-meetings="Mevr. Peeters"]').innerText();
assert.match(peeters, /Lotte V\. \(1A\)/);
assert.match(peeters, /Sem D\. \(1B\)/);
// Lotte wou vroeg komen: haar gesprekken liggen voor half zes.
await shot(ria, "oudercontact-1-verdeeld");
await ria.getByRole("button", { name: "Briefjes voor de ouders" }).click();
const lotte = await ria.locator('[data-family-slip="Lotte V."]').innerText();
assert.match(lotte, /Oudercontact voor Lotte V\. \(1A\)/);
const times = [...lotte.matchAll(/^(\d\d)\.(\d\d) tot/gm)].map((m) => `${m[1]}${m[2]}`);
assert.equal(times.length, 2, lotte);
assert.ok(times.every((t) => t < "1730"), `Lotte komt vroeg: ${times}`);
await ria.getByRole("button", { name: "Oudercontact bewaren" }).click();
await ria.getByText("Het oudercontact is bewaard.").waitFor();

// 6. Na herladen staat alles er nog; naar Excel.
await ria.reload();
await ria.getByRole("heading", { name: "Oudercontact maart", level: 1 }).waitFor();
assert.equal(await ria.locator("[data-family]").count(), 4);
const book = await downloadWorkbook(ria, ria.getByRole("button", { name: "Naar Excel" }));
assert.equal(book.name, "sint-jozefscollege-oudercontact.xlsx");
assert.deepEqual(book.sheets, ["Per leerkracht", "Per gezin"]);
assert.ok(book.logo && book.text.includes("Oudercontact maart Sint-Jozefscollege") && book.text.includes("Lotte V."), book.text.slice(0, 300));

// 7. Katrien (Mevr. Peeters) ziet alleen haar eigen gesprekken.
await ria.goto(`${schoolUrl}/team`);
await ria.getByLabel("E-mailadres").fill(katrien.email);
await ria.getByRole("button", { name: "Uitnodiging maken" }).click();
const invite = await ria.locator("li, tr", { hasText: katrien.email }).last().locator("code").innerText();
const kp = await signUp(katrien, new URL(invite).pathname);
await kp.getByRole("button", { name: "Uitnodiging aanvaarden" }).click();
await kp.waitForURL(/\/scholen\/[^/]+$/);
await kp.goto(`${schoolUrl}/oudercontact`);
await kp.getByRole("heading", { name: "Jouw gesprekken" }).waitFor();
assert.equal(Number(await kp.locator("[data-my-meetings]").getAttribute("data-my-meetings")), 3);
const page = await kp.locator("main").innerText();
assert.ok(page.includes("Lotte V.") && page.includes("Sem D.") && page.includes("Jan K."));
assert.ok(!page.includes("Noor B."), "Noor wil Mevr. Peeters niet spreken: Katrien ziet haar niet");
assert.equal(await kp.locator("[data-evening-setup]").count(), 0);
await shot(kp, "oudercontact-2-leerkracht");
// In de eigen agenda: één afspraak met de lijst van gesprekken.
const calendar = kp.waitForEvent("download");
await kp.getByRole("button", { name: "Zet in je agenda" }).click();
const ics = await calendar;
assert.equal(ics.suggestedFilename(), "oudercontact-mevr-peeters.ics");
const icsText = (await readFile(await ics.path(), "utf8")).replace(/\r\n /g, "");
assert.ok(icsText.includes("SUMMARY:Oudercontact maart") && icsText.includes("DTSTART;TZID=Europe/Brussels:20270304T17") && icsText.includes("Lotte V. (1A)"), icsText);

// 8. Bij Mijn dag staat het oudercontact na de lessen.
await kp.goto(`${schoolUrl}/mijn-dag?datum=2027-03-04`);
const entry = kp.locator("[data-entry]", { hasText: "Oudercontact maart" });
await entry.waitFor();
assert.match(await entry.innerText(), /3 gesprekken\./);

await browser.close();
console.log("Alle controles geslaagd.");
