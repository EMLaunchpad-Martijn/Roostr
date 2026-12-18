// End-to-end controle van de jaarkalender: de Vlaamse schoolvakanties en een examenrooster staan
// per maand en in de lijst, het aantal lesdagen klopt, de hele kalender gaat naar de eigen agenda,
// en een leerkracht ziet wat haar aangaat en kan de rest verbergen.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/kalender.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const today = new Date();
const year = today.getMonth() >= 7 ? today.getFullYear() : today.getFullYear() - 1;
const owner = { name: "Ria Roostermaker", email: `ria-kal-${stamp}@example.com`, password: "geheim-wachtwoord-1" };
const katrien = { name: "Katrien Peeters", email: `katrien-kal-${stamp}@example.com`, password: "geheim-wachtwoord-2" };

const browser = await chromium.launch();
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });

async function signUp(person, next = "/scholen") {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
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

// 1. Een school met de demogegevens en de Vlaamse schoolvakanties van dit schooljaar.
const ria = await signUp(owner);
await ria.getByLabel("Naam van de school").fill("Sint-Jozefscollege");
await ria.getByLabel(/Begin met de gegevens van de demoschool/).check();
await ria.getByRole("button", { name: "School aanmaken" }).click();
await ria.waitForURL(/\/scholen\/[^/]+$/);
const schoolUrl = ria.url();
await ria.getByRole("button", { name: "Gegevens", exact: true }).click();
await ria.getByRole("button", { name: "Dagindeling" }).click();
await ria.locator("[data-holidays]").getByRole("button", { name: `Schoolvakanties ${year}-${year + 1} invullen` }).click();
await ria.getByRole("button", { name: "Wijzigingen bewaren" }).click();
await ria.getByRole("button", { name: /^(Wijzigingen bewaren|Bezig…)$/ }).waitFor({ state: "detached" });

// 2. Een examenrooster in juni: vijf voormiddagen.
await ria.goto(`${schoolUrl}/examens`);
await ria.getByLabel("Eerste examendag").fill(`${year + 1}-06-14`);
await ria.getByLabel("Laatste examendag").fill(`${year + 1}-06-18`);
await ria.getByRole("button", { name: "Momenten maken" }).click();
await ria.getByLabel("Minimum lesuren voor een examen").selectOption("3");
await ria.getByRole("button", { name: "Examens uit de lessentabel" }).click();
await ria.getByRole("button", { name: "Examens verdelen" }).click();
await ria.getByRole("button", { name: "Examenrooster bewaren" }).click();
await ria.getByText("Het examenrooster is bewaard.").waitFor();

// 3. De jaarkalender: tien maanden, vakanties gearceerd, examendagen gemarkeerd.
await ria.getByRole("link", { name: "Jaarkalender", exact: true }).click();
await ria.waitForURL(/\/kalender$/);
await ria.getByRole("heading", { name: `Jaarkalender ${year}-${year + 1}`, level: 1 }).waitFor();
assert.equal(await ria.locator("section[aria-label]").filter({ has: ria.locator("table") }).count(), 10);
const christmasDay = `${year}-12-22`;
assert.equal(await ria.locator(`[data-day="${christmasDay}"]`).getAttribute("data-free"), "heel");
assert.equal(await ria.locator(`[data-day="${year}-11-11"]`).getAttribute("data-free"), "heel", "Wapenstilstand");
const examDays = await ria.locator("[data-kinds~='examen']").count();
assert.ok(examDays >= 1 && examDays <= 5, `${examDays} examendagen`);
assert.equal(await ria.locator(`[data-day="${year + 1}-06-14"]`).getAttribute("data-kinds"), "examen");
// Lesdagen: tussen 170 en 190 voor een Vlaams schooljaar met vijf lesdagen per week.
const schoolDays = Number(await ria.locator("[data-school-days]").getAttribute("data-school-days"));
assert.ok(schoolDays > 170 && schoolDays < 190, `${schoolDays} lesdagen`);
// De lijst: de vakanties als periodes, de examens als één blok.
const agenda = ria.locator("[data-year-agenda]");
await agenda.locator("tr", { hasText: "Kerstvakantie" }).waitFor();
assert.equal(await agenda.locator("[data-agenda-kind='examen']").count(), 1);
assert.match(await agenda.locator("[data-agenda-kind='examen']").innerText(), /\d examendag/);
// Geen "Alleen wat mij aangaat" voor wie niet als leerkracht gekoppeld is.
assert.equal(await ria.getByLabel("Alleen wat mij aangaat").count(), 0);
await shot(ria, "kalender-1-jaar");

// 4. Naar de eigen agenda: de kerstvakantie als één afspraak van hele dagen.
const download = ria.waitForEvent("download");
await ria.getByRole("button", { name: "Zet in je agenda" }).click();
const file = await download;
assert.equal(file.suggestedFilename(), `sint-jozefscollege-jaarkalender-${year}-${year + 1}.ics`);
const ics = await readFile(await file.path(), "utf8");
assert.ok(ics.includes(`DTSTART;VALUE=DATE:${year}1221`) && (ics.match(/SUMMARY:Kerstvakantie/g) ?? []).length === 1, ics.slice(0, 600));
assert.ok(ics.includes("SUMMARY:Examens"), "examens in de agenda");

// 5. Het volgende schooljaar is nog leeg.
await ria.getByRole("link", { name: "Volgend schooljaar" }).click();
await ria.getByRole("heading", { name: `Jaarkalender ${year + 1}-${year + 2}`, level: 1 }).waitFor();
await ria.getByText("Er staat nog niets in dit schooljaar.").waitFor();
await ria.getByRole("link", { name: "Dit schooljaar" }).click();
await ria.getByRole("heading", { name: `Jaarkalender ${year}-${year + 1}`, level: 1 }).waitFor();

// 6. Katrien (Mevr. Peeters) ziet haar examendagen met een rand en kan de rest verbergen.
await ria.goto(`${schoolUrl}/team`);
await ria.getByLabel("E-mailadres").fill(katrien.email);
await ria.getByRole("button", { name: "Uitnodiging maken" }).click();
const invite = await ria.locator("li, tr", { hasText: katrien.email }).last().locator("code").innerText();
const kp = await signUp(katrien, new URL(invite).pathname);
await kp.getByRole("button", { name: "Uitnodiging aanvaarden" }).click();
await kp.waitForURL(/\/scholen\/[^/]+$/);
await kp.goto(`${schoolUrl}/kalender`);
await kp.getByRole("heading", { name: `Jaarkalender ${year}-${year + 1}`, level: 1 }).waitFor();
const mine = await kp.locator("[data-day][data-mine]").count();
const all = await kp.locator("[data-kinds~='examen']").count();
assert.ok(mine >= 1 && mine <= all, `${mine} van ${all} examendagen voor Mevr. Peeters`);
assert.match(await kp.locator("[data-day][data-mine]").first().getAttribute("aria-label"), /jouw examen /);
await kp.getByLabel("Alleen wat mij aangaat").check();
assert.equal(await kp.locator("[data-kinds~='examen']").count(), mine);
assert.equal(await kp.locator(`[data-day="${christmasDay}"]`).getAttribute("data-free"), "heel", "vakanties blijven staan");
await shot(kp, "kalender-2-leerkracht");

await browser.close();
console.log(`Jaarkalender ${year}-${year + 1}: ${schoolDays} lesdagen, ${all} examendagen, ${mine} voor Mevr. Peeters.`);
console.log("Alle controles geslaagd.");
