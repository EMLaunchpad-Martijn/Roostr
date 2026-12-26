// De AI-assistent in de browser: vragen stellen, voorstellen toepassen en negeren.
// De antwoorden komen van een nagebootste Claude API (e2e/claude-stub.mjs) die dit
// script zelf start; dit test dus het scherm en de koppeling, niet het echte model.
// Vereist een rekendienst, een database en een webapp (poort 3000) gestart met
//   ANTHROPIC_BASE_URL=http://127.0.0.1:8790 ANTHROPIC_API_KEY=test
//   node e2e/assistent.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { startClaudeStub } from "./claude-stub.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();

const stub = await startClaudeStub(8790);
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: shots ? 2 : 1 });
const page = await context.newPage();
const shot = async (name) => shots && (await page.screenshot({ path: `${shots}/${name}.png` }));

// Zonder aanmelden geeft de assistent niets prijs.
const anonymous = await page.request.post(`${base}/api/assistent`, { data: { organizationId: "x", question: "x", history: [], school: {}, placements: null, pins: [] } });
assert.equal(anonymous.status(), 401);

await page.goto(`${base}/login?mode=registreren`);
await page.getByLabel("Naam").fill("Ria Roostermaker");
await page.getByLabel("E-mailadres").fill(`ria-ai-${stamp}@example.com`);
await page.getByLabel("Wachtwoord").fill("geheim-wachtwoord-1");
await page.getByRole("button", { name: "Account maken" }).click();
await page.waitForURL(/\/scholen$/);
await page.getByLabel("Naam van de school").fill("Middenschool De Vraagbaak");
await page.getByLabel(/Begin met de gegevens van de demoschool/).check();
await page.getByRole("button", { name: "School aanmaken" }).click();
await page.waitForURL(/\/scholen\/[^/]+$/);

// Lid zijn van een andere school volstaat niet.
const foreign = await page.request.post(`${base}/api/assistent`, { data: { organizationId: "bestaat-niet", question: "x", history: [], school: {}, placements: null, pins: [] } });
assert.equal(foreign.status(), 403);

await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText(/Beste rooster gevonden|Rooster gevonden/).waitFor({ timeout: 120_000 });

const panel = page.locator("[data-assistant]");
const ask = async (question) => {
  await panel.getByLabel("Je vraag aan de assistent").fill(question);
  await panel.getByRole("button", { name: "Versturen" }).click();
};
const answers = panel.locator("[data-answer]");

// Het paneel openen: voorbeeldvragen en de melding over Anthropic.
await page.getByRole("button", { name: "Vraag het de assistent" }).click();
await panel.getByText("Wie heeft de meeste springuren?").waitFor();
await panel.getByText(/De assistent is Claude van Anthropic/).waitFor();
await shot("assistent-leeg");

// Een vraag: de assistent bekijkt het rooster en antwoordt met wat er echt staat.
stub.script([{ tools: [{ name: "rooster_bekijken", input: { soort: "klas", naam: "1A" } }] }, { text: "@tool_results" }]);
await ask("Wanneer heeft 1A LO?");
await answers.nth(0).getByText(/Rooster van 1A/).waitFor();
assert.match(await answers.nth(0).innerText(), /LO \(Dhr\. Willems, Sporthal\)/);
assert.equal(await answers.nth(0).getAttribute("data-answer"), "ok");
const sent = stub.requests[0].body;
assert.equal(sent.model, "claude-opus-5-5");
assert.match(sent.messages.at(-1).content[0].text, /School: Middenschool De Vraagbaak\./);

// Een voorstel voor de gegevens: pas na Toepassen verandert er iets.
stub.script([
  { tools: [{ name: "wijziging_voorstellen", input: { soort: "leerkracht_niet_beschikbaar", uitleg: "Ze volgt op vrijdagnamiddag een opleiding.", leerkracht: "Peeters", dag: "vrijdag", lesuren: [5, 6, 7, 8] } }] },
  { text: "Ik heb een voorstel klaargezet. Als je het toepast, bewaar je de wijzigingen en klik je op Opnieuw berekenen." },
]);
await ask("Mevr. Peeters kan niet meer op vrijdagnamiddag");
const card = panel.locator("[data-proposal]").first();
await card.getByText("Mevr. Peeters is niet beschikbaar op vrijdag lesuur 5, 6, 7, 8.").waitFor();
assert.equal(await card.getAttribute("data-proposal"), "open");
assert.equal(await page.getByText("Je hebt wijzigingen die nog niet bewaard zijn.").count(), 0, "nog niets gewijzigd");
await shot("assistent-voorstel");
await card.getByRole("button", { name: "Toepassen" }).click();
assert.equal(await card.getAttribute("data-proposal"), "toegepast");
await card.getByText(/Wijzigingen bewaren en daarna op Opnieuw berekenen/).waitFor();
await page.getByText("Je hebt wijzigingen die nog niet bewaard zijn.").waitFor();
await page.getByRole("button", { name: "Wijzigingen bewaren" }).click();
await page.getByRole("button", { name: "Opnieuw berekenen" }).click();
await page.getByRole("button", { name: /Bezig met puzzelen/ }).waitFor();
await page.getByRole("button", { name: "Opnieuw berekenen" }).waitFor({ timeout: 40_000 });
await page.getByText(/Beste rooster gevonden|Rooster gevonden/).waitFor();
await page.getByRole("tab", { name: "Leerkrachten" }).click();
await page.getByRole("button", { name: /^Mevr\. Peeters/ }).click();
for (const period of [4, 5, 6, 7]) {
  assert.equal(await page.locator(`[data-slot="4-${period}"] [data-lesson]`).count(), 0, `Peeters is vrij op vrijdag lesuur ${period + 1}`);
}
await page.getByRole("tab", { name: "Klassen" }).click();

// Een voorstel voor het rooster: een les verplaatsen naar een plek die kan.
const where = (subject) =>
  page.locator("[role=gridcell]", { has: page.locator("[data-lesson]", { hasText: subject }) }).evaluateAll((cells) => cells.map((c) => c.dataset.slot));
const days = ["maandag", "dinsdag", "woensdag", "donderdag", "vrijdag"];
const [from] = await where("Muziek");
await page.locator("button[data-lesson]", { hasText: "Muziek" }).click();
await page.getByRole("button", { name: "Verplaatsen" }).click();
const to = await page.locator("[data-target=goed], [data-target=minder]").first().getAttribute("data-slot");
await page.getByRole("button", { name: "Annuleren" }).click();
await page.getByRole("button", { name: "Sluiten" }).first().click();
const [fromDay, fromPeriod] = from.split("-").map(Number);
const [toDay, toPeriod] = to.split("-").map(Number);
stub.script([
  { tools: [{ name: "vrije_plekken_zoeken", input: { vak: "Muziek", klas: "1A", van_dag: days[fromDay], van_lesuur: fromPeriod + 1 } }] },
  { tools: [{ name: "wijziging_voorstellen", input: { soort: "les_verplaatsen", uitleg: "Dit is de beste vrije plek.", vak: "Muziek", klas: "1A", dag: days[fromDay], lesuren: [fromPeriod + 1], naar_dag: days[toDay], naar_lesuur: toPeriod + 1 } }] },
  { text: "Ik stel voor om Muziek te verplaatsen. Het voorstel staat hieronder." },
]);
await ask("Kan Muziek van 1A op een ander moment?");
const move = panel.locator("[data-proposal]").nth(1);
await move.getByText(/^Muziek.* verplaatsen van /).waitFor();
assert.deepEqual(await where("Muziek"), [from], "nog niet verplaatst");
// De assistent kreeg het vorige voorstel en wat ermee gebeurd is mee als geschiedenis.
assert.match(JSON.stringify(stub.requests[0].body.messages), /Voorstel: Mevr\. Peeters is niet beschikbaar[^\]]*Stand: toegepast\./);
await move.getByRole("button", { name: "Toepassen" }).click();
await move.getByText(/^Verplaatst\./).waitFor();
assert.deepEqual(await where("Muziek"), [to]);
assert.equal(await page.locator("[data-lesson][data-pinned]", { hasText: "Muziek" }).count(), 1, "verplaatste les staat vast");
assert.equal(await page.locator("[data-conflicts]").count(), 0);
await shot("assistent-verplaatst");
await page.getByRole("button", { name: "Verplaatsing ongedaan maken" }).click();
assert.deepEqual(await where("Muziek"), [from]);

// Hetzelfde voorstel nog eens toepassen kan niet meer; een ander voorstel negeren laat alles zoals het is.
stub.script([
  { tools: [{ name: "wijziging_voorstellen", input: { soort: "klas_max_per_dag", uitleg: "Zo blijft de dag haalbaar.", klas: "2B", aantal: 6 } }] },
  { text: "Voorstel staat klaar." },
]);
await ask("Zet een maximum van 6 lesuren per dag voor 2B");
const ignore = panel.locator("[data-proposal]").nth(2);
await ignore.getByText("Klas 2B: maximaal 6 lesuren per dag.").waitFor();
await ignore.getByRole("button", { name: "Negeren" }).click();
assert.equal(await ignore.getAttribute("data-proposal"), "genegeerd");
assert.equal(await ignore.getByRole("button").count(), 0);
assert.equal(await page.getByText("Je hebt wijzigingen die nog niet bewaard zijn.").count(), 0);

// Een fout van de AI-dienst komt als gewone zin, en het gesprek gaat daarna gewoon verder.
stub.script([{ error: 401, type: "authentication_error" }]);
await ask("Wie heeft de meeste springuren?");
const failed = panel.locator("[data-answer=fout]");
await failed.getByText(/sleutel voor de AI-assistent klopt niet/).waitFor();
stub.script([{ tools: [{ name: "kwaliteit", input: {} }] }, { text: "Niemand heeft springuren." }]);
await ask("Wie heeft de meeste springuren?");
await panel.getByText("Niemand heeft springuren.").waitFor();
assert.doesNotMatch(JSON.stringify(stub.requests[0].body.messages), /sleutel voor de AI-assistent/, "een foutmelding hoort niet bij het gesprek");
await shot("assistent-gesprek");

// Vervangingen komen van de server (gepubliceerd rooster). Hier is er nog niets gepubliceerd.
stub.script([{ tools: [{ name: "vervangingen_bekijken", input: { datum: "morgen" } }] }, { text: "@tool_results" }]);
await ask("Wie is morgen afwezig?");
await panel.getByText("Er is nog geen gepubliceerd rooster, dus ook geen vervangingen.").waitFor();

// Sluiten en weer openen: het gesprek staat er nog. Het rooster blijft bruikbaar naast het paneel.
await panel.getByRole("button", { name: "Sluiten" }).click();
assert.equal(await panel.isVisible(), false);
await page.getByRole("button", { name: "Vraag het de assistent" }).click();
await panel.getByText("Niemand heeft springuren.").waitFor();

await browser.close();
await stub.close();
console.log("Alle controles geslaagd.");
