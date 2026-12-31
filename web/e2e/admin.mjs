// Het admin center van heel Roostr: alleen voor de adressen in ROOSTR_ADMIN_EMAILS (run-all zet admin-e2e@example.com).
// Voor iedereen anders, ook zonder aanmelden, bestaat /admin niet. Er staan alleen tellingen op, geen inhoud.
// Vereist een rekendienst, een database en een webapp (poort 3000) gestart met ROOSTR_ADMIN_EMAILS=admin-e2e@example.com
//   node e2e/admin.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const notFoundText = "Deze pagina is niet gevonden";

const browser = await chromium.launch();
const newContext = () => browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: shots ? 2 : 1 });

// Zonder aanmelden: niet gevonden (geen doorverwijzing naar de aanmeldpagina, die zou verraden dat er iets is).
const anon = await (await newContext()).newPage();
const anonResponse = await anon.goto(`${base}/admin`);
await anon.getByText(notFoundText).waitFor();
assert.ok(!anon.url().includes("/login"), "geen doorverwijzing naar aanmelden");
assert.ok(anonResponse);

// Een gewoon account met een school: ook niet gevonden, en geen link op Mijn scholen.
const ria = await (await newContext()).newPage();
await ria.goto(`${base}/login?mode=registreren`);
await ria.getByLabel("Naam").fill("Ria Roostermaker");
await ria.getByLabel("E-mailadres").fill(`ria-admin-${stamp}@example.com`);
await ria.getByLabel("Wachtwoord").fill("geheim-wachtwoord-1");
await ria.getByRole("button", { name: "Account maken" }).click();
await ria.waitForURL(/\/scholen$/);
const schoolName = `Admintest ${stamp}`;
await ria.getByLabel("Naam van de school").fill(schoolName);
await ria.getByLabel(/Begin met de gegevens van de demoschool/).check();
await ria.getByRole("button", { name: "School aanmaken" }).click();
await ria.waitForURL(/\/scholen\/[^/]+$/);
await ria.goto(`${base}/scholen`);
assert.equal(await ria.getByRole("link", { name: /admin center/ }).count(), 0);
await ria.goto(`${base}/admin`);
await ria.getByText(notFoundText).waitFor();

// De eigenaar van Roostr: het account bestaat misschien al van een vorige keer.
const ownerContext = await newContext();
const owner = await ownerContext.newPage();
const credentials = { email: "admin-e2e@example.com", password: "geheim-wachtwoord-admin", name: "Eigenaar Roostr" };
const headers = { origin: base };
const signUp = await owner.request.post(`${base}/api/auth/sign-up/email`, { data: credentials, headers });
if (!signUp.ok()) {
  const signIn = await owner.request.post(`${base}/api/auth/sign-in/email`, { data: credentials, headers });
  assert.ok(signIn.ok(), `aanmelden als eigenaar: ${signIn.status()}`);
}
await owner.goto(`${base}/scholen`);
await owner.getByRole("link", { name: "Naar het admin center van Roostr" }).click();
await owner.waitForURL(/\/admin$/);
const center = owner.locator("[data-admin-center]");
await center.getByRole("heading", { name: "Admin center", level: 1 }).waitFor();

// De cijfers: minstens de accounts en de school van daarnet.
const figure = async (key) => Number(await center.locator(`[data-figure=${key}] dd`).first().textContent());
assert.ok((await figure("accounts")) >= 2, "accounts");
assert.ok((await figure("scholen")) >= 1, "scholen");
assert.ok((await figure("actief")) >= 2, "Ria en de eigenaar waren net actief");

// De school van Ria staat in de lijst, met haar account en de aantallen uit de demoschool.
const row = center.locator(`[data-school-row="${schoolName}"]`);
await row.waitFor();
const cells = await row.locator("td").allTextContents();
assert.equal(cells[0], "1", "één account");
assert.ok(Number(cells[2]) > 0, "klassen");
assert.ok(Number(cells[3]) > 0, "leerkrachten");
assert.match(cells[4], /geen rooster/);
assert.equal(cells[5], "vandaag");
await center.getByText(`ria-admin-${stamp}@example.com`).waitFor();

// Grafieken met een tabel als alternatief, en de systeemstatus.
await center.getByText("Nieuwe accounts per week").waitFor();
await center.locator("summary", { hasText: "Als tabel" }).first().click();
await center.locator("[data-status=Database][data-ok=ja]").waitFor();
await center.locator("[data-status=Rekendienst][data-ok=ja]").waitFor();

// Geen inhoud van de school: geen vakken of lokalen uit de demoschool. (Namen van leerkrachten kunnen ook namen van
// accounts zijn, zoals Tom Peeters in een andere test; die staan terecht bij de nieuwste accounts.)
const text = await center.innerText();
assert.doesNotMatch(text, /Wiskunde|Nederlands|Aardrijkskunde|Godsdienst/);
assert.doesNotMatch((await row.innerText()) ?? "", /Peeters|Janssens/, "geen leerkrachten bij de school");
if (shots) await owner.screenshot({ path: `${shots}/admin-center.png`, fullPage: true });

await browser.close();
console.log("admin: alles in orde");
