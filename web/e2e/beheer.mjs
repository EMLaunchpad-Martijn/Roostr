// End-to-end controle van het beheer van een school en een account: de school hernoemen,
// verlaten en verwijderen, naam en wachtwoord wijzigen, en een account verwijderen (dat
// niet kan zolang je de enige beheerder bent van een school met collega's).
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/beheer.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

import { chooseLogo, openData } from "./lib.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const owner = { name: "Bea Beheerder", email: `bea-${stamp}@example.com`, password: "geheim-wachtwoord-1" };
const teacher = { name: "Leo Leerkracht", email: `leo-${stamp}@example.com`, password: "geheim-wachtwoord-2" };
const newPassword = "nog-geheimer-wachtwoord-3";

const browser = await chromium.launch();
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });

async function signUp(person, next = "/scholen") {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: shots ? 2 : 1 });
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
const createSchool = async (page, name) => {
  await page.goto(`${base}/scholen`);
  await page.getByLabel("Naam van de school").fill(name);
  await page.getByLabel(/Begin met de gegevens van de demoschool/).check();
  await page.getByRole("button", { name: "School aanmaken" }).click();
  await page.waitForURL(/\/scholen\/[^/]+$/);
  return page.url();
};
const section = (page, title) => page.locator("section", { has: page.getByRole("heading", { name: title, exact: true }) });


// 1. Bea maakt een school en geeft ze op de teampagina een andere naam.
const bea = await signUp(owner);
const schoolUrl = await createSchool(bea, "Proefschool Beheer");
await bea.goto(`${schoolUrl}/team`);
const school = section(bea, "Deze school");
await school.getByLabel("Naam van de school").fill("Atheneum Beheer");
await school.getByRole("button", { name: "Naam bewaren" }).click();
await school.getByText("De naam is aangepast.").waitFor();
await bea.getByRole("banner").getByText("Atheneum Beheer", { exact: true }).waitFor();
// Als enige lid kan ze de school niet verlaten, alleen verwijderen.
assert.equal(await school.getByRole("button", { name: "Deze school verlaten" }).count(), 0);
await shot(bea, "beheer-1-school");

// 1b. Bea geeft de school een logo. De browser verkleint het tot 480 bij 160 pixels.
const logo = section(bea, "Logo van de school");
await logo.getByText("Nog geen logo").waitFor();
await chooseLogo(bea);
await logo.getByRole("button", { name: "Logo bewaren" }).click();
await logo.getByRole("status").getByText("Het logo is bewaard.").waitFor();
await bea.reload();
const savedLogo = section(bea, "Logo van de school").locator('[data-logo-preview="bewaard"] img');
await savedLogo.waitFor();
assert.deepEqual(await savedLogo.evaluate((img) => [img.naturalWidth, img.naturalHeight]), [480, 160]);
await shot(bea, "beheer-1b-logo");
// Het logo staat bij Mijn scholen (op het digibord en het deurbordje: zie dagplanning.mjs).
await bea.goto(`${base}/scholen`);
await bea.getByRole("link", { name: /Atheneum Beheer/ }).locator("[data-school-logo]").waitFor();
await bea.goto(`${schoolUrl}/team`);

// 2. Leo komt erbij als leerkracht. Hij kan de school verlaten, niet hernoemen of verwijderen.
await bea.getByLabel("E-mailadres").fill(teacher.email);
await bea.getByRole("button", { name: "Uitnodiging maken" }).click();
const link = await bea.locator("code").first().innerText();
const leo = await signUp(teacher, new URL(link).pathname);
await leo.getByRole("button", { name: "Uitnodiging aanvaarden" }).click();
await leo.waitForURL(/\/scholen\/[^/]+$/);
await leo.goto(`${schoolUrl}/team`);
const leoSchool = section(leo, "Deze school");
await leoSchool.getByRole("button", { name: "Deze school verlaten" }).waitFor();
assert.equal(await leoSchool.getByRole("button", { name: "School verwijderen" }).count(), 0);
assert.equal(await leoSchool.getByLabel("Naam van de school").count(), 0);
// Alleen een beheerder kiest het logo.
assert.equal(await section(leo, "Logo van de school").count(), 0);

// 2a. Bea haalt Stages en Examens uit de bovenbalk, voor iedereen. Wie de pagina opent, ziet ze toch staan.
const pages = section(bea, "Onderdelen in de bovenbalk");
await pages.getByRole("checkbox", { name: "Stages", exact: true }).uncheck();
await pages.getByRole("checkbox", { name: "Examens", exact: true }).uncheck();
await pages.getByRole("button", { name: "Bovenbalk bewaren" }).click();
await pages.getByRole("status").getByText(/^Bewaard\./).waitFor();
const schoolNav = (page) => page.getByRole("navigation", { name: "School" });
await bea.reload();
await schoolNav(bea).getByRole("link", { name: "Rooster", exact: true }).waitFor();
assert.equal(await schoolNav(bea).getByRole("link", { name: "Stages", exact: true }).count(), 0);
assert.equal(await section(bea, "Onderdelen in de bovenbalk").getByRole("checkbox", { name: "Stages", exact: true }).isChecked(), false, "de keuze blijft bewaard");
await leo.goto(schoolUrl);
await schoolNav(leo).getByRole("link", { name: "Mijn dag", exact: true }).waitFor();
assert.equal(await schoolNav(leo).getByRole("link", { name: "Examens", exact: true }).count(), 0);
assert.equal(await schoolNav(leo).getByRole("link", { name: "Stages", exact: true }).count(), 0);
await leo.goto(`${schoolUrl}/stages`);
await schoolNav(leo).getByRole("link", { name: "Stages", exact: true }).waitFor();
assert.equal(await schoolNav(leo).getByRole("link", { name: "Examens", exact: true }).count(), 0);
await leo.goto(`${schoolUrl}/team`);
assert.equal(await section(leo, "Onderdelen in de bovenbalk").count(), 0, "alleen een beheerder kiest de bovenbalk");
await shot(bea, "beheer-2a-bovenbalk");

// 2b. Bea haalt het logo weer weg.
await bea.goto(`${schoolUrl}/team`);
const beaLogo = section(bea, "Logo van de school");
await beaLogo.getByRole("button", { name: "Logo weghalen" }).click();
await beaLogo.getByRole("status").getByText("Het logo is weggehaald.").waitFor();
await beaLogo.getByText("Nog geen logo").waitFor();
await bea.goto(`${base}/scholen`);
await bea.getByRole("link", { name: /Atheneum Beheer/ }).waitFor();
assert.equal(await bea.locator("[data-school-logo]").count(), 0);

// 3. Mijn account: naam wijzigen, en het wachtwoord (met het juiste huidige wachtwoord).
await bea.getByRole("banner").getByRole("link", { name: owner.name }).click();
await bea.waitForURL(/\/account$/);
const details = section(bea, "Je gegevens");
await details.getByText(owner.email).waitFor();
await details.getByLabel("Naam").fill("Bea De Beheerder");
await details.getByRole("button", { name: "Naam bewaren" }).click();
await details.getByText("Je naam is aangepast.").waitFor();
await bea.getByRole("banner").getByRole("link", { name: "Bea De Beheerder" }).waitFor();
// Bea is ook op een tweede toestel aangemeld.
const other = await (await browser.newContext()).newPage();
await other.goto(`${base}/login?next=/account`);
await other.getByLabel("E-mailadres").fill(owner.email);
await other.getByLabel("Wachtwoord").fill(owner.password);
await other.getByRole("button", { name: "Aanmelden", exact: true }).click();
await other.waitForURL(/\/account$/);
const password = section(bea, "Wachtwoord");
await password.getByLabel("Huidig wachtwoord").fill("helemaal-fout");
await password.getByLabel("Nieuw wachtwoord").fill(newPassword);
await password.getByRole("button", { name: "Wachtwoord wijzigen" }).click();
await password.getByText("Dat wachtwoord klopt niet.").waitFor();
await password.getByLabel("Huidig wachtwoord").fill(owner.password);
await password.getByLabel("Nieuw wachtwoord").fill(newPassword);
await password.getByRole("button", { name: "Wachtwoord wijzigen" }).click();
await password.getByText("Je wachtwoord is aangepast. Op andere toestellen ben je afgemeld.").waitFor();
// Op dit toestel werkt ze gewoon verder; het tweede toestel is afgemeld.
await bea.reload();
await section(bea, "Je gegevens").getByText(owner.email).waitFor();
await other.goto(`${base}/account`);
await other.waitForURL(/\/login\?next=/);
await other.close();

// 4. Haar account verwijderen kan niet: ze is de enige beheerder van een school met een collega.
const removal = section(bea, "Account verwijderen");
await removal.getByText(/Je bent de enige beheerder van Atheneum Beheer\. Maak eerst een collega beheerder/).waitFor();
assert.equal(await removal.getByRole("button", { name: "Account verwijderen" }).count(), 0);
await shot(bea, "beheer-2-account");
// Ook rechtstreeks bij de aanmelddienst lukt het niet.
const direct = await bea.request.post(`${base}/api/auth/delete-user`, { data: { password: newPassword } });
assert.ok(direct.status() >= 400, `account verwijderd als enige beheerder (${direct.status()})`);
await bea.reload();
await section(bea, "Je gegevens").getByText(owner.email).waitFor();

// 4b. Bea maakt een kopie voor volgend schooljaar, met het team. Leo ziet beide scholen; de kopie heeft dezelfde
// lesopdrachten en de schoolvakanties van het nieuwe jaar. Daarna verwijdert ze de kopie weer.
await bea.goto(`${schoolUrl}/team`);
const nextYear = bea.locator("[data-next-year]");
const copyName = await nextYear.getByLabel("Naam van de kopie").inputValue();
assert.match(copyName, /^Atheneum Beheer 20\d\d-20\d\d$/);
await nextYear.getByRole("button", { name: "Kopie maken" }).click();
await bea.waitForURL((url) => /\/scholen\/[^/]+$/.test(url.pathname) && url.href !== schoolUrl);
const copyUrl = bea.url();
await bea.getByRole("banner").getByText(copyName, { exact: true }).waitFor();
await openData(bea);
const lessonsTab = async (page) => (await page.getByRole("button", { name: /^Lesopdrachten/ }).innerText()).trim();
const copiedLessons = await lessonsTab(bea);
await bea.getByRole("button", { name: "Dagindeling", exact: true }).click();
// De vakanties van het nieuwe schooljaar: de kerstvakantie begint in december van het beginjaar.
const startYear = copyName.match(/(20\d\d)-20\d\d$/)[1];
const christmas = bea.locator("[data-holiday]", { has: bea.locator('input[value="Kerstvakantie"]') });
assert.match(await christmas.locator("input[type=date]").first().inputValue(), new RegExp(`^${startYear}-12-`));
await leo.goto(`${base}/scholen`);
await leo.getByRole("link", { name: new RegExp(copyName) }).getByText("Leerkracht").waitFor();
await leo.getByRole("link", { name: /^Atheneum Beheer\s*Leerkracht$/ }).waitFor();
await bea.goto(schoolUrl);
await openData(bea);
assert.equal(await lessonsTab(bea), copiedLessons, "de kopie heeft dezelfde lesopdrachten");
await bea.goto(`${copyUrl}/team`);
await section(bea, "Deze school").getByRole("button", { name: "School verwijderen" }).click();
await bea.locator("[data-delete-school]").getByLabel("Typ de naam van de school om te bevestigen").fill(copyName);
await bea.locator("[data-delete-school]").getByRole("button", { name: "School definitief verwijderen" }).click();
await bea.waitForURL(/\/scholen$/);
await bea.getByRole("link", { name: /^Atheneum Beheer/ }).waitFor();
assert.equal(await bea.getByRole("link", { name: new RegExp(copyName) }).count(), 0);
await bea.goto(`${base}/account`);
await leo.goto(`${schoolUrl}/team`);

// 5. Leo verlaat de school: hij ziet ze niet meer.
await leoSchool.getByRole("button", { name: "Deze school verlaten" }).click();
await leo.waitForURL(/\/scholen$/);
await leo.getByText("Je werkt nog aan geen enkele school mee.").waitFor();
await leo.goto(schoolUrl);
await leo.getByText(/404|niet gevonden|not be found/i).first().waitFor();

// 6. Bea verwijdert de school: eerst met een verkeerde naam, dan met de juiste.
await bea.goto(`${schoolUrl}/team`);
await school.getByRole("button", { name: "School verwijderen" }).click();
const form = bea.locator("[data-delete-school]");
await form.getByText(/Alle gegevens van de school verdwijnen/).waitFor();
await form.getByLabel("Typ de naam van de school om te bevestigen").fill("Proefschool Beheer");
await form.getByRole("button", { name: "School definitief verwijderen" }).click();
await form.getByText("Typ de naam van de school over om te bevestigen: Atheneum Beheer").waitFor();
await shot(bea, "beheer-3-verwijderen");
await form.getByLabel("Typ de naam van de school om te bevestigen").fill("atheneum beheer ");
await form.getByRole("button", { name: "School definitief verwijderen" }).click();
await bea.waitForURL(/\/scholen$/);
await bea.getByText("Je werkt nog aan geen enkele school mee.").waitFor();
await bea.goto(schoolUrl);
await bea.getByText(/404|niet gevonden|not be found/i).first().waitFor();

// 7. Een nieuwe school waar alleen zij aan werkt, verdwijnt samen met haar account.
const second = await createSchool(bea, "Tweede Proefschool");
await bea.goto(`${base}/account`);
await removal.locator("[data-exit]").getByText(/Tweede Proefschool wordt mee verwijderd/).waitFor();
await removal.getByLabel("Je wachtwoord").fill(newPassword);
await removal.getByLabel("Ik wil mijn account definitief verwijderen").check();
await removal.getByRole("button", { name: "Account verwijderen" }).click();
await bea.waitForURL(/\/account\/verwijderd$/);
await bea.getByRole("heading", { name: "Je account is verwijderd" }).waitFor();
await shot(bea, "beheer-4-weg");
// Ze is afgemeld, de school is weg en aanmelden lukt niet meer.
await bea.goto(second);
await bea.waitForURL(/\/login\?next=/);
await bea.getByLabel("E-mailadres").fill(owner.email);
await bea.getByLabel("Wachtwoord").fill(newPassword);
await bea.getByRole("button", { name: "Aanmelden", exact: true }).click();
await bea.getByText("Dat e-mailadres of wachtwoord klopt niet.").waitFor();

// 8. De pagina over privacy is voor iedereen te lezen, vanuit de voettekst.
await leo.goto(`${base}/scholen`);
await leo.getByRole("contentinfo").getByRole("link", { name: "Privacy en gegevens" }).click();
await leo.waitForURL(/\/privacy$/);
await leo.getByRole("heading", { name: "Wat Roostr bewaart" }).waitFor();
const anonymous = await browser.newPage();
assert.equal((await anonymous.goto(`${base}/privacy`)).status(), 200);
await anonymous.getByRole("heading", { name: "Meenemen en weghalen" }).waitFor();

await browser.close();
console.log("Alle controles geslaagd.");
