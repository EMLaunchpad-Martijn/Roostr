// End-to-end controle van vervangingen: een leerkracht is afwezig, de roostermaker regelt
// haar lessen (voorstel, les valt weg, opmerking), bewaart, en de leerkracht ziet het zelf.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/vervangingen.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { downloadWorkbook, openData } from "./lib.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const owner = { name: "Ria Roostermaker", email: `ria-vv-${stamp}@example.com`, password: "geheim-wachtwoord-1" };
// Dezelfde familienaam als "Mevr. Peeters" uit de demoschool: wordt vanzelf gekoppeld.
const katrien = { name: "Katrien Peeters", email: `katrien-vv-${stamp}@example.com`, password: "geheim-wachtwoord-2" };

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

// 1. Ria maakt een school met de demogegevens. Zonder gepubliceerd rooster valt er niets te vervangen.
const ria = await signUp(owner);
await ria.getByLabel("Naam van de school").fill("Sint-Jozefscollege");
await ria.getByLabel(/Begin met de gegevens van de demoschool/).check();
await ria.getByRole("button", { name: "School aanmaken" }).click();
await ria.waitForURL(/\/scholen\/[^/]+$/);
const schoolUrl = ria.url();
await ria.getByRole("link", { name: "Vervangingen", exact: true }).click();
await ria.waitForURL(/\/vervangingen/);
await ria.locator("[data-no-published]").getByText("Er is nog geen gepubliceerd rooster.").waitFor();

await ria.goto(schoolUrl);
await ria.getByRole("button", { name: "Rooster maken" }).click();
await ria.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 60_000 });
await ria.getByRole("button", { name: "Bewaren" }).click();
await ria.getByRole("button", { name: "Publiceren" }).click();
await ria.getByText("Gepubliceerd", { exact: true }).waitFor();

// 2. Katrien krijgt een account en is gekoppeld aan Mevr. Peeters.
await ria.goto(`${schoolUrl}/team`);
await ria.getByLabel("E-mailadres").fill(katrien.email);
await ria.getByRole("button", { name: "Uitnodiging maken" }).click();
const invite = await ria.locator("li, tr", { hasText: katrien.email }).last().locator("code").innerText();
const kp = await signUp(katrien, new URL(invite).pathname);
await kp.getByRole("button", { name: "Uitnodiging aanvaarden" }).click();
await kp.waitForURL(/\/scholen\/[^/]+$/);
await kp.getByRole("button", { name: "Mijn rooster", pressed: true }).waitFor();
assert.equal(await kp.locator("[data-my-substitutions]").getAttribute("data-my-substitutions"), "0");

// 3. Ria meldt Mevr. Peeters afwezig op de eerste lesdag waarop zij les heeft.
await ria.goto(`${schoolUrl}/vervangingen`);
const planner = ria.locator("[data-substitutions]");
await planner.waitFor();
let date = "";
for (let i = 0; i < 6; i++) {
  date = await planner.getAttribute("data-date");
  await ria.getByLabel("Afwezige leerkracht toevoegen").selectOption({ label: "Mevr. Peeters" });
  await ria.locator('[data-absent="Mevr. Peeters"]').waitFor();
  if ((await ria.locator("[data-affected]").count()) > 0) break;
  await ria.getByRole("button", { name: "Mevr. Peeters is toch aanwezig" }).click();
  await ria.getByRole("link", { name: "Volgende lesdag" }).click();
  await ria.waitForURL((url) => url.searchParams.get("datum") !== date);
  await ria.locator(`[data-substitutions]:not([data-date="${date}"])`).waitFor();
}
const rows = ria.locator("[data-affected]");
const count = await rows.count();
assert.ok(count > 0, "Mevr. Peeters heeft les op een van de komende lesdagen");
const classOfRow = async (i) => (await rows.nth(i).locator("td").nth(1).innerText()).trim();
const affectedClasses = [];
for (let i = 0; i < count; i++) affectedClasses.push(await classOfRow(i));
await ria.locator(`[data-open-count="${count}"]`).waitFor();
// De lijst van vervangers legt uit waarom iemand past.
await rows.first().getByLabel(/^Wat gebeurt er met /).selectOption("vervanger");
const options = await rows.first().locator("[data-substitute] option").allInnerTexts();
assert.ok(options.length > 1, "er zijn kandidaten");
assert.ok(options.some((o) => /: .*(springuur|op school|geen les|kent de klas|geeft dit vak)/.test(o)), `uitleg bij de kandidaten: ${options.join(" | ")}`);
assert.ok(!options.some((o) => o.startsWith("Mevr. Peeters")), "wie afwezig is, kan niet vervangen");
await rows.first().getByLabel(/^Wat gebeurt er met /).selectOption("");

// 4. Voorstellen invullen: elk lesuur krijgt iemand, zonder botsingen.
await ria.getByRole("button", { name: "Vul de beste vervangers in" }).click();
await ria.locator('[data-open-count="0"]').getByText("Alles is geregeld.").waitFor();
assert.equal(await ria.locator('[data-decided="vervanger"]').count(), count);
assert.equal(await ria.locator("[data-substitution-clash]").count(), 0);
// Het eerste lesuur valt toch weg, met een opmerking.
await rows.first().getByLabel(/^Wat gebeurt er met /).selectOption("vervalt");
await rows.first().getByLabel(/^Opmerking bij /).fill("Taak in de map");
await ria.getByLabel(/^Opmerking bij de afwezigheid/).fill("Nascholing");
await ria.getByText("Nog niet bewaard.").waitFor();
await shot(ria, "vervangingen-1-plannen");
await ria.getByRole("button", { name: "Vervangingen bewaren" }).click();
await ria.getByRole("status").getByText("De vervangingen zijn bewaard.").waitFor();

// Het overzicht van de lesuitval voor de directie: die dag, zonder wie afwezig was.
const lossPage = await ria.context().newPage();
await lossPage.goto(`${schoolUrl}/vervangingen/overzicht?van=${date}&tot=${date}`);
await lossPage.locator("[data-lesson-loss]").waitFor();
const summary = lossPage.locator("[data-loss-summary]");
assert.equal(Number(await summary.getAttribute("data-affected")), count, "elk lesuur van Mevr. Peeters");
assert.equal(Number(await summary.getAttribute("data-lost")), 1, "het eerste lesuur viel weg, de rest kreeg een vervanger");
assert.equal(await lossPage.locator('[data-loss-table="klas"] [data-loss-row]').count() > 0, true);
assert.equal(await lossPage.getByText("Mevr. Peeters").count(), 0, "niet wie afwezig was");
assert.equal(await lossPage.getByText("Nascholing").count(), 0);
await shot(lossPage, "vervangingen-lesuitval");
await lossPage.close();

// Het scherm in de leraarskamer: een geheime link, zonder aanmelden, zonder opmerkingen.
await ria.locator("[data-screen-link]").getByText("Scherm in de leraarskamer").click();
await ria.getByRole("button", { name: "Link maken" }).click();
await ria.getByRole("status").getByText("De link is klaar.").waitFor();
const screenUrl = await ria.getByLabel("Link voor het scherm").inputValue();
assert.match(screenUrl, /\/scherm\/[A-Za-z0-9_-]{32}$/);
const screen = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
await screen.goto(`${screenUrl}?datum=${date}`);
const screenDay = screen.locator(`[data-screen-day="${date}"]`);
await screenDay.locator("[data-screen-absent]").getByText("Afwezig: Mevr. Peeters").waitFor();
assert.equal(await screenDay.locator("[data-screen-row]").count(), count);
assert.equal(await screenDay.locator('[data-screen-row="vervalt"]').count(), 1);
assert.equal(await screenDay.locator('[data-screen-row="vervanger"]').count(), count - 1);
const screenText = await screen.locator("[data-screen]").innerText();
assert.ok(!screenText.includes("Taak in de map") && !screenText.includes("Nascholing"), "geen opmerkingen op het scherm");
assert.equal(await screen.locator('meta[name="robots"]').getAttribute("content"), "noindex, nofollow");
await shot(screen, "vervangingen-scherm");
// Een nieuwe link maken: de oude werkt niet meer; uitzetten: geen enkele link werkt.
await ria.getByRole("button", { name: "Nieuwe link maken" }).click();
await ria.getByRole("status").getByText("Er is een nieuwe link. De vorige werkt niet meer.").waitFor();
// (Met streaming blijft de statuscode 200; de pagina zegt wel dat ze niet bestaat.)
const gone = async (url) => {
  await screen.goto(url);
  await screen.getByRole("heading", { name: "Deze pagina is niet gevonden" }).waitFor();
  assert.equal(await screen.locator("[data-screen]").count(), 0);
};
await gone(screenUrl);
const newUrl = await ria.getByLabel("Link voor het scherm").inputValue();
await screen.goto(newUrl);
await screen.locator("[data-screen]").waitFor();
await ria.getByRole("button", { name: "Link uitzetten" }).click();
await ria.getByRole("status").getByText("De link werkt niet meer.").waitFor();
await gone(newUrl);
await screen.context().close();

// Na herladen staat alles er nog.
await ria.reload();
await ria.locator('[data-absent="Mevr. Peeters"]').waitFor();
assert.equal(await ria.getByLabel(/^Opmerking bij de afwezigheid/).inputValue(), "Nascholing");
assert.equal(await ria.locator('[data-decided="vervalt"]').count(), 1);
assert.equal(await ria.locator('[data-decided="vervanger"]').count(), count - 1);
assert.equal(await rows.first().getByLabel(/^Opmerking bij /).inputValue(), "Taak in de map");

// Wie nam dit schooljaar al iets over: samen even veel lessen als er vervangers gekozen zijn.
const tally = ria.locator("[data-tally]");
// Een klik vlak na het laden kan verloren gaan terwijl de pagina nog hydrateert: klik tot het open staat.
for (let i = 0; i < 5 && !(await tally.evaluate((d) => d.open)); i++) {
  await tally.getByText("Wie nam dit schooljaar al iets over?").click();
  await ria.waitForTimeout(300);
}
const tallyRows = tally.locator("[data-tally-row]");
await tallyRows.first().waitFor();
let taken = 0;
for (const row of await tallyRows.all()) taken += Number(await row.locator("td").nth(1).innerText());
assert.equal(taken, count - 1, "de les die wegvalt, telt niet");
assert.equal(await tally.getByText("Mevr. Peeters").count(), 0, "wie afwezig is, staat er niet");
await shot(ria, "vervangingen-1b-telling");

// Als Excel-werkmap: elk lesuur met wat er gebeurt, en de afwezigen met hun opmerking.
const subsBook = await downloadWorkbook(ria, ria.getByRole("button", { name: "Naar Excel" }));
assert.match(subsBook.name, new RegExp(`-vervangingen-${date}\\.xlsx$`));
assert.deepEqual(subsBook.sheets, ["Vervangingen", "Afwezig"]);
assert.ok(subsBook.text.includes("Les valt weg") && subsBook.text.includes("Taak in de map") && subsBook.text.includes("Nascholing"), subsBook.text.slice(0, 400));
// Afdrukken: alleen de lijst, zonder knoppen en keuzelijsten.
await ria.emulateMedia({ media: "print" });
await rows.first().locator("[data-summary]").getByText("Les valt weg").waitFor();
assert.equal(await ria.getByRole("button", { name: "Vervangingen bewaren" }).isVisible(), false);
await shot(ria, "vervangingen-2-afdruk");
await ria.emulateMedia({ media: "screen" });

// 5. Katrien ziet haar lessen bij "Mijn vervangingen" en kan zelf niets wijzigen.
await kp.reload();
const mineCount = Number(await kp.locator("[data-my-substitutions]").getAttribute("data-my-substitutions"));
assert.equal(mineCount, count, "elk lesuur dat wegvalt of overgenomen wordt, telt");
await kp.getByRole("link", { name: `Mijn vervangingen (${count})` }).click();
await kp.waitForURL(/\/vervangingen/);
const mine = kp.locator("[data-mine]");
await mine.getByRole("heading", { name: "Voor jou, de komende twee weken" }).waitFor();
assert.equal(await mine.locator('[data-mine-item="afwezig"]').count(), count);
await mine.getByText(/valt weg\./).first().waitFor();
await mine.getByText("(Taak in de map)").waitFor();
await mine.getByRole("link").first().click();
await kp.locator(`[data-substitutions][data-date="${date}"]`).waitFor();
await kp.locator('[data-absent="Mevr. Peeters"]').getByText("de hele dag: Nascholing").waitFor();
assert.equal(await kp.getByLabel("Afwezige leerkracht toevoegen").count(), 0, "een leerkracht plant geen vervangingen");
assert.equal(await kp.getByRole("button", { name: "Vervangingen bewaren" }).count(), 0);
assert.equal(await kp.locator("[data-summary]").count(), count);
await shot(kp, "vervangingen-3-leerkracht");

// 5b. Lessen verschuiven: vallen al haar lessen weg, dan kan het eerste of laatste lesuur van een klas
// naar een uur dat midden op de dag wegvalt. Of dat kan, hangt af van het berekende rooster.
for (let i = 0; i < count; i++) await rows.nth(i).getByLabel(/^Wat gebeurt er met /).selectOption("vervalt");
const moveOption = ria.locator("[data-move-option]").first();
if ((await moveOption.count()) > 0) {
  const moveLabel = await moveOption.getAttribute("data-move-option");
  assert.match(await moveOption.innerText(), /(is dan na het \d+(ste|de) lesuur klaar|begint dan pas het \d+(ste|de) lesuur)/);
  await moveOption.getByRole("button", { name: /^Verschuiven/ }).click();
  const moved = ria.locator(`[data-move="${moveLabel}"]`);
  await moved.waitFor();
  await ria.getByRole("button", { name: "Vervangingen bewaren" }).click();
  await ria.getByRole("status").getByText("De vervangingen zijn bewaard.").waitFor();
  await shot(ria, "vervangingen-1b-verschuiven");
  await ria.reload();
  await moved.waitFor();
  // Terugzetten: de les staat weer op haar gewone uur.
  await moved.getByRole("button", { name: "Terugzetten" }).click();
  await moved.waitFor({ state: "detached" });
  await ria.getByRole("button", { name: "Vervangingen bewaren" }).click();
  await ria.getByRole("status").getByText("De vervangingen zijn bewaard.").waitFor();
} else {
  console.log("Geen les om te verschuiven op deze dag (hangt af van het berekende rooster).");
}

// 6. Afwezigheid weghalen en bewaren: de dag is weer leeg.
await ria.getByRole("button", { name: "Mevr. Peeters is toch aanwezig" }).click();
await ria.getByRole("button", { name: "Vervangingen bewaren" }).click();
await ria.getByRole("status").getByText("De vervangingen zijn bewaard.").waitFor();
await kp.reload();
await kp.locator("[data-mine]").getByText("Er verandert niets aan jouw lessen.").waitFor();

// 6b. Een lokaal is die dag niet beschikbaar (zonder afwezigen): elke les die er staat, krijgt een vrij lokaal.
const closed = ria.locator("[data-room-closed]").or(ria.getByRole("heading", { name: "Lokaal niet beschikbaar" }));
await closed.first().waitFor();
const roomSelect = ria.getByLabel("Welk lokaal is vandaag niet beschikbaar?");
const roomChoice = (await roomSelect.locator("option").allInnerTexts()).find((t) => t !== "Kies een lokaal…");
await roomSelect.selectOption({ label: roomChoice });
const changeRows = ria.locator("[data-room-change]");
await changeRows.first().waitFor();
const changeCount = await changeRows.count();
await ria.locator("[data-room-fill]").click();
await ria.locator("[data-move]").first().waitFor();
const movedRooms = await ria.locator("[data-move]").evaluateAll((items) => items.map((i) => i.getAttribute("data-move")));
assert.ok(movedRooms.length > 0 && movedRooms.length <= changeCount, `lokaalwissels: ${movedRooms.join(" | ")}`);
assert.ok(movedRooms.every((t) => /, \d+(ste|de) lesuur \([^)]*\): in /.test(t)), movedRooms.join(" | "));
await ria.getByRole("button", { name: "Vervangingen bewaren" }).click();
await ria.getByRole("status").getByText("De vervangingen zijn bewaard.").waitFor();
await ria.reload();
assert.equal(await ria.locator("[data-move]").count(), movedRooms.length, "bewaard, ook zonder afwezigen");
// Terugzetten: de dag is weer leeg.
while ((await ria.locator("[data-move]").count()) > 0) await ria.locator("[data-move]").first().getByRole("button", { name: "Terugzetten" }).click();
await ria.getByRole("button", { name: "Vervangingen bewaren" }).click();
await ria.getByRole("status").getByText("De vervangingen zijn bewaard.").waitFor();

// 7. De klas van het eerste lesuur gaat die dag op uitstap (Gegevens, Dagindeling, alleen voor die klas):
// haar les valt dan weg en hoeft niet vervangen te worden.
const away = affectedClasses[0];
await ria.goto(schoolUrl);
await openData(ria);
await ria.getByRole("button", { name: "Dagindeling" }).click();
const holidays = ria.locator("[data-holidays]");
await holidays.getByRole("button", { name: "Vrije dag toevoegen" }).click();
const trip = holidays.locator("[data-holiday]").last();
await trip.getByLabel(/^Naam van vrije periode/).fill("Uitstap");
await trip.getByLabel("Eerste dag van Uitstap").fill(date);
await trip.getByLabel("Laatste dag van Uitstap").fill(date);
await trip.getByRole("button", { name: "Voor wie Uitstap geldt: de hele school" }).click();
await trip.getByRole("checkbox", { name: away, exact: true }).check();
await trip.getByRole("button", { name: "Klaar" }).click();
await trip.getByRole("button", { name: `Voor wie Uitstap geldt: ${away}` }).waitFor();
await shot(ria, "vervangingen-4-uitstap");
await ria.getByRole("button", { name: "Wijzigingen bewaren" }).click();
await ria.getByRole("button", { name: /^(Wijzigingen bewaren|Bezig…)$/ }).waitFor({ state: "detached" });
await ria.goto(`${schoolUrl}/vervangingen?datum=${date}`);
await ria.getByLabel("Afwezige leerkracht toevoegen").selectOption({ label: "Mevr. Peeters" });
await ria.locator('[data-absent="Mevr. Peeters"]').waitFor();
const left = affectedClasses.filter((c) => c !== away).length;
assert.equal(await rows.count(), left, `de lessen van ${away} vallen weg door de uitstap`);
for (let i = 0; i < left; i++) assert.notEqual(await classOfRow(i), away);

// 8. Meerdere dagen: Dhr. Janssens is ook de twee lesdagen erna afwezig.
await ria.getByLabel("Afwezige leerkracht toevoegen").selectOption({ label: "Dhr. Janssens" });
const janssens = ria.locator('[data-absent="Dhr. Janssens"]');
await janssens.getByLabel(/^Opmerking bij de afwezigheid/).fill("Nascholing");
await janssens.getByRole("button", { name: "Meerdere dagen" }).click();
const next1 = await ria.getByRole("link", { name: "Volgende lesdag" }).getAttribute("href");
const day1 = new URL(next1, schoolUrl).searchParams.get("datum");
// Twee lesdagen verder: de lesdag na day1 (weekend overgeslagen).
const plusDays = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
let day2 = plusDays(day1, 1);
while ([0, 6].includes(new Date(`${day2}T12:00:00Z`).getUTCDay())) day2 = plusDays(day2, 1);
await janssens.getByLabel("Dhr. Janssens afwezig tot en met").fill(day2);
await janssens.getByRole("button", { name: "Ook die dagen afwezig melden" }).click();
await ria.getByRole("status").getByText(/^Dhr\. Janssens staat ook afwezig op 2 lesdagen, tot en met /).waitFor();
await ria.goto(`${schoolUrl}/vervangingen?datum=${day2}`);
await ria.locator('[data-absent="Dhr. Janssens"]').waitFor();
assert.equal(await ria.getByLabel(/^Opmerking bij de afwezigheid van Dhr\. Janssens/).inputValue(), "Nascholing");
// De week in één oogopslag: elke lesdag met het aantal afwezigen, de gekozen dag gemarkeerd.
const strip = ria.getByRole("navigation", { name: "Deze week" });
assert.equal(await strip.getByRole("link").count(), 5);
await strip.locator(`[data-week-day="${day2}"][aria-current="date"]`).getByText("1 afwezig").waitFor();
await shot(ria, "vervangingen-4-week");

// 9. De hele week in één keer aanvullen: elke open les krijgt het beste voorstel en wordt meteen bewaard.
const fill = ria.locator("[data-fill-week]");
await fill.waitFor();
await fill.getByRole("button").click();
const filledText = await ria.getByRole("status").or(ria.getByRole("alert")).filter({ hasText: /ingevuld en bewaard op \d+ dag/ }).innerText();
await ria.reload();
await strip.waitFor();
const stillOpen = (await strip.getByRole("link").evaluateAll((links) => links.map((l) => Number(l.getAttribute("data-week-open"))))).reduce((a, b) => a + b, 0);
if (filledText.includes("Nog ")) assert.ok(stillOpen > 0, filledText);
else assert.equal(stillOpen, 0, `${filledText} maar nog ${stillOpen} open in de week`);
if (!filledText.includes("Nog ")) assert.equal(await ria.locator('[data-affected][data-decided=""]').count(), 0, "elke les van deze dag heeft een beslissing");

// 10. Interim: vanaf de eerste lesdag neemt een collega alles van Dhr. Janssens over, tot en met day2.
await ria.goto(`${schoolUrl}/vervangingen?datum=${day1}`);
const jan1 = ria.locator('[data-absent="Dhr. Janssens"]');
await jan1.getByRole("button", { name: "Meerdere dagen of interim" }).click();
await jan1.getByLabel("Dhr. Janssens afwezig tot en met").fill(day2);
// Kies als interim iemand die op elk lesuur van Dhr. Janssens vrij is (die staat bij elke les als kandidaat).
const janRows = ria.locator("[data-affected]");
const perRow = await janRows.evaluateAll((rows) => rows.map((r) => [...r.querySelectorAll("option")].map((o) => o.textContent)));
const choices = await jan1.getByLabel("Interim voor Dhr. Janssens").evaluate((s) => [...s.options].slice(1).map((o) => o.textContent));
const everywhere = choices.filter((c) => perRow.every((opts) => opts.includes(c)));
await jan1.getByLabel("Interim voor Dhr. Janssens").selectOption(everywhere.length > 0 ? { label: everywhere[0] } : { index: 1 });
const interimName = await jan1.getByLabel("Interim voor Dhr. Janssens").evaluate((s) => s.selectedOptions[0].textContent);
await jan1.getByRole("button", { name: "Interim inplannen" }).click();
await ria.getByRole("status").getByText(`${interimName} is interim voor Dhr. Janssens tot en met`, { exact: false }).waitFor();
await jan1.locator(`[data-interim="${interimName}"]`).waitFor();
// De lessen van Dhr. Janssens gaan naar de interim, ook waar al een collega als vervanger stond.
const byInterim = await ria
  .locator("[data-affected] select")
  .evaluateAll((els, n) => els.filter((e) => e.selectedOptions[0]?.textContent === n).length, interimName);
if (everywhere.length > 0) assert.equal(byInterim, perRow.length, `${interimName} neemt ${byInterim} van de ${perRow.length} lessen over`);
else assert.ok(byInterim >= 1, `${interimName} neemt ${byInterim} lessen over`);
await ria.getByRole("button", { name: "Vervangingen bewaren" }).click();
await ria.getByRole("status").getByText("De vervangingen zijn bewaard.").waitFor();
await shot(ria, "vervangingen-5-interim");
await ria.goto(`${schoolUrl}/vervangingen?datum=${day2}`);
await ria.locator(`[data-absent="Dhr. Janssens"] [data-interim="${interimName}"]`).waitFor();
// Terug vanaf day1: ook op day2 staat Dhr. Janssens niet meer afwezig.
await ria.goto(`${schoolUrl}/vervangingen?datum=${day1}`);
await jan1.getByRole("button", { name: "Terug vanaf deze dag" }).click();
await ria.getByRole("status").getByText("Dhr. Janssens staat niet meer afwezig, ook niet op 1 latere lesdag.", { exact: false }).waitFor();
await jan1.waitFor({ state: "detached" });
await ria.getByRole("button", { name: "Vervangingen bewaren" }).click();
await ria.getByRole("status").getByText("De vervangingen zijn bewaard.").waitFor();
await ria.goto(`${schoolUrl}/vervangingen?datum=${day2}`);
await strip.waitFor();
assert.equal(await ria.locator('[data-absent="Dhr. Janssens"]').count(), 0, "Dhr. Janssens is terug");

await browser.close();
console.log(`Vervangingen: ${count} lesuren van Mevr. Peeters geregeld op ${date}; met ${away} op uitstap nog ${left}. Week aanvullen: ${filledText}`);
