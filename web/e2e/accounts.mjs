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

// 2. Ria maakt een account en een school met demogegevens.
const ria = await signUp(owner);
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

await browser.close();
console.log("Alle controles geslaagd.");
