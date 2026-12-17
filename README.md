<p align="center"><img src="web/public/roostr-logo-liggend.png" alt="Roostr, powered by EM Launchpad" width="420"></p>

# Roostr

Roostr is een webtool waarmee een schoolteam samen het volledige lessenrooster maakt: de computer puzzelt, de AI legt
uit en de mensen beslissen. We beginnen bij het Vlaamse secundair onderwijs.

Er staat nu een rekendienst die een echt rooster puzzelt, en een webapp met accounts waarin een schoolteam roosters
berekent, met de hand bijstuurt, bewaart, publiceert, afdrukt en per klas, leerkracht en lokaal bekijkt.

## Wat er nu al werkt

- **Roostergenerator** (`solver/`): plaatst alle lesopdrachten in tijdslots en lokalen met Google OR-Tools (CP-SAT).
  - Harde regels: niemand staat op twee plaatsen tegelijk, beschikbaarheid van leerkrachten, passend lokaal
    (soort en grootte), alle uren geplaatst, max. uren per dag (per les, leerkracht en klas), blokuren en blokken
    van drie of vier lesuren (na elkaar in hetzelfde lokaal, nooit over de middag), keuzevakken in clusters tegelijk, vastgezette
    lessen, en een maximum aantal dagen per week voor deeltijdse leerkrachten.
  - Zachte regels met strafpunten: geen springuren voor klassen, klassen beginnen het 1ste uur, weinig springuren
    voor leerkrachten, een vak liefst niet twee keer op een dag (en zeker geen drie keer), wensen van
    leerkrachten, en lessen in het eigen lokaal van de leerkracht of het vaste lokaal van de klas. Hoe zwaar
    elke regel weegt, kiest de school zelf (`weights`); wat ze niet kiest, krijgt de standaardwaarde.
  - Haalbaarheidscheck vooraf en uitleg in gewone taal als iets niet kan. Botsen er regels, dan zoekt de
    solver de kleinste groep regels die niet samen kunnen en kijkt per regel na of er een rooster bestaat als
    je alleen die loslaat. Het scherm toont ze als lijst ("Loslaten volstaat"), met wat je eraan kan doen en
    een link naar de juiste rij in de gegevens; een vastgezette les maak je er meteen los. De AI-assistent
    krijgt dezelfde uitleg mee.
  - Opnieuw berekenen met zo weinig mogelijk wijzigingen: het bestaande rooster blijft staan waar het kan.
  - Grote scholen: de solver zoekt eerst de tijdstippen, kiest daarna de lokalen en verbetert dan alles samen.
    Een school met 20 klassen (640 lesuren) heeft zo na een minuut een beter rooster dan vroeger na vijf minuten.
  - Berekenen op de achtergrond: een bewaarde school kiest de rekentijd (20 seconden, 2 of 5 minuten), ziet het
    beste rooster tot nu toe verbeteren en kan stoppen om met dat rooster verder te werken.
- **Accounts en scholen** (`web/`): aanmelden met e-mail en wachtwoord (Microsoft en Google zodra de sleutels
  ingesteld zijn). Met een mailserver ingesteld bevestig je je e-mailadres, krijgt een collega de uitnodiging per
  mail en kan je een nieuw wachtwoord aanvragen. Elke school is een werkruimte waarin je collega's uitnodigt met een rol:

  | Rol | Mag |
  | --- | --- |
  | Beheerder | Alles, ook rollen toekennen en leden verwijderen |
  | Roostermaker | Roosters berekenen, bewaren en publiceren; collega's uitnodigen |
  | Directie | Alle versies bekijken en een rooster publiceren |
  | Leerkracht | Het gepubliceerde rooster bekijken, het eigen rooster vooraan, en zelf wensen doorgeven |

- **Leerkrachten met een eigen account**: op de teampagina koppel je een collega aan zijn of haar naam in het
  rooster (bij dezelfde naam gebeurt dat vanzelf). Die leerkracht opent Roostr op "Mijn rooster", zet het in de
  eigen agenda en duidt in een weekraster aan wanneer hij of zij niet kan of liever geen les heeft. De roostermaker
  ziet wat er gevraagd is naast wat nu geldt, en neemt het over of niet. Er verandert niets zonder die beslissing.
  Op de teampagina kiest de roostermaker een **periode om wensen door te geven** (eerste en laatste dag): daarbuiten
  kan een leerkracht niets doorsturen, tijdens de periode krijgt wie nog niets doorgaf een oproep bovenaan, en de
  roostermaker ziet wie al klaar is en wie nog niet. Met een mailserver gaat er op vraag een mail naar de
  leerkrachten en een herinnering naar wie nog niets doorgaf. Zonder periode kan doorgeven altijd.

- **Op een telefoon**: het rooster toont één dag tegelijk, vandaag eerst, met knoppen voor de andere dagen en voor
  de hele week. De lijst van klassen, leerkrachten en lokalen wordt een keuzelijst, zodat het rooster bovenaan
  blijft staan.
- **School en account beheren**: een beheerder geeft de school een andere naam of verwijdert ze met al haar
  gegevens (na het overtypen van de naam); elk lid kan de school verlaten, behalve de enige beheerder. Bij
  "Mijn account" wijzig je je naam en wachtwoord (andere toestellen worden afgemeld) en verwijder je je account.
  Een school blijft nooit achter zonder beheerder, en een school waar niemand anders aan meewerkt verdwijnt mee.
  De pagina "Privacy en gegevens" zegt in gewone taal wat Roostr bewaart, wie het ziet en hoe je het weghaalt.
- **Vanaf nul beginnen**: een school zonder gegevens begint in de lessentabel, met de klassen naast elkaar en de
  vakken onder elkaar. Klassen, vakken en leerkrachten typ je met meerdere tegelijk (of plak je als kolom uit
  Excel), per klas vul je de lesuren van elk vak in en kies je wie het geeft. De vakken van een klas neem je in
  één keer over voor een parallelklas, met of zonder leerkrachten. Een leerkracht kiezen mag ook later: een
  lesopdracht zonder leerkracht krijgt wel een plaats in het rooster, en Roostr zegt hoeveel er nog openstaan.
  Bij Lokalen geef je elke klas in één klik een eigen klaslokaal. Vul je bij een leerkracht de opdracht in
  (lesuren per week), dan zie je wie nog uren te geven heeft en wie er te veel heeft, ook terwijl je een leerkracht kiest.
  Een nieuwe school begint leeg; wie eerst met de demoschool rondkeek, wist met "Alle gegevens wissen" de verzonnen
  lesopdrachten, leerkrachten, klassen en lokalen en houdt de dagindeling, vakanties en voorkeuren.
- **Aan de slag**: een nieuwe school ziet bovenaan vijf stappen, van gegevens invoeren tot publiceren, met bij de
  stap waar ze staat wat er te doen is en een knop naar het juiste tabblad. De gids volgt vanzelf wat er al
  gebeurd is, je kan ze verbergen, en ze verdwijnt zodra er een rooster gepubliceerd is.
- **Gegevens invoeren**: leerkrachten, klassen, lokalen en lesopdrachten bewerk je in tabellen. Je plakt ze uit
  Excel of kiest een Excel-bestand (.xlsx) of CSV-bestand; Roostr herkent de kolommen ("Leerkracht", "Lkr",
  "Docent") en maakt bij een lijst lesopdrachten de leerkrachten en klassen zelf aan. Beschikbaarheid en wensen
  klik je aan in een weekraster of lees je in uit een lijst (leerkracht, dag, lesuur), en de dagindeling (lesdagen,
  lesuren, uren zonder les) pas je per school aan.
- **A- en B-weken**: een lesopdracht staat elke week, of alleen in week A of week B (om de twee weken). Een A-les
  en een B-les mogen op hetzelfde lesuur staan, ook voor dezelfde klas, leerkracht of hetzelfde lokaal: zo krijgt
  een klas aardrijkskunde in de ene week en geschiedenis in de andere, zonder springuur. Je bekijkt het rooster
  voor beide weken samen of per week; afdruk, Excel, CSV en de agenda nemen de weken mee. Welke kalenderweek een
  A-week is, kies je bij de dagindeling, net als of vakantieweken meetellen in de afwisseling.
- **Vakanties en vrije dagen**: bij de dagindeling vul je de Vlaamse schoolvakanties van een schooljaar in één
  klik in (berekend volgens de regels van de Vlaamse overheid voor het secundair onderwijs) en voeg je de eigen
  vrije dagen van de school toe, met de hand of geplakt uit Excel. Een vrije dag kan ook een halve dag zijn:
  alleen de voormiddag of alleen de namiddag, bijvoorbeeld voor een oudercontact. De agenda slaat die dagen en
  dagdelen over, bij het rooster staat wat er nu of binnenkort vrij is, en de lijst gaat mee in de
  Excel-werkmap van de school.
- **Campussen**: heeft de school meer dan één campus, dan vul je bij elk lokaal de campus in en geef je een klas
  haar eigen campus. Een klas krijgt haar lessen op haar campus, behalve in een vaklokaal dat alleen elders
  bestaat. Geen leerkracht en geen klas heeft twee lesuren na elkaar op een andere campus: wisselen kan in de
  middagpauze of in een vrij lesuur, en in een korte pauze als de school dat zo instelt. Roostr houdt het aantal
  dagen waarop een leerkracht naar een tweede campus moet zo laag mogelijk en toont ze bij Kwaliteit. De campus
  staat bij het lokaal in het rooster en in de agenda, en gaat mee in Excel.
- **Hele school uit één Excel-werkmap**: kies één .xlsx-bestand met een tabblad per soort gegevens. Roostr herkent
  aan de kopregel en de naam van elk tabblad wat erin staat, toont dat eerst, en leest dan lokalen, klassen,
  leerkrachten, lesopdrachten en beschikbaarheid in de juiste volgorde in. Een voorbeeldbestand zit erbij. Alle
  gegevens download je ook weer als werkmap, bijvoorbeeld als reservekopie of om in Excel verder te werken. Lees je
  dat bestand later weer in dezelfde school in, dan komt alleen erbij wat nieuw is; wat er al stond, wordt niet
  verdubbeld.
- **Overstappen van Untis of aSc Timetables**: bij Gegevens kies je "Overstappen van Untis of aSc". Van Untis kies
  je de DIF-bestanden samen (GPU002.TXT lessen, GPU003.TXT klassen, GPU004.TXT leerkrachten, GPU005.TXT lokalen,
  GPU006.TXT vakken, GPU016.TXT tijdwensen), van aSc Timetables het XML-bestand. Roostr toont per bestand wat het
  inleest en zet eronder wat anders is of niet meekomt: een koppeling uit Untis en lessen voor deelgroepen uit aSc
  worden clusters, een tijdwens van -3 wordt "niet beschikbaar" en gebouwen uit aSc worden campussen. Het rooster
  dat je in het oude programma maakte, neem je daarna over met "Rooster overnemen" bij Rooster (bij Untis met
  GPU001.TXT erbij): Roostr zoekt bij elk lesuur de lesopdracht met hetzelfde vak, dezelfde leerkracht en klas,
  zet het klaar als nieuw rooster en toont wat volgens zijn regels botst of niet gevonden is. Gemaakt volgens de handleiding van Untis en de opbouw van de
  aSc-export, met verzonnen voorbeeldbestanden: nog niet getest met het exportbestand van een echte school.
- **Zelf plannen**: klik op een les en kies Verplaatsen, of versleep ze. Roostr kleurt elk lesuur (kan, kan maar
  minder goed, kan niet) en legt uit waarom iets niet kan. Staat er al een les van dezelfde klas of leerkracht, dan
  wisselen ze van plaats. Een blok (twee, drie of vier lesuren na elkaar) verhuist in zijn geheel en blijft in één
  lokaal; wie alleen één lesuur wil verplaatsen, vinkt "Het hele blok" uit. Elke verplaatsing kan je ongedaan maken.
- **Voorkeuren**: bij Gegevens kiest de school wat het zwaarst weegt: de strafpunten per regel, van 0 (telt niet
  mee) tot 100. De rekendienst rekent ermee, Kwaliteit telt er meteen mee, en de assistent kan een ander gewicht
  voorstellen als je zegt wat jullie belangrijk vinden.
- **Varianten vergelijken**: naast "Rooster maken" laat je drie roosters met een andere nadruk berekenen
  (evenwicht, klassen eerst, leerkrachten eerst). Een tabel legt ze naast elkaar, met strafpunten volgens je
  eigen voorkeuren, de cijfers per regel en hoeveel lesuren anders staan. Je kiest er één; dat komt op het
  scherm als nieuw rooster dat je als versie bewaart.
- **Kwaliteit**: per leerkracht, klas en lokaal zie je lesuren, springuren, late starts, wensen en bezetting. Past
  een bewaard rooster niet meer bij gewijzigde gegevens, dan staat erbij welke regels het overtreedt.
- **Afdrukken en exporteren**: één blad per klas, leerkracht of lokaal (ook als pdf), het hele rooster naar
  Excel (een werkmap met alle lessen en een weekrooster per klas, leerkracht en lokaal, of een CSV-bestand), en
  het rooster van één klas, leerkracht of lokaal naar de agenda (iCal, wekelijks tot 30 juni, zonder de vakanties
  en vrije dagen van de school).
- **Roosterversies**: een berekend rooster bewaar je als versie; één versie is de gepubliceerde. Het rooster op
  het scherm vergelijk je met een bewaarde versie: welk is beter en welke lessen staan anders.
- **Goedkeuring door de directie**: de roostermaker legt een bewaarde versie voor, met een bericht erbij. De
  directie (of een beheerder) krijgt een melding, bekijkt het rooster, schrijft opmerkingen (ook bij het rooster
  van één klas, leerkracht of lokaal, of bij één les: die krijgt dan een teken in het rooster) en keurt goed of af; afkeuren vraagt een reden. Het hele verloop blijft bij
  de versie staan. Een beheerder kiest op de teampagina of goedkeuring verplicht is voor het publiceren. Met een
  mailserver gaan de vraag en het antwoord ook per mail, en krijgen leerkrachten een mail als het rooster
  gepubliceerd is.
- **AI-assistent** (Claude): een zijpaneel waarin de roostermaker in gewone taal vragen stelt ("Wanneer is
  mevrouw Peeters vrij?", "Kan Muziek van 1A op een ander moment?") of zegt wat er moet veranderen ("Peeters kan
  niet meer op vrijdagnamiddag"). De assistent zoekt het op in het rooster en legt een voorstel klaar; er verandert
  pas iets als de roostermaker op Toepassen klikt. Staat uit zolang er geen sleutel voor de Claude API is ingesteld
  (zie hieronder).
- **Demoschool** op `/demo` (1ste graad, 4 klassen), zonder account te bekijken.

## Lokaal starten

Je hebt Python 3.11+, Node.js 22 en PostgreSQL 16 nodig (of Docker voor de database).

```bash
# 1. Database
docker compose up -d db

# 2. Rekendienst
cd solver
python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
uvicorn roostr_solver.api:app --reload      # http://localhost:8000

# 3. Webapp (in een tweede terminal)
cd web
cp .env.example .env.local                  # vul BETTER_AUTH_SECRET in: openssl rand -base64 32
npm install
npm run db:migrate                          # maakt de tabellen aan
npm run dev                                 # http://localhost:3000
```

Of alles samen met Docker: `docker compose up --build`.

### Tests

| Wat | Commando |
| --- | --- |
| Solver | `cd solver && pytest` |
| Solver meten op een grote school | `cd solver && python scripts/big_school.py 20 60` (20 klassen, 60 seconden) |
| Rechten per rol, import, export, agenda, vergelijken, wensen van leerkrachten, het narekenen van een rooster en de hulpmiddelen van de AI-assistent | `cd web && npm test` |
| Lint en build | `cd web && npm run lint && npm run build` |
| Alle browsertests hieronder na elkaar | `cd web && npm run build && npm run e2e` (of enkele: `npm run e2e -- plannen excel`). Vraagt een database met migraties, de rekendienst en Playwright (`npm install --no-save playwright && npx playwright install chromium`). Het commando start zelf de webapp op poort 3000 en 3001 met de nagebootste Claude API en mailserver, en zet logboeken en screenshots in `web/e2e-resultaat` |
| Accounts en rollen in de browser (3 gebruikers) | `cd web && node e2e/accounts.mjs` met webapp, rekendienst en database gestart; vraagt Playwright |
| Leerkrachten met een account: "Mijn rooster", wensen doorgeven en overnemen, en de periode waarin dat kan (3 gebruikers) | `cd web && node e2e/leerkracht.mjs`, zelfde voorwaarden |
| E-mail in de browser: adres bevestigen, uitnodiging per mail, oproep en herinnering voor wensen, wachtwoord vergeten | `cd web && node e2e/email.mjs` tegen een webapp met een nagebootste mailserver (zie bovenaan het bestand) |
| Gegevens invoeren en importeren in de browser | `cd web && node e2e/gegevens.mjs`, zelfde voorwaarden |
| Beheer in de browser (2 gebruikers): de school hernoemen, verlaten en verwijderen, naam en wachtwoord wijzigen (een tweede toestel wordt afgemeld), een account dat niet weg kan zolang het de enige beheerder is, een account verwijderen met de school erbij, en de pagina over privacy | `cd web && node e2e/beheer.mjs`, zelfde voorwaarden |
| Vanaf nul in de browser: een lege school vult de lessentabel in (klassen, vakken en leerkrachten met meerdere tegelijk, lesuren en leerkracht per vak, de vakken van een klas overnemen, een vak hernoemen), geeft elke klas een lokaal, bewaart met een vak zonder leerkracht en laat een rooster maken waarin dat vak toch staat | `cd web && node e2e/vanafnul.mjs`, zelfde voorwaarden |
| De gids "Aan de slag" in de browser: een lege school van stap 1 tot een gepubliceerd rooster, verbergen en terughalen, en een smal scherm | `cd web && node e2e/gids.mjs`, zelfde voorwaarden |
| Goedkeuring in de browser (beheerder, directie en leerkracht): voorleggen, opmerkingen (ook bij één les), afkeuren, goedkeuren, publiceren | `cd web && node e2e/goedkeuring.mjs`, zelfde voorwaarden |
| Vakanties en vrije dagen in de browser: schoolvakanties invullen, eigen vrije dagen toevoegen en plakken, een vrije namiddag, de A/B-telling rond vakanties, en een agenda zonder les op vrije dagen en dagdelen | `cd web && node e2e/vakanties.mjs`, zelfde voorwaarden |
| Campussen in de browser: lokalen en klassen met een campus plakken en aanvullen, de melding bij een lokaal zonder campus, een rooster waarin niemand zonder pauze van campus wisselt, verplaatsingen bij Kwaliteit en de uitleg bij zelf plannen | `cd web && node e2e/campussen.mjs`, zelfde voorwaarden |
| Blokken van drie en vier lesuren in de browser: lessen met "2x4" plakken, de lengte van een blok kiezen, een rooster met halve praktijkdagen, een heel blok verplaatsen bij zelf plannen, de uitleg als het niet kan, en de werkmap | `cd web && node e2e/blokken.mjs`, zelfde voorwaarden |
| Botsende regels in de browser: geen rooster mogelijk, de twee regels die niet samen kunnen met "Loslaten volstaat", doorklikken naar de leerkracht, de beschikbaarheid aanpassen en dan wel een rooster; de assistent krijgt de uitleg mee | `cd web && node e2e/botsing.mjs`, zelfde voorwaarden |
| Varianten in de browser: drie roosters met een andere nadruk, de gewichten die elke berekening meekrijgt, de tabel met cijfers volgens de eigen voorkeuren, en een variant kiezen en bewaren | `cd web && node e2e/varianten.mjs`, zelfde voorwaarden |
| Voorkeuren in de browser: de strafpunten per regel kiezen, Kwaliteit die er meteen mee telt, een nieuw rooster waarin de wens van de leerkracht voorgaat, en de keuze die bewaard blijft | `cd web && node e2e/voorkeuren.mjs`, zelfde voorwaarden |
| A- en B-weken in de browser: lessen met een week plakken, een rooster waarin de A-les en de B-les een lesuur delen, per week bekijken, afdruk, Excel, CSV en agenda, en een week die te vol zit | `cd web && node e2e/abweken.mjs`, zelfde voorwaarden |
| Excel in de browser: hele school inlezen uit één werkmap, downloaden en weer inlezen, rooster als werkmap | `cd web && node e2e/excel.mjs`, zelfde voorwaarden |
| Overstappen in de browser: de bestanden van Untis en het XML-bestand van aSc Timetables inlezen, twee keer inlezen verdubbelt niets, een rooster maken met de ingelezen gegevens, en het rooster uit het oude programma overnemen | `cd web && node e2e/overstap.mjs`, zelfde voorwaarden |
| Zelf plannen, kwaliteit, afdrukken en exporteren in de browser | `cd web && node e2e/plannen.mjs` met webapp en rekendienst gestart |
| Het rooster op een telefoon (demoschool): één dag tegelijk, een andere dag kiezen, de hele week, en de keuzelijst van klassen | `cd web && node e2e/telefoon.mjs` met webapp en rekendienst gestart |
| Grote school in de browser: berekenen op de achtergrond, stoppen, deeltijds en vaste lokalen | `cd web && node e2e/berekenen.mjs`, zelfde voorwaarden als accounts |
| AI-assistent in de browser, tegen een nagebootste Claude API | `cd web && node e2e/assistent.mjs`; start de webapp daarvoor met `ANTHROPIC_BASE_URL=http://127.0.0.1:8790 ANTHROPIC_API_KEY=test` |

Bij elke pull request draait GitHub Actions dit alles: de solvertests, lint, `npm test`, de build en de browsertests
(`.github/workflows/ci.yml`).

De webapp rekent de score van een rooster zelf na (`web/src/lib/schedule-check.ts`), met dezelfde regels als de
solver. Wijzig je een regel of gewicht in de solver, pas dan ook dat bestand aan en maak de vergelijkingsroosters
opnieuw met `cd solver && python scripts/parity_fixture.py`; `npm test` faalt zolang beide niet overeenkomen.

### De rekendienst afschermen

De webapp praat als enige met de rekendienst. Staat de rekendienst op een adres dat ook anderen kunnen bereiken,
zet dan in beide omgevingen hetzelfde geheim in `ROOSTR_SOLVER_TOKEN`; de rekendienst weigert dan elk verzoek zonder
dat geheim (`/health` blijft open). Zonder account (de demo) berekent de webapp alleen kleine scholen, hoogstens
30 seconden. Met `ROOSTR_SOLVER_WORKERS` (standaard 2) kies je hoeveel berekeningen de rekendienst tegelijk op de
achtergrond draait; wie daarna komt, wacht op zijn beurt. `ROOSTR_SOLVER_THREADS` (standaard 8) is het aantal
zoekdraden per berekening: zet het lager op een kleine machine, want elke draad houdt een eigen kopie van het
model bij (gemeten met 2 draden: 4 klassen 185 MB, 10 klassen 360 MB, 20 klassen 420 MB; met 8 draden 540 MB). De rekendienst houdt lopende berekeningen in het
geheugen: draai er dus één, of zet een gedeelde wachtrij ervoor zodra er meer nodig zijn.

### Database wijzigen

Pas `web/src/db/schema.ts` aan, draai `npm run db:generate` (maakt een SQL-migratie in `web/drizzle/`) en daarna
`npm run db:migrate`. `web/src/db/auth-schema.ts` wordt gemaakt door Better Auth
(`npx @better-auth/cli generate`) en pas je niet met de hand aan.

### AI-assistent inschakelen

De assistent gebruikt de Claude API van Anthropic. Zet in `web/.env.local` (of in de omgeving van de server)
`ANTHROPIC_API_KEY`; zonder sleutel toont het paneel dat de assistent nog niet ingeschakeld is en werkt al de rest
gewoon. Het model kies je met `ROOSTR_AI_MODEL` (standaard `claude-opus-5-5`). De server moet `api.anthropic.com`
kunnen bereiken.

Hoe het werkt (`web/src/lib/assistant/`): de server stuurt de vraag, een korte stand van zaken van de school en
een reeks hulpmiddelen naar Claude (rooster bekijken, lesopdrachten, kwaliteit, een verplaatsing nakijken, vrije
plekken zoeken, gegevens controleren, een wijziging voorstellen). De hulpmiddelen zijn gewone functies die met
dezelfde regels rekenen als de rest van de app; het model kan zelf niets wijzigen. Gesprekken worden niet bewaard,
niet in de database en niet bij de API (geen message threads).

De tests gebruiken een nagebootste API (`web/e2e/claude-stub.mjs`) die vooraf opgegeven antwoorden teruggeeft. Ze
testen dus de koppeling, de hulpmiddelen en het scherm, niet de kwaliteit van de antwoorden van het echte model.

### E-mail versturen

Roostr verstuurt e-mail via een gewone mailserver (SMTP): die van de school, of een dienst als Brevo of Postmark.
Zet `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` en `SMTP_FROM` in `web/.env.local` (zie `.env.example`).
Daarna:

- moet wie een account maakt eerst het e-mailadres bevestigen via een link in een mail;
- krijgt een uitgenodigde collega de uitnodiging per mail (de link staat ook nog op de teampagina);
- staat op de aanmeldpagina "Wachtwoord vergeten?"; een nieuw wachtwoord meldt alle andere toestellen af;
- krijgt een leerkracht een mail als de roostermaker over de doorgegeven wensen beslist;
- kan de roostermaker de leerkrachten verwittigen dat de periode om wensen door te geven loopt, en een
  herinnering sturen naar wie nog niets doorgaf.

Zonder `SMTP_HOST` verstuurt Roostr niets en werken accounts zonder bevestiging. Dat is handig om uit te proberen,
maar niet geschikt voor een echte school: iedereen kan dan een account maken op andermans e-mailadres.

De test `web/e2e/email.mjs` gebruikt een nagebootste mailserver (`web/e2e/smtp-stub.mjs`) die de mails opvangt in
plaats van ze te versturen. Hoe je de webapp daarvoor start, staat bovenaan dat bestand.

### Inloggen met Microsoft of Google

Maak een app-registratie bij Microsoft Entra of Google Cloud met als redirect-URL
`<jouw adres>/api/auth/callback/microsoft` of `/api/auth/callback/google`, en zet de sleutels in `.env.local`
(zie `.env.example`). Zonder sleutels blijven de knoppen verborgen.

## Mappen

| Map | Inhoud |
| --- | --- |
| `solver/` | Python-rekendienst (FastAPI + OR-Tools): `/solve`, `/check`, `/jobs` (berekenen op de achtergrond), `/health` |
| `web/` | Next.js-webapp met accounts (Better Auth) en database (Drizzle + PostgreSQL); `src/data/demo-school.json` is de demoschool |
| `docs/` | Aannames en de planning van de volgende stappen |

## Volgende stappen

Zie [docs/roadmap.md](docs/roadmap.md). De aannames die we maakten zolang de vragen aan de testschool open staan,
staan in [docs/aannames.md](docs/aannames.md).
