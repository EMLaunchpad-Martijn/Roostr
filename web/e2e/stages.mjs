// End-to-end controle van de stages: twee leerlingen van 3VZ (BuSO-demo) op stage in dezelfde gemeente, bezoeken
// laten voorstellen (aansluitend op dezelfde dag), bewaren, een bezoek zelf verzetten, en het bezoek bij Mijn dag
// van de stagebegeleider, het weekrooster van de leerling, Waar is wie?, Excel, een afwezige begeleider en stages
// plakken uit Excel.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/stages.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { downloadWorkbook } from "./lib.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const browser = await chromium.launch();
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
const iso = (d) => d.toISOString().slice(0, 10);
const inDays = (n) => iso(new Date(Date.now() + n * 864e5));

const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
const page = await context.newPage();
await page.goto(`${base}/login?mode=registreren&next=${encodeURIComponent("/scholen")}`);
await page.getByLabel("Naam").fill("Ria Roostermaker");
await page.getByLabel("E-mailadres").fill(`ria-stage-${stamp}@example.com`);
await page.getByLabel("Wachtwoord").fill("geheim-wachtwoord-1");
await page.getByRole("button", { name: "Account maken" }).click();
await page.getByLabel("Naam van de school").waitFor();

// 1. Een BuSO-school met een gepubliceerd rooster.
await page.getByLabel("Naam van de school").fill("BuSO De Linde");
await page.getByLabel(/Begin met de gegevens van de demoschool/).check();
await page.getByLabel("Welke demoschool").selectOption("buso");
await page.getByRole("button", { name: "School aanmaken" }).click();
await page.waitForURL(/\/scholen\/[^/]+$/);
const schoolUrl = page.url();
await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await page.getByRole("button", { name: "Bewaren" }).click();
await page.getByRole("button", { name: "Publiceren" }).click();
await page.getByText("Gepubliceerd", { exact: true }).waitFor();

// De navigatie past nog op een scherm van 1280 pixels breed, ook met Stages erbij.
const nav = page.locator('nav[aria-label="School"]');
const overflow = await nav.evaluate((el) => el.scrollWidth - el.clientWidth);
assert.ok(overflow <= 0, `de navigatie schuift ${overflow} pixels`);

// 2. Twee stages in Brugge, op donderdag, met dezelfde begeleider.
await nav.getByRole("link", { name: "Stages", exact: true }).click();
await page.waitForURL(/\/stages$/);
await page.getByRole("heading", { name: "Stages", exact: true }).waitFor();
// De BuSO-demo begint met twee stages (E.F. en G.H.); weg ermee, zodat de test met een lege lijst begint.
await page.locator('[data-stage="E.F."]').waitFor();
assert.equal(await page.locator("[data-stage]").count(), 2);
for (const label of ["E.F.", "G.H."]) await page.getByRole("button", { name: `Stage van ${label} verwijderen` }).click();
await page.locator("[data-stage]").first().waitFor({ state: "detached" });
// Roostr kent E.F. al uit Begeleiding: "ef" in 3VZ is dezelfde leerling, met een knop voor de bekende schrijfwijze.
await page.getByLabel("Leerling", { exact: true }).fill("ef");
await page.getByLabel("Klas", { exact: true }).selectOption({ label: "3VZ" });
assert.match(await page.locator("[data-student-written-otherwise]").innerText(), /Roostr kent deze leerling in 3VZ al als E\.F\. en ziet het als dezelfde leerling\./);
await page.getByRole("button", { name: "Schrijf E.F." }).click();
assert.equal(await page.getByLabel("Leerling", { exact: true }).inputValue(), "E.F.");
assert.equal(await page.locator("[data-student-written-otherwise]").count(), 0);
assert.deepEqual(await page.locator("#known-stage-students option").evaluateAll((els) => els.map((e) => e.getAttribute("value"))), ["E.F."]);
await page.getByLabel("Leerling", { exact: true }).fill("");
const start = inDays(21);
const end = inDays(77);
const addStage = async (label, place, visits, length) => {
  await page.getByLabel("Leerling", { exact: true }).fill(label);
  await page.getByLabel("Klas", { exact: true }).selectOption({ label: "3VZ" });
  await page.getByLabel("Stageplaats", { exact: true }).fill(place);
  await page.getByLabel("Gemeente", { exact: true }).fill("Brugge");
  await page.getByLabel("Van", { exact: true }).fill(start);
  await page.getByLabel("Tot en met", { exact: true }).fill(end);
  const thursday = page.getByRole("checkbox", { name: "donderdag" });
  if (!(await thursday.isChecked())) await thursday.check();
  await page.getByLabel("Stagebegeleider", { exact: true }).selectOption({ label: "Mevr. Wouters" });
  await page.getByLabel("Bezoeken", { exact: true }).fill(String(visits));
  await page.getByLabel("Lesuren per bezoek", { exact: true }).fill(String(length));
  await page.getByRole("button", { name: "Toevoegen", exact: true }).click();
  await page.locator(`[data-stage="${label}"]`).waitFor();
};
await addStage("L.V.", "Bakkerij Smet", 2, 2);
await addStage("K.P.", "Garage Peeters", 2, 1);
await page.locator('[data-stage-open="4"]').waitFor();
assert.match(await page.locator('[data-stage="L.V."]').innerText(), /elke donderdag \(\d+ stagedagen\)\. Begeleider: Mevr\. Wouters\. 0 van 2 bezoeken gepland/);

// 3. Bezoeken voorstellen: vier bezoeken, die van Garage Peeters aansluitend op een bezoek bij Bakkerij Smet.
await page.getByRole("button", { name: "Stel bezoeken voor" }).click();
await page.getByRole("status").filter({ hasText: "4 bezoeken voorgesteld" }).waitFor();
await page.locator('[data-stage-open="0"]').waitFor();
const datesOf = async (label) => page.locator(`[data-stage="${label}"] [data-visit]`).evaluateAll((els) => els.map((e) => e.getAttribute("data-visit")));
const lv = await datesOf("L.V.");
const kp = await datesOf("K.P.");
assert.equal(lv.length, 2);
assert.equal(kp.length, 2);
for (const d of kp) assert.ok(lv.includes(d), `het bezoek bij Garage Peeters op ${d} staat niet op een dag met Bakkerij Smet`);
for (const d of [...lv, ...kp]) {
  assert.ok(d >= start && d <= end, d);
  assert.equal(new Date(`${d}T12:00:00Z`).getUTCDay(), 4, `${d} is geen donderdag`);
}
assert.equal(await page.locator("[data-visit-problem]").count(), 0);
assert.equal(await page.locator("[data-visit-table] tbody tr").count(), 4);
await shot(page, "stages-1-voorgesteld");
await page.getByRole("button", { name: "Stages bewaren" }).click();
await page.getByRole("status").filter({ hasText: "De stages zijn bewaard." }).waitFor();

// 4. Na herladen staan ze er nog; een bezoek zelf verzetten.
await page.reload();
await page.locator('[data-stage-open="0"]').waitFor();
assert.equal(await page.locator("[data-visit-table] tbody tr").count(), 4);
const first = page.locator('[data-stage="L.V."] [data-visit]').first();
await first.getByRole("button", { name: /weghalen/ }).click();
await page.locator('[data-stage-open="1"]').waitFor();
const picker = page.getByLabel("Bezoek toevoegen voor L.V.");
const choice = (await picker.locator("option").evaluateAll((els) => els.map((e) => e.value).filter(Boolean)))[0];
assert.ok(choice, "er is een ander moment voor een bezoek");
await picker.selectOption(choice);
await page.locator('[data-stage-open="0"]').waitFor();
await page.getByRole("button", { name: "Stages bewaren" }).click();
await page.getByRole("status").filter({ hasText: "De stages zijn bewaard." }).waitFor();
const visitDate = (await datesOf("K.P."))[0];

// Naar Excel: de stages en alle bezoeken.
const book = await downloadWorkbook(page, page.getByRole("button", { name: "Naar Excel" }));
assert.match(book.name, /-stages\.xlsx$/);
assert.deepEqual(book.sheets, ["Stages", "Bezoeken"]);
assert.match(book.text, /Bakkerij Smet/);
assert.match(book.text, /Garage Peeters/);

// Het weekrooster van L.V.: het rooster van 3VZ met op donderdag de stage in de plaats van de lessen.
await page.getByRole("link", { name: "Weekrooster van L.V." }).click();
await page.getByRole("heading", { name: /^Weekrooster L\.V\. \(3VZ\)/ }).waitFor();
assert.match(await page.locator("[data-student-stages]").innerText(), /Op stage bij Bakkerij Smet in Brugge, van .* elke donderdag\./);
const thursdayCol = (await page.locator("thead th").allInnerTexts()).findIndex((t) => /^do/i.test(t.trim())) - 1;
assert.ok(thursdayCol >= 0, "het weekrooster heeft een donderdag");
assert.ok((await page.locator(`[data-week-cell^="${thursdayCol}-"] [data-stage-cell]`).count()) > 0, "op donderdag staat de stage");
assert.match(await page.locator(`[data-week-cell^="${thursdayCol}-"] [data-stage-cell]`).first().innerText(), /Bakkerij Smet/);
assert.equal(await page.locator(`[data-week-cell^="0-"] [data-stage-cell]`).count(), 0, "op maandag geen stage");
await shot(page, "stages-1b-weekrooster");
await page.getByRole("link", { name: "Terug naar de stages" }).click();
await page.getByRole("heading", { name: "Stages", exact: true }).waitFor();

// Begeleiding voor L.V.: Begeleiding zegt dat L.V. op donderdag op stage is en stelt die dag geen uur voor.
await page.goto(`${schoolUrl}/begeleiding`);
// Suggesties: in 2VZ kent Roostr C.D.; "cd" is dezelfde leerling.
await page.getByLabel("Klas", { exact: true }).selectOption({ label: "2VZ" });
assert.deepEqual(await page.locator("#known-care-students option").evaluateAll((els) => els.map((e) => e.getAttribute("value"))), ["C.D."]);
await page.getByLabel("Leerling of groepje").fill("cd");
assert.match(await page.locator("[data-student-written-otherwise]").innerText(), /al als C\.D\./);
await page.getByLabel("Leerling of groepje").fill("L.V.");
await page.getByLabel("Klas", { exact: true }).selectOption({ label: "3VZ" });
await page.getByLabel("Keer per week", { exact: true }).fill("1");
await page.getByRole("button", { name: "Toevoegen", exact: true }).click();
const careLv = page.locator('[data-care-item="L.V."]');
await careLv.locator("[data-care-stage]").waitFor();
assert.match(await careLv.locator("[data-care-stage]").innerText(), /Op stage bij Bakkerij Smet, van .* elke donderdag\./);
const careChoices = await careLv.getByLabel("Uur toevoegen voor L.V.").locator("option").allInnerTexts();
assert.ok(careChoices.length > 1 && careChoices.every((t) => !/^donderdag/i.test(t)), "geen uur op de stagedag");
// Het kinelokaal van de demo: A.B. heeft kine in het kinelokaal. Ook C.D. (logo) erin: nooit tegelijk met de kine.
const careAb = page.locator('[data-care-item="A.B."]');
assert.match(await careAb.locator("p").first().innerText(), /bij Kine Karel, in Kinelokaal/);
assert.equal(await careAb.getByLabel("Lokaal voor A.B.").inputValue(), "kinelokaal");
// De demo-begeleidingen zijn bewaard: de instellingen staan dicht tot je ze opent.
assert.match(await careAb.locator("[data-care-settings] summary").innerText(), /Lokaal: Kinelokaal\./);
await page.locator('[data-care-item="C.D."] [data-care-settings] summary').click();
await page.getByLabel("Lokaal voor C.D.").selectOption({ label: "Kinelokaal" });
await page.getByRole("button", { name: "Plan alles in" }).click();
await page.locator('[data-care-item="C.D."] [data-care-slot]').first().waitFor();
const slotsOf = async (label) => page.locator(`[data-care-item="${label}"] [data-care-slot]`).evaluateAll((els) => els.map((e) => e.getAttribute("data-care-slot")));
const kineSlots = new Set([...(await slotsOf("A.B.")), ...(await slotsOf("E.F."))]);
assert.ok(kineSlots.size >= 2, "de kine staat ingepland");
assert.ok((await slotsOf("C.D.")).every((s) => !kineSlots.has(s)), "logo en kine nooit tegelijk in het kinelokaal");
// De demo zegt ook dat C.D. op maandagvoormiddag niet op school is (revalidatiecentrum): geen logo op die uren.
assert.match(await page.locator('[data-away="C.D."]').innerText(), /C\.D\./);
assert.ok((await slotsOf("C.D.")).every((s) => !["0-0", "0-1", "0-2"].includes(s)), "geen logo als C.D. niet op school is");
assert.equal(await page.locator('[data-care-item] [data-care-slot][title]').count(), 0, "geen uur met een probleem");
// I.J. (demo): hippotherapie van twee lesuren na elkaar, alleen tijdens de stageperiode.
const ijSlots = (await slotsOf("I.J.")).map((x) => x.split("-").map(Number));
assert.equal(ijSlots.length, 2);
assert.ok(ijSlots[0][0] === ijSlots[1][0] && ijSlots[1][1] === ijSlots[0][1] + 1, "twee lesuren na elkaar");
assert.match(await page.locator('[data-care-item="I.J."] [data-care-settings] summary').innerText(), /Telkens 2 lesuren na elkaar\. Loopt van /);
// Bewaren (zonder L.V.): bij Lokalen is het kinelokaal dan bezet door de begeleiding, zonder de leerling.
await page.getByRole("button", { name: "Begeleiding van L.V. weghalen" }).click();
await page.getByRole("button", { name: "Begeleiding bewaren" }).click();
await page.getByRole("status").getByText("De begeleiding is bewaard.").waitFor();
const [kineDay, kinePeriod] = (await slotsOf("A.B."))[0].split("-").map(Number);
const kineDate = new Date(Date.UTC(2027, 0, 11 + kineDay)).toISOString().slice(0, 10);
await page.goto(`${schoolUrl}/lokalen?datum=${kineDate}`);
const kineCell = page.locator(`[data-cell="Kinelokaal@${kinePeriod}"]`);
await kineCell.waitFor();
assert.equal(await kineCell.getAttribute("data-use"), "les");
assert.match(await kineCell.innerText(), /Begeleiding \(Kine Karel\)/);
assert.doesNotMatch(await kineCell.innerText(), /A\.B\./);
await shot(page, "stages-1c-kinelokaal");
await page.goto(`${schoolUrl}/stages`);
await page.getByRole("heading", { name: "Stages", exact: true }).waitFor();

// 5. Bij Mijn dag van Mevr. Wouters staat het stagebezoek.
await page.goto(`${schoolUrl}/mijn-dag?datum=${visitDate}`);
await page.getByLabel("Leerkracht").selectOption({ label: "Mevr. Wouters" });
const entry = page.locator('[data-entry="stagebezoek"]').filter({ hasText: "K.P." });
await entry.waitFor();
assert.match(await entry.innerText(), /Stagebezoek K\.P\. \(3VZ\)/);
assert.match(await entry.innerText(), /Garage Peeters, Brugge/);
await shot(page, "stages-2-mijn-dag");

// 6. Bij Waar is wie? staat Mevr. Wouters tijdens het bezoek op stagebezoek (met de klas, zonder de leerling).
const hours = (await entry.innerText()).match(/(\d+)(?:ste|de)( tot \d+(?:ste|de))? lesuur/);
assert.ok(hours, "lesuren van het bezoek");
await page.goto(`${schoolUrl}/waar?datum=${visitDate}&lesuur=${hours[1]}`);
const row = page.locator('[data-where-row="Mevr. Wouters"]');
await row.waitFor();
assert.equal(await row.getAttribute("data-kind"), "stagebezoek");
assert.match(await row.innerText(), /Stagebezoek/);
assert.match(await row.innerText(), /Garage Peeters, Brugge|Bakkerij Smet, Brugge/);
assert.doesNotMatch(await row.innerText(), /K\.P\.|L\.V\./);

// 7. Mevr. Wouters wordt die dag afwezig gemeld: Vervangingen zegt dat haar stagebezoeken niet doorgaan,
// en bij Stages staat het bezoek als probleem.
await page.goto(`${schoolUrl}/vervangingen?datum=${visitDate}`);
await page.locator("[data-substitutions]").waitFor();
await page.getByLabel("Afwezige leerkracht toevoegen").selectOption({ label: "Mevr. Wouters" });
const away = page.locator("[data-absent-visits]");
await away.waitFor();
assert.match(await away.innerText(), /Mevr\. Wouters bij Garage Peeters, Brugge \(3VZ\)/);
await page.getByRole("button", { name: "Vervangingen bewaren" }).click();
await page.getByRole("status").getByText("De vervangingen zijn bewaard.").waitFor();
await shot(page, "stages-3-vervangingen");
await page.goto(`${schoolUrl}/stages`);
await page.locator('[data-stage="K.P."] [data-visit-problem]').filter({ hasText: "Mevr. Wouters is die dag afwezig gemeld." }).waitFor();
await page.locator('[data-stage-open]:not([data-stage-open="0"])').waitFor();

// 8. Stages plakken uit Excel: een goede rij komt erbij, een rij met een onbekende klas wordt gemeld.
const be = (isoDay) => isoDay.split("-").reverse().join("/");
await page.locator("[data-stage-paste] summary").click();
const stageTemplate = await downloadWorkbook(page, page.getByRole("button", { name: "Leeg Excel-blad voor stages" }));
assert.equal(stageTemplate.name, "roostr-stages-invullen.xlsx");
assert.deepEqual(stageTemplate.sheets, ["Stages", "Uitleg"]);
await page.getByLabel("Geplakte stages").fill(
  [
    "Leerling\tKlas\tStageplaats\tGemeente\tVan\tTot\tDagen\tBegeleider",
    `Z.D.\t3VZ\tRusthuis De Linde\tGent\t${be(start)}\t${be(end)}\tdonderdag\tMevr. Wouters`,
    `A.B.\t9ZZ\tGarage\tGent\t${be(start)}\t${be(end)}\tdonderdag\t`,
    `X.X.\t3VZ\tBloemenwinkel Roos\tBrugge\t${be(start)}\t${be(end)}\tdonderdag\tMevr. Wouters`,
    `Y.Y.\t3VZ\tBakkerij Smet\tBrugge\t${be(inDays(-70))}\t${be(inDays(-30))}\tdonderdag\tMevr. Wouters`,
  ].join("\n"),
);
await page.getByRole("button", { name: "Stages toevoegen" }).click();
await page.locator('[data-stage="Z.D."]').waitFor();
assert.match(await page.locator('[data-stage="Z.D."]').innerText(), /Rusthuis De Linde, Gent/);
assert.equal(await page.locator("[data-stage-paste-errors]").getAttribute("data-stage-paste-errors"), "1");
assert.match(await page.locator("[data-stage-paste-errors]").innerText(), /Rij 3 \(A\.B\.\): klas "9ZZ" bestaat niet/);
// Een voorbije stage staat verborgen tot je ze vraagt; met vier stages kan je zoeken op leerling of stageplaats.
assert.equal(await page.locator('[data-stage="Y.Y."]').count(), 0, "voorbije stage verborgen");
await page.getByRole("checkbox", { name: "Ook voorbije stages (1)" }).check();
await page.locator('[data-stage="Y.Y."]').waitFor();
await page.getByRole("checkbox", { name: "Ook voorbije stages (1)" }).uncheck();
await page.locator('[data-stage="Y.Y."]').waitFor({ state: "detached" });
await page.getByLabel("Zoek een leerling of stageplaats bij de stages").fill("rusthuis");
await page.locator('[data-stage-filtered="1"]').waitFor();
assert.deepEqual(await page.locator("[data-stage]").evaluateAll((els) => els.map((e) => e.getAttribute("data-stage"))), ["Z.D."]);
await page.getByLabel("Zoek een leerling of stageplaats bij de stages").fill("kp");
await page.locator('[data-stage="K.P."]').waitFor();
assert.equal(await page.locator("[data-stage]").count(), 1);
await page.getByRole("button", { name: "Toon alles" }).click();
await page.locator("[data-stage-filtered]").waitFor({ state: "detached" });
assert.equal(await page.locator("[data-stage]").count(), 4);
assert.equal(await page.locator("[data-stage-actions]").evaluate((el) => getComputedStyle(el).position), "sticky");
await page.getByRole("button", { name: "Stages bewaren" }).click();
await page.getByRole("status").filter({ hasText: "De stages zijn bewaard." }).waitFor();

await browser.close();
console.log("Alle controles geslaagd.");
