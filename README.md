# Roostr

Roostr is een webtool waarmee een schoolteam samen het volledige lessenrooster maakt: de computer puzzelt, de AI legt
uit en de mensen beslissen. We beginnen bij het Vlaamse secundair onderwijs.

Er staat nu een rekendienst die een echt rooster puzzelt, en een webapp met accounts waarin een schoolteam roosters
berekent, met de hand bijstuurt, bewaart, publiceert, afdrukt en per klas, leerkracht en lokaal bekijkt.

## Wat er nu al werkt

- **Roostergenerator** (`solver/`): plaatst alle lesopdrachten in tijdslots en lokalen met Google OR-Tools (CP-SAT).
  - Harde regels: niemand staat op twee plaatsen tegelijk, beschikbaarheid van leerkrachten, passend lokaal
    (soort en grootte), alle uren geplaatst, max. uren per dag (per les, leerkracht en klas), blokuren (twee
    lesuren na elkaar in hetzelfde lokaal, nooit over de middag), keuzevakken in clusters tegelijk, vastgezette lessen.
  - Zachte regels met strafpunten: geen springuren voor klassen, klassen beginnen het 1ste uur, weinig springuren
    voor leerkrachten, een vak liefst niet twee keer op een dag, wensen van leerkrachten.
  - Haalbaarheidscheck vooraf en uitleg in gewone taal als iets niet kan, ook welke regels samen botsen.
  - Opnieuw berekenen met zo weinig mogelijk wijzigingen: het bestaande rooster blijft staan waar het kan.
- **Accounts en scholen** (`web/`): aanmelden met e-mail en wachtwoord (Microsoft en Google zodra de sleutels
  ingesteld zijn). Elke school is een werkruimte waarin je collega's uitnodigt met een rol:

  | Rol | Mag |
  | --- | --- |
  | Beheerder | Alles, ook rollen toekennen en leden verwijderen |
  | Roostermaker | Roosters berekenen, bewaren en publiceren; collega's uitnodigen |
  | Directie | Alle versies bekijken en een rooster publiceren |
  | Leerkracht | Alleen het gepubliceerde rooster bekijken |

- **Gegevens invoeren**: leerkrachten, klassen, lokalen en lesopdrachten bewerk je in tabellen. Je plakt ze uit
  Excel of kiest een CSV-bestand; Roostr herkent de kolommen ("Leerkracht", "Lkr", "Docent") en maakt bij een lijst
  lesopdrachten de leerkrachten en klassen zelf aan. Beschikbaarheid en wensen klik je aan in een weekraster, en de
  dagindeling (lesdagen, lesuren, uren zonder les) pas je per school aan.
- **Zelf plannen**: klik op een les en kies Verplaatsen, of versleep ze. Roostr kleurt elk lesuur (kan, kan maar
  minder goed, kan niet) en legt uit waarom iets niet kan. Staat er al een les van dezelfde klas of leerkracht, dan
  wisselen ze van plaats. Elke verplaatsing kan je ongedaan maken.
- **Kwaliteit**: per leerkracht, klas en lokaal zie je lesuren, springuren, late starts, wensen en bezetting. Past
  een bewaard rooster niet meer bij gewijzigde gegevens, dan staat erbij welke regels het overtreedt.
- **Afdrukken en exporteren**: één blad per klas, leerkracht of lokaal (ook als pdf), het hele rooster naar
  Excel (CSV), en het rooster van één klas, leerkracht of lokaal naar de agenda (iCal, wekelijks tot 30 juni).
- **Roosterversies**: een berekend rooster bewaar je als versie; één versie is de gepubliceerde. Het rooster op
  het scherm vergelijk je met een bewaarde versie: welk is beter en welke lessen staan anders.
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
| Rechten per rol, import, export, agenda, vergelijken en het narekenen van een rooster | `cd web && npm test` |
| Lint en build | `cd web && npm run lint && npm run build` |
| Accounts en rollen in de browser (3 gebruikers) | `cd web && node e2e/accounts.mjs` met webapp, rekendienst en database gestart; vraagt Playwright |
| Gegevens invoeren en importeren in de browser | `cd web && node e2e/gegevens.mjs`, zelfde voorwaarden |
| Zelf plannen, kwaliteit, afdrukken en exporteren in de browser | `cd web && node e2e/plannen.mjs` met webapp en rekendienst gestart |

De webapp rekent de score van een rooster zelf na (`web/src/lib/schedule-check.ts`), met dezelfde regels als de
solver. Wijzig je een regel of gewicht in de solver, pas dan ook dat bestand aan en maak de vergelijkingsroosters
opnieuw met `cd solver && python scripts/parity_fixture.py`; `npm test` faalt zolang beide niet overeenkomen.

### Database wijzigen

Pas `web/src/db/schema.ts` aan, draai `npm run db:generate` (maakt een SQL-migratie in `web/drizzle/`) en daarna
`npm run db:migrate`. `web/src/db/auth-schema.ts` wordt gemaakt door Better Auth
(`npx @better-auth/cli generate`) en pas je niet met de hand aan.

### Inloggen met Microsoft of Google

Maak een app-registratie bij Microsoft Entra of Google Cloud met als redirect-URL
`<jouw adres>/api/auth/callback/microsoft` of `/api/auth/callback/google`, en zet de sleutels in `.env.local`
(zie `.env.example`). Zonder sleutels blijven de knoppen verborgen.

## Mappen

| Map | Inhoud |
| --- | --- |
| `solver/` | Python-rekendienst (FastAPI + OR-Tools): `/solve`, `/check`, `/health` |
| `web/` | Next.js-webapp met accounts (Better Auth) en database (Drizzle + PostgreSQL); `src/data/demo-school.json` is de demoschool |
| `docs/` | Aannames en de planning van de volgende stappen |

## Volgende stappen

Zie [docs/roadmap.md](docs/roadmap.md). De aannames die we maakten zolang de vragen aan de testschool open staan,
staan in [docs/aannames.md](docs/aannames.md).
