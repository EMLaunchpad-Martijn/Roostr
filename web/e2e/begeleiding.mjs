// End-to-end controle van begeleiding van leerlingen: begeleidingen toevoegen, een vak dat de leerling
// niet mag missen, alles inplannen, bewaren, en de begeleider ziet alleen de eigen leerlingen.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/begeleiding.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { axeViolations, downloadWorkbook, openData } from "./lib.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const owner = { name: "Ria Roostermaker", email: `ria-bg-${stamp}@example.com`, password: "geheim-wachtwoord-1" };
const katrien = { name: "Katrien Peeters", email: `katrien-bg-${stamp}@example.com`, password: "geheim-wachtwoord-2" };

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

// 2. Twee begeleidingen voor J.D. uit 1A (bij Mevr. Peeters, niet tijdens Wiskunde) en één voor K.L.
await ria.getByRole("link", { name: "Begeleiding", exact: true }).click();
await ria.waitForURL(/\/begeleiding$/);
await ria.getByRole("heading", { name: "Begeleiding van leerlingen" }).waitFor();
const add = async (label, klas, staff, times) => {
  await ria.getByLabel("Leerling of groepje").fill(label);
  await ria.getByLabel("Klas", { exact: true }).selectOption({ label: klas });
  await ria.getByLabel("Begeleider", { exact: true }).selectOption({ label: staff });
  await ria.getByLabel("Keer per week", { exact: true }).fill(String(times));
  await ria.getByRole("button", { name: "Toevoegen", exact: true }).click();
  await ria.locator(`[data-care-item="${label}"]`).waitFor();
};
await add("J.D.", "1A", "Mevr. Peeters", 2);
await add("K.L.", "1A", "Dhr. Janssens", 1);
await ria.locator('[data-care-open="3"]').getByText("Nog 3 uren te plannen.").waitFor();
const jd = ria.locator('[data-care-item="J.D."]');
await jd.getByLabel("J.D. mist geen Wiskunde").check();

// 3. Alles inplannen: elk uur staat, J.D. mist geen Wiskunde en heeft nooit twee keer op een dag begeleiding.
await ria.getByRole("button", { name: "Plan alles in" }).click();
await ria.locator('[data-care-open="0"]').getByText("Alles is ingepland.").waitFor();
const jdSlots = await jd.locator("[data-care-slot]").allInnerTexts();
assert.equal(jdSlots.length, 2);
assert.ok(jdSlots.every((t) => !/Wiskunde/.test(t)), jdSlots.join(" | "));
assert.ok(jdSlots.every((t) => /\(mist .+\)/.test(t)), "bij elk uur staat welke les de leerling mist");
const days = await jd.locator("[data-care-slot]").evaluateAll((els) => els.map((e) => e.getAttribute("data-care-slot").split("-")[0]));
assert.equal(new Set(days).size, 2, "op twee verschillende dagen");
assert.equal(await ria.locator('[data-care] [title]').evaluateAll((els) => els.filter((e) => e.getAttribute("title")).length), 0, "geen uur dat niet kan");
// Een uur met de hand weghalen en opnieuw kiezen uit de keuzelijst.
await jd.getByRole("button", { name: /^Uur weghalen: / }).first().click();
const choose = jd.getByLabel("Uur toevoegen voor J.D.");
const options = await choose.locator("option").allInnerTexts();
assert.ok(options.length > 2 && options.slice(1).every((o) => /, mist /.test(o) && !/mist Wiskunde/.test(o)), options.join(" | "));
await choose.selectOption({ index: 1 });
await ria.locator('[data-care-open="0"]').waitFor();
await ria.locator('[data-care-week="Mevr. Peeters"]').getByText("J.D. (1A)").first().waitFor();
// Hoe vol haar week is: de begeleiding en haar eigen lessen.
assert.match(await ria.locator('[data-care-week="Mevr. Peeters"] [data-care-load]').innerText(), /^2 van 2 uren begeleiding ingepland( en \d+ lesu(ur|ren) les)?[.:]/);
await shot(ria, "begeleiding-1-ingepland");
await ria.getByRole("button", { name: "Begeleiding bewaren" }).click();
await ria.getByRole("status").getByText("De begeleiding is bewaard.").waitFor();
await ria.reload();
await ria.locator('[data-care-open="0"]').waitFor();
assert.equal(await ria.locator("[data-care-slot]").count(), 3);
assert.ok(await ria.locator('[data-care-item="J.D."]').getByLabel("J.D. mist geen Wiskunde").isChecked());
// Bewaard: de instellingen staan dicht, met in één regel wat er ingesteld is.
const jdSettings = ria.locator('[data-care-item="J.D."] [data-care-settings]');
assert.equal(await jdSettings.evaluate((el) => el.open), false);
assert.match(await jdSettings.locator("summary").innerText(), /Klas, lokaal en vakken\s+Niet tijdens Wiskunde\./);
assert.equal(await ria.getByLabel("J.D. mist geen Wiskunde").isVisible(), false);

// Als Excel-werkmap: elk ingepland uur met begeleider, leerling, klas en wat de leerling niet mag missen.
const careBook = await downloadWorkbook(ria, ria.getByRole("button", { name: "Naar Excel" }));
assert.match(careBook.name, /-begeleiding\.xlsx$/);
assert.deepEqual(careBook.sheets, ["Begeleiding", "Per leerling"]);
assert.match(careBook.text, /Mist per week/);
assert.match(careBook.text, /hele schooljaar/, "kolom Loopt");
assert.ok(careBook.text.includes("J.D.") && careBook.text.includes("Mevr. Peeters") && careBook.text.includes("Wiskunde"), careBook.text.slice(0, 300));
// Afdrukken: alleen het weekoverzicht.
await ria.emulateMedia({ media: "print" });
assert.equal(await ria.getByRole("button", { name: "Plan alles in" }).isVisible(), false);
assert.ok(await ria.locator('[data-care-week="Dhr. Janssens"]').isVisible());
await shot(ria, "begeleiding-2-afdruk");
await ria.emulateMedia({ media: "screen" });

// Begeleiding plakken uit Excel: een goede rij komt erbij, een rij met een onbekende klas en een dubbel worden gemeld.
await ria.locator("[data-care-paste] summary").click();
const careTemplate = await downloadWorkbook(ria, ria.getByRole("button", { name: "Leeg Excel-blad voor begeleiding" }));
assert.equal(careTemplate.name, "roostr-begeleiding-invullen.xlsx");
assert.deepEqual(careTemplate.sheets, ["Begeleiding", "Uitleg"]);
assert.match(careTemplate.text, /Keer per week/);
assert.match(careTemplate.text, /Na elkaar/);
assert.match(careTemplate.text, /maar een tijd loopt/);
await ria.getByLabel("Geplakte begeleiding").fill("Leerling\tKlas\tBegeleider\tKeer per week\nM.N.\t1A\tDhr. Janssens\t1\nO.P.\t9ZZ\tDhr. Janssens\t1\nK.L.\t1A\tDhr. Janssens\t1");
await ria.getByRole("button", { name: "Begeleidingen toevoegen" }).click();
await ria.locator('[data-care-item="M.N."]').waitFor();
const careErrors = await ria.locator("[data-care-paste-errors] li").allInnerTexts();
assert.deepEqual(careErrors, ['Rij 3 (O.P.): klas "9ZZ" bestaat niet.', "Rij 4 (K.L.): staat er al bij Dhr. Janssens."]);
await ria.getByRole("button", { name: "Begeleiding van M.N. weghalen" }).click();
await ria.locator('[data-care-item="M.N."]').waitFor({ state: "detached" });

// Een groepje uit 1A en 1B bij Dhr. Willems: alleen op een uur waarop beide klassen les hebben.
await add("Sova", "1A", "Dhr. Willems", 1);
const sova = ria.locator('[data-care-item="Sova"]');
await sova.getByLabel("Klas toevoegen bij Sova (groepje)").selectOption({ label: "1B" });
await sova.getByText("Groepje uit:").waitFor();
await ria.getByRole("button", { name: "Plan alles in" }).click();
await ria.locator('[data-care-open="0"]').waitFor();
assert.equal(await sova.locator("[data-care-slot]").count(), 1);
await ria.locator('[data-care-week="Dhr. Willems"]').getByText("Sova (1A en 1B)").waitFor();
await ria.getByRole("button", { name: "Begeleiding bewaren" }).click();
await ria.getByRole("status").getByText("De begeleiding is bewaard.").waitFor();
await ria.reload();
await ria.locator('[data-care-item="Sova"] [data-care-class]').nth(1).waitFor({ state: "attached" });
assert.match(await ria.locator('[data-care-item="Sova"] [data-care-settings] summary').innerText(), /Groepje uit 1A en 1B\./);
await ria.locator('[data-care-week="Dhr. Willems"]').getByText("Sova (1A en 1B)").waitFor();
assert.equal(await ria.locator('[data-care-item="Sova"] [data-care-class]').count(), 2);
await shot(ria, "begeleiding-2b-groepje");
// Per leerling: J.D. met haar twee uren bij Mevr. Peeters, het groepje Sova uit 1A en 1B, met een weekrooster.
const jdRow = ria.locator('[data-student-list] [data-student="J.D."]');
assert.match(await jdRow.innerText(), /J\.D\. \(1A\)\s+bij Mevr\. Peeters 2 keer per week/);
await jdRow.getByRole("link", { name: "Weekrooster van J.D. (1A)" }).waitFor();
// Wat J.D. per week mist (twee uren, nooit Wiskunde), met de lesuren van 1A per vak.
const jdMissed = await jdRow.locator("[data-student-missed]").innerText();
assert.match(jdMissed, /^Mist per week: .+ van \d+ uur/);
assert.doesNotMatch(jdMissed, /Wiskunde/);
assert.match(await ria.locator('[data-student-list] [data-student="Sova"]').innerText(), /Sova \(1A en 1B\)/);
// Begeleiding in de klas: geen vakken om te vermijden, de keuzes zeggen "tijdens" in plaats van "mist". Daarna weer weg.
await add("Q.R.", "1A", "Dhr. Willems", 1);
const qr = ria.locator('[data-care-item="Q.R."]');
// Vier begeleidingen: zoeken op initialen (zonder punten) en tonen per begeleider.
await ria.locator("[data-care-filter]").waitFor();
await ria.getByLabel("Zoek een leerling bij de begeleidingen").fill("jd");
await ria.locator('[data-care-filtered="1"]').waitFor();
assert.deepEqual(await ria.locator("[data-care-item]").evaluateAll((els) => els.map((e) => e.getAttribute("data-care-item"))), ["J.D."]);
await ria.getByLabel("Zoek een leerling bij de begeleidingen").fill("");
await ria.getByLabel("Toon de begeleidingen van").selectOption({ label: "Dhr. Willems" });
await ria.locator('[data-care-filtered="2"]').waitFor();
assert.deepEqual((await ria.locator("[data-care-item]").evaluateAll((els) => els.map((e) => e.getAttribute("data-care-item")))).sort(), ["Q.R.", "Sova"]);
await ria.getByRole("button", { name: "Toon alles" }).click();
await ria.locator("[data-care-filtered]").waitFor({ state: "detached" });
assert.equal(await ria.locator("[data-care-item]").count(), 4);
// Niet bewaard: de knop Begeleiding bewaren blijft onderaan het scherm.
assert.equal(await ria.locator("[data-care-actions]").evaluate((el) => getComputedStyle(el).position), "sticky");
await qr.getByLabel("Q.R. krijgt begeleiding in de klas").check();
await qr.locator("[data-care-in-class-note]").waitFor();
assert.match(await qr.locator("p").first().innerText(), /in de klas/);
assert.equal(await qr.locator("fieldset").count(), 0, "geen vakken om te vermijden");
const qrChoices = (await qr.getByLabel("Uur toevoegen voor Q.R.").locator("option").allInnerTexts()).slice(1);
assert.ok(qrChoices.length > 0 && qrChoices.every((t) => /, tijdens /.test(t)), "de leerling mist niets");
await qr.getByRole("button", { name: "Begeleiding van Q.R. weghalen" }).click();
await qr.waitFor({ state: "detached" });
// Telkens twee lesuren na elkaar (bv. zwemmen): de keuzes zijn twee uren na elkaar, toevoegen zet er twee.
await add("Z.W.", "1A", "Dhr. Willems", 1);
const zw = ria.locator('[data-care-item="Z.W."]');
await zw.getByLabel("Z.W. krijgt telkens twee lesuren na elkaar").check();
const zwSelect = zw.getByLabel("Uur toevoegen voor Z.W.");
const zwChoices = (await zwSelect.locator("option").allInnerTexts()).slice(1);
assert.ok(zwChoices.length > 0 && zwChoices.every((t) => / \d+(ste|de) en \d+(ste|de) lesuur, mist /.test(t)), zwChoices.join(" | "));
const zwValue = await zwSelect.locator("option").nth(1).getAttribute("value");
await zwSelect.selectOption(zwValue);
await zw.locator("[data-care-slot]").nth(1).waitFor();
const [zwDay, zwPeriod] = zwValue.split("-").map(Number);
assert.deepEqual(await zw.locator("[data-care-slot]").evaluateAll((els) => els.map((e) => e.getAttribute("data-care-slot"))), [`${zwDay}-${zwPeriod}`, `${zwDay}-${zwPeriod + 1}`]);
assert.equal(await zw.locator("[data-care-short]").count(), 0, "beide uren staan er");
assert.equal(await zw.locator("[data-care-slot][title]").count(), 0);
// Een uur weghalen: het andere uur heeft dan geen partner meer.
await zw.getByRole("button", { name: /^Uur weghalen: / }).first().click();
assert.match(await zw.locator("[data-care-slot]").first().innerText(), /het andere lesuur ontbreekt/);
// Een begeleiding die maar een tijd loopt: tot gisteren = voorbij.
const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
await zw.getByLabel("Begeleiding van Z.W. loopt tot en met").fill(yesterday);
await zw.locator("[data-care-ended]").waitFor();
assert.match(await zw.locator("[data-care-settings] summary").innerText(), /Loopt tot en met \w+ \d+ \w+ \d{4}\./);
await zw.getByRole("button", { name: "Begeleiding van Z.W. weghalen" }).click();
await zw.waitFor({ state: "detached" });
// Niet altijd op school: K.L. is op het uur van zijn begeleiding niet op school, dan klopt dat uur niet meer.
const klSlot = await ria.locator('[data-care-item="K.L."] [data-care-slot]').first().getAttribute("data-care-slot");
await ria.getByLabel("Leerling die niet altijd op school is", { exact: true }).fill("K.L.");
await ria.getByLabel("Klas van de leerling die niet altijd op school is").selectOption({ label: "1A" });
await ria.getByRole("button", { name: "Leerling toevoegen" }).click();
await ria.locator('[data-away="K.L."]').getByLabel("Lesuur toevoegen voor K.L.").selectOption(klSlot);
await ria.locator(`[data-care-item="K.L."] [data-care-slot="${klSlot}"]`).getByText("De leerling is dan niet op school.").waitFor();
assert.match(await ria.locator('[data-student-list] [data-student="K.L."]').innerText(), /niet op school: \w+ \d+(ste|de) lesuur/);
await ria.getByRole("button", { name: "K.L. weghalen bij niet altijd op school" }).click();
await ria.locator('[data-away="K.L."]').waitFor({ state: "detached" });
// P.Q. (zonder begeleiding) is op vrijdag niet op school: dat blijft bewaard.
await ria.getByLabel("Leerling die niet altijd op school is", { exact: true }).fill("P.Q.");
await ria.getByRole("button", { name: "Leerling toevoegen" }).click();
await ria.locator('[data-away="P.Q."]').getByLabel("Lesuur toevoegen voor P.Q.").selectOption({ label: "Vrijdag, de hele dag" });
await ria.getByRole("button", { name: "Begeleiding bewaren" }).click();
await ria.getByRole("status").getByText("De begeleiding is bewaard.").waitFor();
await ria.reload();
await ria.locator('[data-away="P.Q."] [data-away-slot]').first().waitFor();
assert.ok((await ria.locator('[data-away="P.Q."] [data-away-slot]').count()) >= 6, "de hele vrijdag");
assert.match(await ria.locator('[data-student-list] [data-student="P.Q."]').innerText(), /niet op school: vrijdag 1ste, .* lesuur/);
// Het weekrooster van P.Q.: op vrijdag "Niet op school".
await ria.getByRole("link", { name: "Weekrooster van P.Q. (1A)" }).click();
await ria.getByRole("heading", { name: /^Weekrooster P\.Q\. \(1A\)/ }).waitFor();
assert.ok((await ria.locator('[data-week-cell^="4-"]', { hasText: "Niet op school" }).count()) >= 6, "de hele vrijdag");
assert.equal(await ria.locator('[data-week-cell^="0-"]', { hasText: "Niet op school" }).count(), 0, "maandag wel op school");
await ria.getByRole("link", { name: "Terug naar de begeleiding" }).click();
await ria.locator('[data-away="P.Q."]').waitFor();
// Plakken uit Excel: R.S. is maandag het 7de en 8ste lesuur niet op school.
await ria.locator("[data-away-paste] summary").click();
const awayTemplate = await downloadWorkbook(ria, ria.getByRole("button", { name: "Leeg Excel-blad voor niet altijd op school" }));
assert.deepEqual(awayTemplate.sheets, ["Niet altijd op school", "Uitleg"]);
await ria.getByLabel("Geplakte leerlingen die niet altijd op school zijn").fill("Leerling\tKlas\tDag\tVan lesuur\tTot lesuur\nR.S.\t1A\tmaandag\t7\t8\nT.U.\t9ZZ\tmaandag\t\t");
await ria.getByRole("button", { name: "Leerlingen toevoegen" }).click();
await ria.locator('[data-away="R.S."] [data-away-slot]').nth(1).waitFor();
assert.equal(await ria.locator('[data-away="R.S."] [data-away-slot]').count(), 2);
assert.match(await ria.locator("[data-away-paste-errors]").innerText(), /Rij 3 \(T\.U\.\): klas "9ZZ" bestaat niet\./);
await ria.getByRole("button", { name: "R.S. weghalen bij niet altijd op school" }).click();
await ria.locator('[data-away="R.S."]').waitFor({ state: "detached" });

// 3c. Het weekrooster van J.D.: het rooster van 1A met de twee begeleidingen, de gemiste les doorstreept.
const klHref = await ria.locator('[data-care-item="K.L."]').getByRole("link", { name: "Weekrooster van K.L." }).getAttribute("href");
await ria.locator('[data-care-item="J.D."]').getByRole("link", { name: "Weekrooster van J.D." }).click();
const studentPage = ria.locator('[data-student-week="J.D."]');
await studentPage.getByRole("heading", { name: /^Weekrooster J\.D\. \(1A\)/ }).waitFor();
assert.equal(await studentPage.locator("[data-care-cell]").count(), 2, "twee keer begeleiding bij Mevr. Peeters");
assert.match(await studentPage.locator("[data-student-missed-week]").innerText(), /^Mist per week door begeleiding: .+ van \d+ uur\.$/);
assert.ok((await studentPage.locator("[data-missed]").count()) >= 2, "de les die J.D. mist, staat erbij");
await studentPage.locator("[data-care-cell]").first().getByText("bij Mevr. Peeters").waitFor();
await shot(ria, "begeleiding-2c-weekrooster");
// Alle weekroosters van 1A samen om af te drukken: J.D. staat erbij, het groepje Sova niet (twee klassen).
await ria.getByRole("link", { name: "Terug naar de begeleiding" }).click();
await ria.getByRole("link", { name: "Alle weekroosters van 1A", exact: true }).click();
const classSheets = ria.locator("[data-class-weeks]");
await classSheets.locator('[data-student-sheet="J.D."]').waitFor();
assert.ok((await classSheets.locator("[data-student-sheet]").count()) >= 1);
assert.equal(await classSheets.locator('[data-student-sheet="Sova"]').count(), 0, "een groepje uit twee klassen hoort niet bij één klas");
assert.equal(await classSheets.locator('[data-student-sheet="J.D."] [data-care-cell]').count(), 2);
await shot(ria, "begeleiding-2d-klas");

// 4. Katrien (Mevr. Peeters) ziet haar eigen begeleidingen, niet die van een collega, en wijzigt niets.
await ria.goto(`${schoolUrl}/team`);
await ria.getByLabel("E-mailadres").fill(katrien.email);
await ria.getByRole("button", { name: "Uitnodiging maken" }).click();
const invite = await ria.locator("li, tr", { hasText: katrien.email }).last().locator("code").innerText();
const kp = await signUp(katrien, new URL(invite).pathname);
await kp.getByRole("button", { name: "Uitnodiging aanvaarden" }).click();
await kp.waitForURL(/\/scholen\/[^/]+$/);
await kp.getByRole("button", { name: "Mijn rooster", pressed: true }).waitFor();
// In haar eigen rooster staan de begeleidingen in de lege lesuren.
await kp.locator('[data-extra="Begeleiding J.D."]').nth(1).waitFor();
assert.equal(await kp.locator("[data-extra]").count(), 2, "alleen haar eigen begeleidingen");
await shot(kp, "begeleiding-3a-rooster");
await kp.getByRole("link", { name: "Mijn begeleidingen (2)" }).click();
await kp.waitForURL(/\/begeleiding$/);
const mine = kp.locator('[data-my-care="2"]');
await mine.getByRole("heading", { name: "Jouw begeleidingen" }).waitFor();
assert.equal(await mine.getByText(/J\.D\. uit 1A/).count(), 2);
assert.equal(await kp.getByText("K.L.").count(), 0, "een leerling van een collega blijft verborgen");
assert.equal(await kp.getByRole("button", { name: "Plan alles in" }).count(), 0);
// Haar eigen leerling krijgt een weekrooster; dat van een leerling van een collega niet.
await kp.getByRole("link", { name: "Weekrooster J.D." }).click();
await kp.locator('[data-student-week="J.D."] [data-care-cell]').nth(1).waitFor();
await kp.goto(`${base}${klHref}`);
await kp.getByText("Deze pagina is niet gevonden").waitFor();
assert.equal(await kp.getByText("K.L.").count(), 0);
await kp.goto(`${schoolUrl}/begeleiding`);
await kp.locator('[data-my-care="2"]').getByRole("heading", { name: "Jouw begeleidingen" }).waitFor();
assert.equal(await kp.getByLabel("Leerling of groepje").count(), 0);
await shot(kp, "begeleiding-3-begeleider");
// In de eigen agenda: elke week, zonder vakanties.
const calendar = kp.waitForEvent("download");
await kp.getByRole("button", { name: "Zet in je agenda" }).click();
const ics = await calendar;
assert.equal(ics.suggestedFilename(), "begeleiding-mevr-peeters.ics");
const icsText = await readFile(await ics.path(), "utf8");
assert.ok(icsText.startsWith("BEGIN:VCALENDAR") && icsText.includes("RRULE:FREQ=WEEKLY") && icsText.includes("SUMMARY:Begeleiding J.D. (1A)"), icsText.slice(0, 400));


// 4c. Mevr. Peeters wordt klastitularis van 1A: dan ziet ze ook de begeleiding van de andere leerlingen van 1A
// (K.L. bij Dhr. Janssens), zonder iets te kunnen wijzigen, en hun weekroosters.
assert.equal(await kp.locator("[data-my-class]").count(), 0, "nog geen klastitularis");
await ria.goto(schoolUrl);
await openData(ria);
await ria.getByRole("button", { name: /^Klassen/ }).click();
await ria.getByLabel("Klastitularis van 1A").selectOption({ label: "Mevr. Peeters" });
await ria.getByRole("button", { name: "Wijzigingen bewaren" }).click();
await ria.getByRole("button", { name: /^(Wijzigingen bewaren|Bezig…)$/ }).waitFor({ state: "detached" });
await kp.goto(`${schoolUrl}/begeleiding`);
const myClass = kp.locator("[data-my-class]");
await myClass.getByRole("heading", { name: "Leerlingen van jouw klas (1A)" }).waitFor();
assert.match(await myClass.locator('[data-class-student="K.L."]').innerText(), /Bij Dhr\. Janssens: \w+ \d+(ste|de) lesuur\./);
assert.match(await myClass.locator('[data-class-student="J.D."]').innerText(), /Bij Mevr\. Peeters: \w+ \d+(ste|de) lesuur, \w+ \d+(ste|de) lesuur\./);
assert.match(await myClass.locator('[data-class-student="P.Q."]').innerText(), /Niet op school: vrijdag/);
assert.equal(await myClass.locator('[data-class-student="Sova"]').count(), 1, "een groepje met 1A erbij");
assert.equal(await kp.locator("[data-care-item]").count(), 0, "niets om te wijzigen");
await shot(kp, "begeleiding-3b-klastitularis");
await myClass.getByRole("link", { name: "Weekrooster van K.L. (1A)" }).click();
await kp.locator('[data-student-week="K.L."] [data-care-cell]').first().waitFor();
await kp.goBack();
await myClass.getByRole("link", { name: "Alle weekroosters van 1A", exact: true }).click();
await kp.locator('[data-student-sheet="K.L."]').waitFor();
await kp.locator('[data-student-sheet="J.D."]').waitFor();


// 4b. Waar is wie? Op een lesuur met begeleiding staat Mevr. Peeters bij de klas van de leerling, zonder initialen.
await ria.goto(`${schoolUrl}/begeleiding`);
const [slotDay, slotPeriod] = (await ria.locator('[data-care-item="J.D."] [data-care-slot]').first().getAttribute("data-care-slot")).split("-").map(Number);
let whereDate = null;
for (let i = 0; i < 35 && !whereDate; i++) {
  const d = new Date(Date.now() + i * 86400000);
  if ((d.getDay() + 6) % 7 !== slotDay) continue;
  const iso = d.toISOString().slice(0, 10);
  await kp.goto(`${schoolUrl}/waar?datum=${iso}&lesuur=${slotPeriod + 1}`);
  await kp.getByRole("heading", { name: "Waar is wie?" }).waitFor();
  if ((await kp.locator('[data-where-row="Mevr. Peeters"][data-kind="begeleiding"]').count()) > 0) whereDate = iso;
}
assert.ok(whereDate, "Mevr. Peeters staat op een lesdag in Waar is wie? met begeleiding");
const careRow = kp.locator('[data-where-row="Mevr. Peeters"]');
assert.match(await careRow.innerText(), /Begeleiding van leerlingen\s+1A/);
assert.equal(await kp.locator("[data-where]").getByText("J.D.").count(), 0, "geen initialen in Waar is wie?");
await shot(kp, "begeleiding-3b-waar");
// Bij Mijn dag ziet de klastitularis op die dag wie van 1A er (een tijd) niet in de klas is, ook buiten haar lessen.
await kp.goto(`${schoolUrl}/mijn-dag?datum=${whereDate}`);
const classToday = kp.locator("[data-class-today]");
await classToday.getByRole("heading", { name: "Jouw klas 1A vandaag" }).waitFor();
assert.match(await classToday.locator('[data-class-pupil="J.D."]').innerText(), /Bij Mevr\. Peeters uit de klas: \d+(ste|de)( en \d+(ste|de))? lesuur\./);
await shot(kp, "begeleiding-3c-mijn-dag");
// En bij Mijn week, onder die dag.
await kp.goto(`${schoolUrl}/mijn-dag/week?datum=${whereDate}`);
assert.match(await kp.locator(`[data-week-day="${whereDate}"] [data-week-pupil="J.D."]`).innerText(), /Bij Mevr\. Peeters uit de klas/);
assert.deepEqual(await axeViolations(kp), [], "Mijn week met Uit je klas");
await kp.goto(`${schoolUrl}/mijn-dag?datum=${whereDate}`);
await kp.locator("[data-class-today]").waitFor();
assert.deepEqual(await axeViolations(kp), [], "Mijn dag met Jouw klas vandaag");
await kp.goto(`${schoolUrl}/begeleiding`);
await kp.locator("[data-my-class]").waitFor();
assert.deepEqual(await axeViolations(kp), [], "Begeleiding met Leerlingen van jouw klas");

// 4d. Meldingen zonder initialen: K.L. (1A) krijgt een ander uur en T.U. (1A) gaat op stage. Mevr. Peeters hoort het
// als klastitularis, en ziet de stage bij Jouw stages.
await ria.goto(`${schoolUrl}/begeleiding`);
const kl = ria.locator('[data-care-item="K.L."]');
const klWas = await kl.locator("[data-care-slot]").first().getAttribute("data-care-slot");
await kl.getByRole("button", { name: /^Uur weghalen: / }).first().click();
const klValues = await kl.getByLabel("Uur toevoegen voor K.L.").locator("option").evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
await kl.getByLabel("Uur toevoegen voor K.L.").selectOption(klValues.find((v) => v !== klWas));
await ria.getByRole("button", { name: "Begeleiding bewaren" }).click();
await ria.getByRole("status").getByText("De begeleiding is bewaard.").waitFor();
const ddmm = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10).split("-").reverse().join("/");
await ria.goto(`${schoolUrl}/stages`);
await ria.locator("[data-stage-paste] summary").click();
await ria.getByLabel("Geplakte stages").fill(`Leerling\tKlas\tStageplaats\tGemeente\tVan\tTot\tDagen\tBegeleider\nT.U.\t1A\tGarage Claes\tGent\t${ddmm(14)}\t${ddmm(60)}\tvrijdag\tDhr. Willems`);
await ria.getByRole("button", { name: "Stages toevoegen" }).click();
await ria.locator('[data-stage="T.U."]').waitFor();
await ria.getByRole("button", { name: "Stages bewaren" }).click();
await ria.getByRole("status").getByText("De stages zijn bewaard.").waitFor();
await kp.goto(schoolUrl);
await kp.waitForFunction(() => Number(document.querySelector("[data-notifications]")?.getAttribute("data-notifications")) >= 2, null, { timeout: 60000 });
await kp.locator("[data-notifications]").click();
await kp.waitForURL(/\/meldingen$/);
await kp.locator("[data-notification-list]").waitFor();
const kpSees = await kp.locator("[data-notification]").evaluateAll((items) => items.map((i) => `${i.getAttribute("data-notification")}: ${i.textContent}`));
assert.ok(kpSees.some((t) => t.startsWith("begeleiding:") && t.includes("De begeleiding van een leerling uit 1A verandert.")), kpSees.join(" | "));
assert.ok(kpSees.some((t) => t.startsWith("stage:") && t.includes("Een leerling uit 1A gaat op stage bij Garage Claes in Gent")), kpSees.join(" | "));
assert.ok(kpSees.every((t) => !/K\.L\.|T\.U\./.test(t)), "geen initialen in een melding");
await kp.goto(`${schoolUrl}/stages`);
const myStage = kp.locator('[data-my-stage="T.U."]');
assert.match(await myStage.innerText(), /T\.U\. \(1A\) bij Garage Claes, Gent\s*van .*Begeleider: Dhr\. Willems\./s);
assert.deepEqual(await axeViolations(kp), [], "Stages met Jouw stages");
await myStage.getByRole("link", { name: "Weekrooster van T.U. (1A)" }).click();
await kp.locator('[data-student-week="T.U."]').waitFor();
await shot(kp, "begeleiding-3d-meldingen");

// 5. Mevr. Peeters is afwezig op een dag met begeleiding: bij de vervangingen staat dat die vervalt.
await ria.goto(`${schoolUrl}/vervangingen`);
const planner = ria.locator("[data-substitutions]");
let date = "";
for (let i = 0; i < 6; i++) {
  date = await planner.getAttribute("data-date");
  await ria.getByLabel("Afwezige leerkracht toevoegen").selectOption({ label: "Mevr. Peeters" });
  await ria.locator('[data-absent="Mevr. Peeters"]').waitFor();
  if ((await ria.locator("[data-cancelled-care]").count()) > 0) break;
  await ria.getByRole("button", { name: "Mevr. Peeters is toch aanwezig" }).click();
  await ria.getByRole("link", { name: "Volgende lesdag" }).click();
  await ria.locator(`[data-substitutions]:not([data-date="${date}"])`).waitFor();
}
const cancelled = ria.locator('[data-cancelled-care-item="J.D."]');
assert.equal(await cancelled.count(), 1, "J.D. heeft op een van de komende lesdagen begeleiding bij Mevr. Peeters");
await cancelled.getByText(/J\.D\. uit 1A bij Mevr\. Peeters \(begeleider afwezig\)/).waitFor();
await shot(ria, "begeleiding-4-vervalt");

await browser.close();
console.log(`Begeleiding: 3 uren ingepland; J.D. op ${jdSlots.length} dagen zonder Wiskunde; Mevr. Peeters ziet alleen haar eigen leerling.`);
