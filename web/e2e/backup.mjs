// End-to-end controle van de back-up: een beheerder downloadt alles van een school in één bestand en zet
// het terug als een nieuwe school, met het rooster en het team. Een leerkracht kan geen back-up downloaden,
// en een bestand dat geen back-up is, verandert niets.
// Vereist een draaiende webapp met ROOSTR_BACKUP_REMINDER_DAYS (zoals run-all die start), rekendienst en database.
//   node e2e/backup.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const owner = { name: "Ria Roostermaker", email: `ria-bu-${stamp}@example.com`, password: "geheim-wachtwoord-1" };
const tom = { name: "Tom Peeters", email: `tom-bu-${stamp}@example.com`, password: "geheim-wachtwoord-2" };
const absent = `nog-geen-account-${stamp}@example.com`;

const browser = await chromium.launch();
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });

async function signUp(person, next = "/scholen") {
  const context = await browser.newContext({ viewport: { width: 1280, height: 1000 }, acceptDownloads: true });
  const page = await context.newPage();
  await page.goto(`${base}/login?mode=registreren&next=${encodeURIComponent(next)}`);
  await page.getByLabel("Naam").fill(person.name);
  await page.getByLabel("E-mailadres").fill(person.email);
  await page.getByLabel("Wachtwoord").fill(person.password);
  await page.getByRole("button", { name: "Account maken" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}

// 1. Een school met de demogegevens, een gepubliceerd rooster, een collega en een openstaande uitnodiging.
const ria = await signUp(owner);
await ria.getByLabel("Naam van de school").fill("Sint-Jozefscollege");
await ria.getByLabel(/Begin met de gegevens van de demoschool/).check();
await ria.getByRole("button", { name: "School aanmaken" }).click();
await ria.waitForURL(/\/scholen\/[^/]+$/);
const schoolUrl = ria.url();
const schoolId = new URL(schoolUrl).pathname.split("/").pop();
await ria.getByRole("button", { name: "Rooster maken" }).click();
await ria.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await ria.getByRole("button", { name: "Bewaren" }).click();
await ria.getByRole("button", { name: "Publiceren" }).click();
await ria.getByText("Gepubliceerd", { exact: true }).waitFor();
// Op deze server (zoals de gratis) staat een herinnering voor de beheerder, want er is nog geen back-up.
const reminder = ria.locator("[data-backup-reminder]");
assert.match(await reminder.innerText(), /Nog geen back-up gedownload\./);

await ria.goto(`${schoolUrl}/team`);
await ria.getByLabel("E-mailadres").fill(tom.email);
await ria.getByRole("button", { name: "Uitnodiging maken" }).click();
const invite = await ria.locator("li, tr", { hasText: tom.email }).last().locator("code").innerText();
const tp = await signUp(tom, new URL(invite).pathname);
await tp.getByRole("button", { name: "Uitnodiging aanvaarden" }).click();
await tp.waitForURL(/\/scholen\/[^/]+$/);
await ria.reload();
await ria.getByLabel("E-mailadres").fill(absent);
await ria.getByRole("button", { name: "Uitnodiging maken" }).click();
await ria.locator("li, tr", { hasText: absent }).first().waitFor();

// 2. Een leerkracht ziet geen back-up en kan ze ook niet rechtstreeks downloaden.
const refused = await tp.request.get(`${base}/api/back-up?school=${schoolId}`);
assert.equal(refused.status(), 403);
await tp.goto(schoolUrl);
await tp.getByText("Gepubliceerd", { exact: true }).first().waitFor();
assert.equal(await tp.locator("[data-backup-reminder]").count(), 0, "geen herinnering voor een leerkracht");
await tp.goto(`${schoolUrl}/team`);
await tp.getByRole("heading", { name: "Team" }).first().waitFor();
assert.equal(await tp.locator("[data-backup]").count(), 0);

// 3. De beheerder downloadt de back-up: alles van de school, met het team (wie lid is, niet wie nog uitgenodigd is).
await ria.reload();
await ria.locator("[data-backup]").waitFor();
const [download] = await Promise.all([ria.waitForEvent("download"), ria.getByRole("link", { name: "Back-up downloaden" }).click()]);
assert.match(download.suggestedFilename(), /^roostr-back-up-sint-jozefscollege-\d{4}-\d{2}-\d{2}\.json$/);
const file = path.join(tmpdir(), `roostr-back-up-${stamp}.json`);
await download.saveAs(file);
const backup = JSON.parse(await readFile(file, "utf8"));
assert.equal(backup.format, "roostr-back-up");
assert.equal(backup.school.name, "Sint-Jozefscollege");
assert.equal(backup.schedules.length, 1);
assert.equal(backup.schedules[0].status, "gepubliceerd");
assert.ok(backup.schedules[0].placements.length > 50, "het rooster zit erin");
assert.deepEqual(backup.members.map((m) => m.role).sort(), ["beheerder", "leerkracht"]);
assert.ok(backup.data.data.classes.length >= 4);
assert.ok(!JSON.stringify(backup).includes("password"), "geen wachtwoorden");
// Bij Team staat nu wanneer, en op het rooster is de herinnering weg.
await ria.reload();
assert.match(await ria.locator("[data-backup-last]").innerText(), /^Laatste back-up: vandaag om \d{2}\.\d{2}\.$/);
await ria.goto(schoolUrl);
await ria.getByText("Gepubliceerd", { exact: true }).waitFor();
assert.equal(await ria.locator("[data-backup-reminder]").count(), 0);
await ria.goto(`${schoolUrl}/team`);
await shot(ria, "backup-1-team");

// 4. Een bestand dat geen back-up is: een duidelijke melding, er komt geen school bij.
await ria.goto(`${base}/scholen`);
const before = await ria.locator("main ul li").count();
await ria.getByText("Een school terugzetten uit een back-up").click();
const wrong = path.join(tmpdir(), `geen-back-up-${stamp}.json`);
await writeFile(wrong, JSON.stringify({ hallo: "wereld" }));
await ria.getByLabel("Back-up").setInputFiles(wrong);
await ria.getByRole("button", { name: "School terugzetten" }).click();
await ria.getByText("Dit is geen back-up van Roostr.").waitFor();

// 5. Terugzetten als een nieuwe school: Tom (heeft een account) is meteen weer lid, wie geen account heeft niet.
await ria.getByLabel("Back-up").setInputFiles(file);
await ria.getByLabel("Nieuwe naam").fill("Sint-Jozefscollege (teruggezet)");
await ria.getByRole("button", { name: "School terugzetten" }).click();
const restored = ria.locator("[data-restored]");
await restored.waitFor({ timeout: 30_000 });
assert.match(await restored.innerText(), /Sint-Jozefscollege \(teruggezet\) is teruggezet: \d+ klassen, \d+ leerkrachten, 1 roosterversie en 2 leden van het team\./);
await shot(ria, "backup-2-teruggezet");
// De lijst van scholen ververst na het terugzetten (router.refresh): wacht op de extra school.
await ria.locator("main ul li").nth(before).waitFor();
assert.equal(await ria.locator("main ul li").count(), before + 1, "er staat een school bij");
await restored.getByRole("link", { name: "Naar Sint-Jozefscollege (teruggezet)" }).click();
await ria.waitForURL(/\/scholen\/[^/]+$/);
const copyUrl = ria.url();
assert.notEqual(copyUrl, schoolUrl);
await ria.getByText("Gepubliceerd", { exact: true }).first().waitFor();

// Het oorspronkelijke rooster en dat van de kopie zijn hetzelfde.
const again = await ria.request.get(`${base}/api/back-up?school=${new URL(copyUrl).pathname.split("/").pop()}`);
assert.equal(again.status(), 200);
const copy = await again.json();
assert.deepEqual(copy.schedules[0].placements, backup.schedules[0].placements);
assert.deepEqual(copy.data.data, backup.data.data);
assert.deepEqual(copy.members.map((m) => m.role).sort(), ["beheerder", "leerkracht"]);

// Tom ziet de teruggezette school bij Mijn scholen.
await tp.goto(`${base}/scholen`);
await tp.getByRole("link", { name: /Sint-Jozefscollege \(teruggezet\)/ }).waitFor();

await browser.close();
console.log("backup: alles in orde");
