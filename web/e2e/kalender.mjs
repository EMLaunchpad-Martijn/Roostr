// End-to-end controle van de jaarkalender: de Vlaamse schoolvakanties, een examenrooster en een sportdag staan
// per maand en in de lijst, het aantal lesdagen klopt, de hele kalender gaat naar de eigen agenda,
// de sportdag schrapt de lessen van 1A bij Vervangingen en de begeleider is in één klik afwezig,
// en een leerkracht ziet wat haar aangaat en kan de rest verbergen.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/kalender.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { downloadWorkbook } from "./lib.mjs";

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
await ria.getByRole("button", { name: "Rooster maken" }).click();
await ria.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await ria.getByRole("button", { name: "Bewaren" }).click();
await ria.getByRole("button", { name: "Publiceren" }).click();
await ria.getByText("Gepubliceerd", { exact: true }).waitFor();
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

// De tweede dinsdag van maart: een sportdag voor 1A, begeleid door Mevr. Peeters.
const march = new Date(Date.UTC(year + 1, 2, 1));
while (march.getUTCDay() !== 2) march.setUTCDate(march.getUTCDate() + 1);
march.setUTCDate(march.getUTCDate() + 7);
const sportDay = march.toISOString().slice(0, 10);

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
// Een activiteit toevoegen: meteen bewaard en in de kalender.
await ria.getByLabel("Naam van de activiteit").fill("Sportdag");
await ria.getByLabel("Datum van de activiteit").fill(sportDay);
await ria.locator("[data-activities]").getByLabel("1A", { exact: true }).check();
await ria.locator("[data-activities] summary").click();
await ria.getByLabel("Mevr. Peeters begeleidt").check();
await ria.getByRole("button", { name: "Activiteit toevoegen" }).click();
await ria.getByText("Sportdag staat in de kalender.").waitFor();
await ria.locator(`[data-day="${sportDay}"][data-kinds~="activiteit"]`).waitFor();
await agenda.locator("[data-agenda-kind='activiteit']", { hasText: "Sportdag" }).waitFor();
assert.match(await agenda.locator("[data-agenda-kind='activiteit']").innerText(), /1A gaat mee; begeleiding: Mevr\. Peeters/);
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
assert.ok(ics.includes(`DTSTART;VALUE=DATE:${sportDay.replaceAll("-", "")}`) && ics.includes("SUMMARY:Sportdag"), "de sportdag als hele dag");

// Bij Vervangingen: de sportdag staat bovenaan, de lessen van 1A vallen weg, Mevr. Peeters in één klik afwezig.
await ria.goto(`${schoolUrl}/vervangingen?datum=${sportDay}`);
const banner = ria.locator("[data-day-activities]");
await banner.getByText("Sportdag").waitFor();
await banner.getByRole("button", { name: "Mevr. Peeters afwezig melden" }).click();
await ria.locator('[data-absent="Mevr. Peeters"]').waitFor();
assert.equal(await ria.getByLabel(/^Opmerking bij de afwezigheid van Mevr\. Peeters/).inputValue(), "Begeleidt Sportdag");
assert.equal(await banner.getByRole("button").count(), 0, "geen knop meer");
const affectedNow = await ria.locator("[data-affected]").evaluateAll((rows) => rows.map((r) => r.getAttribute("data-affected")));
assert.ok(affectedNow.every((a) => !/ 1A$/.test(a) && !a.includes(" 1A,")), `geen lessen van 1A: ${affectedNow.join(" | ")}`);
await ria.getByRole("button", { name: "Vervangingen bewaren" }).click();
await ria.getByText("De vervangingen zijn bewaard.").waitFor();
// Het scherm in de leraarskamer toont de sportdag bovenaan die dag.
await ria.locator("[data-screen-link]").getByText("Scherm in de leraarskamer").click();
await ria.getByRole("button", { name: "Link maken" }).click();
await ria.getByRole("status").getByText("De link is klaar.").waitFor();
const screen = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
await screen.goto(`${await ria.getByLabel("Link voor het scherm").inputValue()}?datum=${sportDay}`);
const screenDay = screen.locator(`[data-screen-day="${sportDay}"]`);
assert.equal(
  (await screenDay.locator("[data-screen-activities]").innerText()).trim(),
  "Sportdag, hele dag: 1A gaat mee, begeleiding door Mevr. Peeters",
);
await screenDay.locator("[data-screen-absent]").getByText("Afwezig: Mevr. Peeters").waitFor();
assert.ok(!(await screen.locator("[data-screen]").innerText()).includes("Begeleidt Sportdag"), "geen opmerkingen op het scherm");
await shot(screen, "kalender-scherm");
// Zonder internet blijft het scherm staan, met een melding dat het niet meer bijgewerkt wordt.
const wall = await screen.context().newPage();
await wall.clock.install();
await wall.goto(screen.url());
await wall.locator("[data-screen]").waitFor();
await wall.context().setOffline(true);
await wall.clock.runFor(4 * 60_000);
const stale = wall.locator("[data-screen-stale]");
await stale.waitFor();
assert.match(await stale.innerText(), /^Niet bijgewerkt sinds \d\d:\d\d\. Er is geen internetverbinding\./);
assert.equal(await wall.locator("[data-screen-activities]").count() > 0, true, "wat er stond, blijft staan");
await shot(wall, "kalender-scherm-offline");
await wall.context().setOffline(false);
await wall.clock.runFor(70_000);
await stale.waitFor({ state: "detached", timeout: 20_000 });
await screen.context().close();
await ria.goto(`${schoolUrl}/kalender`);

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
const mine = await kp.locator("[data-kinds~='examen'][data-mine]").count();
const all = await kp.locator("[data-kinds~='examen']").count();
assert.ok(mine >= 1 && mine <= all, `${mine} van ${all} examendagen voor Mevr. Peeters`);
assert.match(await kp.locator("[data-kinds~='examen'][data-mine]").first().getAttribute("aria-label"), /jouw examen /);
assert.match(await kp.locator(`[data-day="${sportDay}"]`).getAttribute("aria-label"), /Sportdag: 1A gaat mee; jij begeleidt/);
await kp.getByLabel("Alleen wat mij aangaat").check();
assert.equal(await kp.locator("[data-kinds~='examen']").count(), mine);
assert.equal(await kp.locator(`[data-day="${christmasDay}"]`).getAttribute("data-free"), "heel", "vakanties blijven staan");
await shot(kp, "kalender-2-leerkracht");
// Mijn dag op de sportdag: bovenaan de sportdag die ze begeleidt.
await kp.goto(`${schoolUrl}/mijn-dag?datum=${sportDay}`);
const activity = kp.locator('[data-entry="activiteit"]');
await activity.getByText("Sportdag").waitFor();
assert.match(await activity.innerText(), /Je begeleidt 1A\./);

// 7. Lessen tellen (via de jaarkalender): standaard de eigen lessen tot het einde van het schooljaar, met snelle keuzes.
await kp.getByRole("link", { name: "Jaarkalender", exact: true }).click();
await kp.waitForURL(/\/kalender$/);
await kp.getByRole("link", { name: "Lessen tellen", exact: true }).click();
await kp.waitForURL(/\/lessen$/);
await kp.getByLabel("Voor wie").and(kp.locator("select")).waitFor();
assert.match(await kp.getByLabel("Voor wie").locator("option:checked").innerText(), /Mevr\. Peeters \(ik\)/);
const myRows = kp.locator("[data-count-row]");
assert.ok((await myRows.count()) >= 1, "Mevr. Peeters heeft lesopdrachten");
// Tot de examens: minder lessen dan tot het einde van het schooljaar.
const totals = async () => (await myRows.evaluateAll((rows) => rows.map((r) => Number(r.getAttribute("data-total"))))).reduce((a, b) => a + b, 0);
await kp.getByLabel("Van", { exact: true }).fill(`${year}-09-01`);
await kp.getByRole("button", { name: "Tellen" }).click();
await kp.waitForURL(/van=/);
const wholeYear = await totals();
await kp.getByRole("link", { name: "Tot de examens" }).click();
await kp.waitForURL(new RegExp(`tot=${year + 1}-06-1[0-3]`));
const untilExams = await totals();
assert.ok(untilExams > 0 && untilExams < wholeYear, `tot de examens ${untilExams}, heel het jaar ${wholeYear}`);
await shot(kp, "kalender-3-lessen");
const sheet = await downloadWorkbook(kp, kp.getByRole("button", { name: "Naar Excel" }));
assert.match(sheet.name, /^sint-jozefscollege-lessen-mevr-peeters\.xlsx$/);
assert.ok(sheet.text.includes("Vak en klas") && sheet.text.includes("Totaal"), sheet.text.slice(0, 300));
// Op de sportdag heeft 1A geen enkele les, 1B wel.
const sportCount = async (klas) => {
  await kp.goto(`${schoolUrl}/lessen?${new URLSearchParams({ voor: `k:${klas}`, van: sportDay, tot: sportDay })}`);
  await kp.locator("[data-school-days='1']").waitFor();
  return totals();
};
const classIds = await kp.getByLabel("Voor wie").locator("optgroup[label='Klassen'] option").evaluateAll((o) => Object.fromEntries(o.map((x) => [x.textContent, x.value.slice(2)])));
assert.equal(await sportCount(classIds["1A"]), 0, "1A is op sportdag");
assert.ok((await sportCount(classIds["1B"])) > 0, "1B heeft gewoon les");

await browser.close();
console.log(`Jaarkalender ${year}-${year + 1}: ${schoolDays} lesdagen, ${all} examendagen, ${mine} voor Mevr. Peeters; ${untilExams} van haar ${wholeYear} lessen voor de examens.`);
console.log("Alle controles geslaagd.");
