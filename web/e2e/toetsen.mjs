// End-to-end controle van de toetsenkalender: een leerkracht plant toetsen voor de eigen klas, de derde
// toets op dezelfde dag wordt tegengehouden (een taak niet), de toets staat op Mijn dag, de roostermaker
// plant toch boven de grens en kiest een andere grens, en een toets weghalen werkt.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/toetsen.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const owner = { name: "Ria Roostermaker", email: `ria-toets-${stamp}@example.com`, password: "geheim-wachtwoord-1" };
// Dezelfde familienaam als "Mevr. Peeters" uit de demoschool: wordt vanzelf gekoppeld.
const katrien = { name: "Katrien Peeters", email: `katrien-toets-${stamp}@example.com`, password: "geheim-wachtwoord-2" };

const browser = await chromium.launch();
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });

async function signUp(person, next = "/scholen") {
  const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  const page = await context.newPage();
  await page.goto(`${base}/login?mode=registreren&next=${encodeURIComponent(next)}`);
  await page.getByLabel("Naam").fill(person.name);
  await page.getByLabel("E-mailadres").fill(person.email);
  await page.getByLabel("Wachtwoord").fill(person.password);
  await page.getByRole("button", { name: "Account maken" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}

async function invite(person) {
  await ria.goto(`${schoolUrl}/team`);
  await ria.getByLabel("E-mailadres").fill(person.email);
  await ria.getByRole("button", { name: "Uitnodiging maken" }).click();
  const link = await ria.locator("li, tr", { hasText: person.email }).last().locator("code").innerText();
  const page = await signUp(person, new URL(link).pathname);
  await page.getByRole("button", { name: "Uitnodiging aanvaarden" }).click();
  await page.waitForURL(/\/scholen\/[^/]+$/);
  return page;
}

async function plan(page, { date, title, kind = "toets" }) {
  await page.getByLabel("Datum", { exact: true }).fill(date);
  await page.getByLabel("Soort").selectOption(kind);
  await page.getByLabel("Titel (mag leeg)").fill(title);
  await page.getByRole("button", { name: "Plannen", exact: true }).click();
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

// 2. Katrien zoekt haar eerstvolgende lesdag (vanaf vandaag) en gaat via Mijn dag naar Toetsen.
const kp = await invite(katrien);
await kp.goto(`${schoolUrl}/mijn-dag`);
let date = "";
for (let i = 0; i < 25; i++) {
  await kp.getByRole("heading", { name: "Mijn dag" }).waitFor();
  date = await kp.locator("[data-my-day]").getAttribute("data-date");
  if ((await kp.locator('[data-entry="les"]').count()) > 0) break;
  await kp.getByRole("link", { name: "Volgende lesdag" }).click();
  await kp.locator(`[data-my-day]:not([data-date="${date}"])`).waitFor();
}
assert.ok((await kp.locator('[data-entry="les"]').count()) > 0, "geen lesdag gevonden");
await kp.getByRole("link", { name: "Toetsen", exact: true }).click();
await kp.getByRole("heading", { name: "Toetsen", exact: true }).waitFor();
await kp.goto(`${schoolUrl}/toetsen?week=${date}`);
await kp.getByRole("heading", { name: "Toets of taak plannen" }).waitFor();
// Alleen de eigen klassen staan in de keuzelijst (in de demoschool geeft Mevr. Peeters aan elke klas les).
const classSelect = kp.getByRole("combobox", { name: /^Klas(?! tonen)/ });
const className = (await classSelect.locator("option:checked").innerText()).trim();
const classId = await classSelect.inputValue();
const classCount = await classSelect.locator("option").count();
const allClasses = await kp.locator("[data-test-row]").count();
assert.ok(classCount >= 1 && classCount <= allClasses, `Katrien kiest uit ${classCount} van ${allClasses} klassen`);
await kp.getByText("Een klas krijgt hoogstens 2 toetsen per dag. Taken tellen niet mee.").waitFor();

// 3. Twee toetsen gaan, de derde niet; een taak wel.
await plan(kp, { date, title: "breuken" });
await kp.getByRole("status").getByText("Toets gepland.").waitFor();
await plan(kp, { date, title: "hoofdstuk 3" });
await kp.locator(`[data-test-row="${className}"] td[data-date="${date}"] [data-test="toets"]`).nth(1).waitFor();
await plan(kp, { date, title: "nog een" });
await kp.getByRole("alert").getByText(`${className} heeft op`, { exact: false }).waitFor();
await kp.getByRole("alert").getByText("al 2 toetsen (hoogstens 2 per dag)", { exact: false }).waitFor();
assert.equal(await kp.getByRole("button", { name: "Toch plannen" }).count(), 0, "een leerkracht kan niet boven de grens");
await plan(kp, { date, title: "werkblad", kind: "taak" });
await kp.getByRole("status").getByText("Taak gepland.").waitFor();
const cell = kp.locator(`[data-test-row="${className}"] td[data-date="${date}"]`);
await cell.locator('[data-test="taak"]').waitFor();
assert.equal(await cell.locator('[data-test="toets"]').count(), 2);
assert.equal(await cell.getAttribute("data-full"), "true");
await shot(kp, "toetsen-1-leerkracht");

// 4. Op Mijn dag van die datum staan de twee toetsen en de taak.
await kp.goto(`${schoolUrl}/mijn-dag?datum=${date}`);
await kp.locator('[data-entry="toets"]').nth(2).waitFor();
assert.equal(await kp.locator('[data-entry="toets"]').count(), 3);
await kp.locator('[data-entry="toets"]', { hasText: "breuken" }).waitFor();
await kp.locator('[data-entry="toets"]', { hasText: `Taak` }).waitFor();

// 5. De roostermaker plant toch een derde toets en kiest een andere grens.
await ria.goto(`${schoolUrl}/toetsen?week=${date}`);
await ria.getByRole("heading", { name: "Toets of taak plannen" }).waitFor();
await ria.getByRole("combobox", { name: /^Klas(?! tonen)/ }).selectOption({ label: className });
await plan(ria, { date, title: "herhaling" });
await ria.getByRole("alert").getByText("al 2 toetsen", { exact: false }).waitFor();
await ria.getByRole("button", { name: "Toch plannen" }).click();
await ria.getByRole("status").getByText("Toets gepland.").waitFor();
const riaCell = ria.locator(`[data-test-row="${className}"] td[data-date="${date}"]`);
await riaCell.locator('[data-test="toets"]').nth(2).waitFor();
await ria.getByLabel("Per dag").selectOption("3");
await ria.getByLabel("Per week").selectOption("6");
await ria.getByRole("button", { name: "Grenzen bewaren" }).click();
await ria.getByRole("status").getByText("Bewaard.").waitFor();
await ria.getByText("Een klas krijgt hoogstens 3 toetsen per dag en 6 per week. Taken tellen niet mee.").waitFor();
await shot(ria, "toetsen-2-roostermaker");

// 5b. De toetsen staan op het weekrooster voor ouders en op het digibord van die dag, zonder leerkracht.
await ria.goto(`${schoolUrl}/team`);
const shared = ria.locator("[data-public-timetable]");
await shared.getByRole("button", { name: "Link maken" }).click();
await shared.getByRole("status").getByText("De link is klaar.").waitFor();
const publicLink = await ria.getByLabel("Link voor ouders en leerlingen").inputValue();
const visitor = await (await browser.newContext({ viewport: { width: 1280, height: 1000 } })).newPage();
await visitor.goto(`${publicLink}?klas=${encodeURIComponent(classId)}&week=${date}`);
const publicTests = visitor.locator("[data-public-tests]");
await publicTests.getByText("Toets Wiskunde: breuken", { exact: false }).waitFor();
await publicTests.getByText("Taak Wiskunde: werkblad", { exact: false }).waitFor();
assert.ok(!(await publicTests.innerText()).includes("Peeters"), "geen leerkracht bij de toetsen");
await shot(visitor, "toetsen-3-ouders");
await ria.goto(`${schoolUrl}/dagplanning`);
await ria.locator("[data-class-screen-link] summary").click();
await ria.getByRole("button", { name: "Link maken" }).click();
const boardLink = (await ria.getByLabel("Link voor het digibord").inputValue()).replace(/\?.*$/, "");
await visitor.goto(`${boardLink}?klas=${encodeURIComponent(classId)}&datum=${date}`);
const boardTests = visitor.locator("[data-class-tests]");
await boardTests.getByText("Toets Wiskunde: hoofdstuk 3", { exact: false }).waitFor();
assert.match(await boardTests.innerText(), /Taak Wiskunde: werkblad/);
await shot(visitor, "toetsen-4-digibord");

// 6. Katrien haalt een van haar toetsen weg; de toets van de roostermaker kan ze niet weghalen.
await kp.goto(`${schoolUrl}/toetsen?week=${date}&klas=${classId}`);
const mine = kp.locator(`[data-test-row="${className}"] td[data-date="${date}"] [data-test="toets"]`);
await mine.nth(2).waitFor();
assert.equal(await mine.filter({ hasText: "herhaling" }).getByRole("button", { name: "Weghalen" }).count(), 0);
assert.equal(await kp.locator("[data-test-row]").count(), 1, "Klas tonen toont één klas");
await mine.filter({ hasText: "breuken" }).getByRole("button", { name: "Weghalen" }).click();
await kp.getByRole("status").getByText("Weggehaald.").waitFor();
await mine.filter({ hasText: "breuken" }).waitFor({ state: "detached" });
assert.equal(await mine.count(), 2);

// 7. De roostermaker maakt die dag toetsvrij: Katrien plant er geen toets meer, een taak wel.
await ria.goto(`${schoolUrl}/toetsen?week=${date}`);
await ria.getByRole("button", { name: "Toetsvrije periode toevoegen" }).click();
const period = ria.locator("[data-free-period]").last();
await period.getByLabel("Naam").fill("Week voor de examens");
await period.getByLabel("Van").fill(date);
await period.getByLabel("Tot en met").fill(date);
await ria.getByRole("button", { name: "Grenzen bewaren" }).click();
await ria.getByRole("status").getByText("Bewaard.").waitFor();
await kp.goto(`${schoolUrl}/toetsen?week=${date}`);
await kp.locator("[data-free-period-note]").getByText("is het toetsvrij (Week voor de examens)", { exact: false }).waitFor();
await kp.locator("th[data-free-day]").getByText("toetsvrij").waitFor();
await plan(kp, { date, title: "te laat" });
await kp.getByRole("alert").getByText("is het toetsvrij (Week voor de examens). Een taak kan wel.", { exact: false }).waitFor();
await plan(kp, { date, title: "samenvatting", kind: "taak" });
await kp.getByRole("status").getByText("Taak gepland.").waitFor();
await shot(kp, "toetsen-5-toetsvrij");

await browser.close();
console.log("Toetsenkalender werkt.");
