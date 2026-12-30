// End-to-end controle van accounts, scholen, rollen en roosterversies.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/accounts.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

// require vindt ook een globaal geïnstalleerde Playwright (NODE_PATH).
const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const owner = { name: "Ria Roostermaker", email: `ria-${stamp}@example.com`, password: "geheim-wachtwoord-1" };
const teacher = { name: "Tom Leerkracht", email: `tom-${stamp}@example.com`, password: "geheim-wachtwoord-2" };
const outsider = { name: "Bo Buitenstaander", email: `bo-${stamp}@example.com`, password: "geheim-wachtwoord-3" };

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

// 1. Zonder account kom je op de aanmeldpagina.
{
  const page = await browser.newPage();
  await page.goto(`${base}/scholen`);
  await page.waitForURL(/\/login\?next=/);
  await shot(page, "1-login");
  await page.close();
}

// 2. Ria maakt een account en een school met demogegevens. Een nieuw account krijgt eerst een rondleiding, die de
// rest van de pagina niet blokkeert.
const ria = await signUp(owner);
const tour = ria.locator('[data-tutorial="nieuw"]');
await tour.getByRole("heading", { name: "Welkom bij Roostr" }).waitFor();
await tour.getByText("Rondleiding, stap 1 van 6").waitFor();
await tour.getByRole("button", { name: "Volgende uitleg" }).click();
await tour.getByRole("heading", { name: "Je school aanmaken" }).waitFor();
// De focus gaat mee naar de nieuwe stap (na het tekenen van die stap).
await ria.waitForFunction(() => document.activeElement?.id === "rondleiding-title");
await shot(ria, "1b-rondleiding");
await tour.getByRole("button", { name: "Vorige uitleg" }).click();
await tour.getByRole("heading", { name: "Welkom bij Roostr" }).waitFor();
await ria.getByLabel("Naam van de school").fill("Sint-Jozefscollege");
await ria.getByLabel(/Begin met de gegevens van de demoschool/).check();
await ria.getByRole("button", { name: "School aanmaken" }).click();
await ria.waitForURL(/\/scholen\/[^/]+$/);
const schoolUrl = ria.url();
const schoolId = schoolUrl.split("/").pop();

// 3. Rooster maken, bewaren en publiceren.
await ria.getByRole("button", { name: "Rooster maken" }).click();
await ria.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await ria.getByPlaceholder("Versie 1").fill("Voorstel 1");
await ria.getByRole("button", { name: "Bewaren" }).click();
await ria.getByRole("button", { name: "Publiceren" }).click();
await ria.getByText("Gepubliceerd", { exact: true }).waitFor();
await shot(ria, "2-school");

// Een tweede versie blijft concept.
await ria.getByRole("button", { name: "Opnieuw berekenen" }).click();
await ria.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await ria.getByRole("button", { name: "Bewaren" }).click();
await ria.getByRole("button", { name: /^Versie 2/ }).waitFor();

// Een les met de hand verplaatsen en het resultaat vergelijken met de bewaarde versie.
await ria.locator("button[data-lesson]", { hasText: "Muziek" }).click();
await ria.getByRole("button", { name: "Verplaatsen" }).click();
await ria.locator("[data-target=goed], [data-target=minder]").first().click();
await ria.getByText("Dit rooster is nog niet bewaard").waitFor();
await ria.getByLabel("Vergelijk dit rooster met").selectOption({ label: "Versie 2" });
assert.match(await ria.locator("[data-verdict]").innerText(), /\d+ lesu(ur staat|ren staan) op een ander moment/);
assert.ok((await ria.locator("[data-changes] tbody tr").count()) >= 1, "de verplaatste les staat in de vergelijking");
await shot(ria, "2b-vergelijken");
await ria.getByRole("dialog").getByRole("button", { name: "Sluiten" }).click();

// Het rooster van 1A naar de agenda.
const calendar = ria.waitForEvent("download");
await ria.getByRole("button", { name: "Naar agenda" }).click();
const ics = await calendar;
assert.equal(ics.suggestedFilename(), "rooster-1a.ics");
const icsText = await readFile(await ics.path(), "utf8");
assert.ok(icsText.startsWith("BEGIN:VCALENDAR") && icsText.includes("RRULE:FREQ=WEEKLY"));

// 4. Ria nodigt Tom uit als leerkracht.
await ria.goto(`${schoolUrl}/team`);
await ria.getByLabel("E-mailadres").fill(teacher.email);
await ria.getByRole("button", { name: "Uitnodiging maken" }).click();
const link = await ria.locator("code").first().innerText();
assert.match(link, /\/uitnodiging\//);
await shot(ria, "3-team");

// 5. Een buitenstaander ziet de school niet en kan de uitnodiging niet gebruiken.
const bo = await signUp(outsider);
const res = await bo.goto(schoolUrl);
await bo.getByText(/404|niet gevonden|not be found/i).first().waitFor();
assert.ok(res);
await bo.goto(link);
await bo.getByText("Deze uitnodiging werkt niet").waitFor();
const solveAsOutsider = await bo.request.get(`${base}/scholen/${schoolId}/team`);
assert.ok(!(await solveAsOutsider.text()).includes(owner.email), "teamlijst lekt naar niet-leden");

// 6. Tom aanvaardt en ziet alleen het gepubliceerde rooster, zonder knoppen om te wijzigen.
const tom = await signUp(teacher, new URL(link).pathname);
await tom.getByRole("button", { name: "Uitnodiging aanvaarden" }).click();
await tom.waitForURL(/\/scholen\/[^/]+$/);
await tom.getByRole("button", { name: /^Voorstel 1/ }).waitFor();
assert.equal(await tom.getByRole("button", { name: /^Versie 2/ }).count(), 0, "leerkracht ziet een concept");
assert.equal(await tom.getByRole("button", { name: /berekenen|Rooster maken/ }).count(), 0);
assert.equal(await tom.getByRole("button", { name: "Publiceren" }).count(), 0);
assert.ok((await tom.locator("[data-lesson]").count()) > 10, "rooster is zichtbaar");
assert.equal(await tom.locator("button[data-lesson]").count(), 0, "leerkracht kan lessen vastzetten");
await shot(tom, "4-leerkracht");
// Tom kwam via een uitnodiging binnen: hij krijgt de rondleiding voor collega's, en slaat ze over.
const tomTour = tom.locator('[data-tutorial="collega"]');
await tomTour.getByRole("heading", { name: "Welkom bij Roostr" }).waitFor();
await tomTour.getByRole("button", { name: "Volgende uitleg" }).click();
await tomTour.getByRole("heading", { name: "Je eigen dag en week" }).waitFor();
await tomTour.getByRole("button", { name: "Rondleiding overslaan" }).click();
await tomTour.waitFor({ state: "detached" });
await tom.waitForLoadState("networkidle");
await tom.reload();
await tom.getByRole("button", { name: /^Voorstel 1/ }).waitFor();
assert.equal(await tom.locator("[data-tutorial]").count(), 0, "overgeslagen rondleiding komt niet terug");
await tom.goto(`${schoolUrl}/team`);
assert.equal(await tom.getByRole("button", { name: "Uitnodiging maken" }).count(), 0);

// 7. Ria maakt Tom roostermaker; daarna mag hij wel berekenen.
await ria.reload();
await ria.getByLabel(`Rol van ${teacher.name}`).selectOption("roostermaker");
await ria.getByLabel(`Rol van ${teacher.name}`).and(ria.locator(":not([disabled])")).waitFor();
await tom.goto(schoolUrl);
await tom.getByRole("button", { name: "Opnieuw berekenen" }).waitFor();
await tom.getByRole("button", { name: /^Versie 2/ }).waitFor();


// 8. Een roostermaker kan zichzelf geen beheerder maken, ook niet rechtstreeks via de API.
const members = await (await tom.request.get(`${base}/api/auth/organization/list-members?organizationId=${schoolId}`)).json();
const tomMember = members.members.find((m) => m.user.email === teacher.email);
const promote = await tom.request.post(`${base}/api/auth/organization/update-member-role`, {
  data: { memberId: tomMember.id, role: "beheerder", organizationId: schoolId },
  headers: { origin: base },
});
assert.ok(promote.status() >= 400, `roostermaker kon zichzelf beheerder maken (${promote.status()})`);
const remove = await tom.request.post(`${base}/api/auth/organization/remove-member`, {
  data: { memberIdOrEmail: owner.email, organizationId: schoolId },
  headers: { origin: base },
});
assert.ok(remove.status() >= 400, `roostermaker kon de beheerder verwijderen (${remove.status()})`);

// 9. Bo (geen lid) kan niets lezen via de API.
const leak = await bo.request.get(`${base}/api/auth/organization/list-members?organizationId=${schoolId}`);
assert.ok(leak.status() >= 400, `niet-lid kon de ledenlijst lezen (${leak.status()})`);

// 10. Ria rondt de rondleiding af bij Mijn scholen (nu als roostermaker van haar school) en doet ze daarna opnieuw via
// de hulp.
await ria.goto(`${base}/scholen`);
const riaTour = ria.locator('[data-tutorial="roostermaker"]');
await riaTour.getByText("Rondleiding, stap 1 van 5").waitFor();
for (let i = 0; i < 4; i++) await riaTour.getByRole("button", { name: "Volgende uitleg" }).click();
await riaTour.getByRole("heading", { name: "Hulp als je ze nodig hebt" }).waitFor();
assert.equal(await riaTour.getByRole("button", { name: "Volgende uitleg" }).count(), 0);
await riaTour.getByRole("button", { name: "Rondleiding afronden" }).click();
await riaTour.waitFor({ state: "detached" });
await ria.waitForLoadState("networkidle");
await ria.reload();
await ria.getByRole("heading", { name: "Mijn scholen" }).waitFor();
assert.equal(await ria.locator("[data-tutorial]").count(), 0, "afgeronde rondleiding komt niet terug");
await ria.goto(`${base}/hulp`);
await ria.getByRole("link", { name: "De rondleiding nog eens doen" }).click();
await ria.locator('[data-tutorial="roostermaker"]').getByRole("heading", { name: "Welkom bij Roostr" }).waitFor();

await browser.close();
console.log("Alle controles geslaagd.");
