// End-to-end controle van de gids "Aan de slag": een nieuwe, lege school ziet stap voor stap
// wat er te doen is, van gegevens invoeren tot publiceren, en de gids verdwijnt als het rooster
// gepubliceerd is. Verbergen kan ook, en dat blijft bewaard in de browser.
// Vereist een draaiende webapp (poort 3000), rekendienst en database.
//   node e2e/gids.mjs [map voor screenshots]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.argv[2];
const stamp = Date.now();
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: shots ? 2 : 1 });
const page = await context.newPage();
const shot = async (name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
page.on("dialog", (d) => d.accept());
const dialog = page.getByRole("dialog");
const paste = async (open, text, button, done) => {
  await page.getByRole("button", { name: open }).click();
  await dialog.getByLabel("Geplakte gegevens").fill(text);
  await dialog.getByRole("button", { name: button }).click();
  await dialog.getByText(done).waitFor();
  await dialog.getByRole("button", { name: "Sluiten" }).click();
};
const guide = page.getByRole("region", { name: "Aan de slag" });
// Wacht tot de gids bij deze stap staat en geef de uitleg terug.
const at = async (step, number) => {
  await page.locator(`[data-guide="${step}"]`).waitFor({ timeout: 60_000 });
  await guide.getByText(`Stap ${number} van 5`).waitFor();
  assert.equal(await guide.locator("[aria-current=step]").getAttribute("data-step"), step);
  assert.equal(await guide.locator("[data-done]").count(), number - 1, "de vorige stappen zijn afgevinkt");
  return guide.locator("[data-guide-text]").innerText();
};

await page.goto(`${base}/login?mode=registreren`);
await page.getByLabel("Naam").fill("Gita Gids");
await page.getByLabel("E-mailadres").fill(`gita-gids-${stamp}@example.com`);
await page.getByLabel("Wachtwoord").fill("geheim-wachtwoord-1");
await page.getByRole("button", { name: "Account maken" }).click();
await page.waitForURL(/\/scholen$/);
await page.getByLabel("Naam van de school").fill("Middenschool De Wegwijzer");
await page.getByLabel(/Begin met de gegevens van de demoschool/).uncheck();
await page.getByRole("button", { name: "School aanmaken" }).click();
await page.waitForURL(/\/scholen\/[^/]+$/);

// 1. Een lege school: de gids begint bij de gegevens en brengt je erheen.
assert.match(await at("gegevens", 1), /Begin bij Gegevens met de lessentabel/);
await shot("gids-1-leeg");
await guide.getByRole("button", { name: "Naar Gegevens" }).click();
await page.getByRole("button", { name: /^Lesopdrachten/ }).waitFor();
assert.equal(await guide.getByRole("button", { name: "Naar Gegevens" }).count(), 0, "op het juiste tabblad is er geen knop meer nodig");

// 2. Lesopdrachten zonder lokaal, dan een lokaal: de uitleg volgt.
await paste("Importeren uit Excel of CSV", "Vak\tLeerkracht\tKlas\tUren\nWiskunde\tPeeters\t1A\t4\nNederlands\tJanssens\t1A\t4", "2 rijen importeren", "2 lesopdrachten toegevoegd");
assert.match(await at("gegevens", 1), /nog geen lokalen/);
await page.getByRole("button", { name: /^Lokalen/ }).click();
await paste("Importeren uit Excel of CSV", "Lokaal\tSoort\tPlaatsen\nK1\tKlas\t28", "1 rij importeren", "1 lokaal toegevoegd");
assert.match(await at("gegevens", 1), /Bewaar je wijzigingen/);
await page.getByRole("button", { name: "Wijzigingen bewaren" }).click();
await page.getByRole("button", { name: /^(Wijzigingen bewaren|Bezig…)$/ }).waitFor({ state: "detached" });

// 3. De gegevens kloppen: door naar het rooster.
assert.match(await at("rooster", 3), /rooster berekenen/);
await shot("gids-2-rooster");
await guide.getByRole("button", { name: "Naar Rooster" }).click();
await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
assert.match(await at("bewaren", 4), /bij Versies een naam/);

// 4. Verbergen blijft bewaard, en de gids komt terug als je erom vraagt.
await guide.getByRole("button", { name: "Gids verbergen" }).click();
await guide.waitFor({ state: "detached" });
await page.reload();
await page.getByRole("button", { name: "Aan de slag" }).waitFor();
assert.equal(await guide.count(), 0, "de gids blijft verborgen na herladen");
await page.getByRole("button", { name: "Aan de slag" }).click();
// Na het herladen is het niet bewaarde rooster weg: de gids staat weer bij het rooster.
await at("rooster", 3);

// 5. Bewaren en publiceren: daarna is de gids weg, ook de knop om ze terug te halen.
await page.getByRole("button", { name: "Rooster maken" }).click();
await page.getByText("Dit rooster is nog niet bewaard").waitFor({ timeout: 120_000 });
await page.getByRole("button", { name: "Bewaren" }).click();
assert.match(await at("publiceren", 5), /Publiceer een bewaarde versie/);
await shot("gids-3-publiceren");
// Op een smal scherm staat alleen de huidige stap er, met haar naam.
await page.setViewportSize({ width: 390, height: 844 });
await guide.getByText("Stap 5 van 5: Publiceren").waitFor();
assert.equal(await guide.locator("ol").isVisible(), false);
await shot("gids-4-smal");
await page.setViewportSize({ width: 1440, height: 1100 });
await page.getByRole("button", { name: "Publiceren" }).click();
await page.getByText("Gepubliceerd", { exact: true }).waitFor();
await guide.waitFor({ state: "detached" });
assert.equal(await page.getByRole("button", { name: "Aan de slag" }).count(), 0);

// 6. Na het publiceren: wat nu? Collega's uitnodigen en toezichten verdelen, met een link naar elke pagina.
const next = page.locator("[data-next-steps]");
await next.getByRole("heading", { name: "Het rooster is gepubliceerd. Wat nu?" }).waitFor();
assert.match(await next.getAttribute("data-next-steps"), /team toezichten/);
await shot("gids-5-wat-nu");
await next.getByRole("link", { name: "Naar Toezichten" }).click();
await page.waitForURL(/\/toezichten$/);
await page.goBack();
await next.getByRole("button", { name: "Verbergen" }).click();
await next.waitFor({ state: "detached" });
await page.reload();
await page.getByText("Gepubliceerd", { exact: true }).first().waitFor();
await page.waitForTimeout(500);
assert.equal(await page.locator("[data-next-steps]").count(), 0, "verborgen blijft verborgen");

// De hulp: vanuit de school zoeken, en de link brengt je naar de juiste pagina van die school.
await page.getByRole("banner").getByRole("link", { name: "Hulp", exact: true }).click();
await page.waitForURL(/\/hulp\?school=/);
// Bovenaan wat er nieuw is, met een link naar de pagina van deze school.
const news = page.locator("[data-whats-new]");
// Welke nieuwtjes er staan, verandert met elke nieuwe functie: kijk dus naar elke link in plaats van één titel.
await news.getByRole("link").first().waitFor();
const newsLinks = await news.getByRole("link").evaluateAll((links) => links.map((a) => a.getAttribute("href")));
assert.ok(newsLinks.length > 0, "minstens één nieuwtje met een link");
for (const href of newsLinks) assert.match(href, /^\/scholen\/[^/?#]+(\/[a-z-/]+)?$/, `link naar een pagina van deze school: ${href}`);
await page.getByLabel("Zoeken in de hulp").fill("vervanger");
const topic = page.locator('[data-help-topic="vervangingen"]');
await topic.waitFor();
assert.equal(await page.locator('[data-help-topic="keuzevakken"]').count(), 0, "de rest is weggefilterd");
await shot("gids-6-hulp");
await topic.getByRole("link", { name: "Naar Vervangingen" }).click();
await page.waitForURL(/\/scholen\/[^/]+\/vervangingen$/);
await page.goto(`${base}/hulp`);
await page.getByLabel("Zoeken in de hulp").fill("xyzzy");
await page.locator("[data-help-empty]").waitFor();

await browser.close();
console.log("Alle controles geslaagd.");
