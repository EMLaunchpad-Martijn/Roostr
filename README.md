# Roostr

Roostr is een webtool waarmee een schoolteam samen het volledige lessenrooster maakt: de computer puzzelt, de AI legt
uit en de mensen beslissen. We beginnen bij het Vlaamse secundair onderwijs.

Dit is de eerste bouwsteen: een rekendienst die een echt rooster puzzelt, en een webapp waarin je het resultaat per
klas, leerkracht en lokaal bekijkt.

## Wat er nu al werkt

- **Roostergenerator** (`solver/`): plaatst alle lesopdrachten in tijdslots en lokalen met Google OR-Tools (CP-SAT).
  - Harde regels: niemand staat op twee plaatsen tegelijk, beschikbaarheid van leerkrachten, passend lokaal
    (soort en grootte), alle uren geplaatst, max. uren per dag, keuzevakken in clusters tegelijk, vastgezette lessen.
  - Zachte regels met strafpunten: geen springuren voor klassen, klassen beginnen het 1ste uur, weinig springuren
    voor leerkrachten, een vak liefst niet twee keer op een dag, wensen van leerkrachten.
  - Haalbaarheidscheck vooraf en uitleg in gewone taal als iets niet kan, ook welke regels samen botsen.
- **Webapp** (`web/`): Next.js-app in de Roostr-huisstijl met een demoschool (1ste graad, 4 klassen). Je maakt met één
  klik een rooster, bekijkt het per klas, leerkracht of lokaal, zet lessen vast en laat de rest opnieuw berekenen.

## Lokaal starten

Je hebt Python 3.11+ en Node.js 22 nodig.

```bash
# 1. Rekendienst
cd solver
python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
uvicorn roostr_solver.api:app --reload      # http://localhost:8000

# 2. Webapp (in een tweede terminal)
cd web
npm install
npm run dev                                 # http://localhost:3000
```

Of alles samen met Docker: `docker compose up --build`.

Tests: `cd solver && pytest`. De webapp controleer je met `npm run lint` en `npm run build`.

## Mappen

| Map | Inhoud |
| --- | --- |
| `solver/` | Python-rekendienst (FastAPI + OR-Tools): `/solve`, `/check`, `/health` |
| `web/` | Next.js-webapp; `src/data/demo-school.json` is de demoschool |
| `docs/` | Aannames en de planning van de volgende stappen |

## Volgende stappen

Zie [docs/roadmap.md](docs/roadmap.md). De aannames die we maakten zolang de vragen aan de testschool open staan,
staan in [docs/aannames.md](docs/aannames.md).
