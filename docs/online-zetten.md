# Roostr online zetten (Render, EU)

`render.yaml` in de hoofdmap beschrijft alles wat Roostr online nodig heeft, in de regio Frankfurt:

| Onderdeel | Soort bij Render | Formaat | Kost |
| --- | --- | --- | --- |
| `roostr` (webapp, `web/`) | Web Service (Docker) | free | gratis; slaapt na 15 minuten zonder bezoek, wakker worden duurt ongeveer een minuut |
| `roostr-rekendienst` (`solver/`) | Private Service (Docker) | 0.5c-512mb | ongeveer 7 dollar per maand; alleen bereikbaar voor de webapp |
| `roostr-db` (PostgreSQL 16) | Postgres | free | gratis, maar verloopt na 30 dagen; opwaarderen kost ongeveer 6 dollar per maand |

## Eén keer aanmaken

1. Maak een account op render.com (aanmelden met GitHub is het eenvoudigst) en voeg een betaalkaart toe:
   de rekendienst is een private service en die is nooit gratis.
2. Kies **New > Blueprint**, kies de repository en de branch uit `render.yaml`, en klik **Apply**.
3. Render vraagt naar `ANTHROPIC_API_KEY`. Leeg laten mag: dan staat de AI-assistent uit.

Render maakt de geheimen zelf aan (`BETTER_AUTH_SECRET`, `ROOSTR_SOLVER_TOKEN`) en geeft de database en het
adres van de rekendienst door. `web/start.sh` zet `BETTER_AUTH_URL` op het adres van de webapp
(`RENDER_EXTERNAL_URL`) en `SOLVER_URL` op `http://` + `SOLVER_HOSTPORT`, voert de migraties uit en start Next.js.

Elke push naar de branch zet automatisch een nieuwe versie online.

## Hoe groot mag een school zijn

De rekendienst heeft in dit formaat een halve processor en 512 MB. Daarom rekent ze met twee zoekdraden
(`ROOSTR_SOLVER_THREADS`) en één berekening tegelijk (`ROOSTR_SOLVER_WORKERS`). Gemeten op een gewone computer
met twee draden: een school van 4 klassen gebruikt ongeveer 185 MB, 10 klassen 360 MB en 20 klassen 420 MB.
Een school van 20 klassen of meer zit dus tegen de grens: kies daarvoor een groter formaat (1 GB of meer) en
zet het aantal draden weer hoger. Met een halve processor duurt rekenen ook merkbaar langer dan lokaal.

## Wat (nog) niet ingesteld is

- Geen mailserver (`SMTP_*`): aanmelden werkt zonder e-mail te bevestigen, en uitnodigingen kopieer je als link.
- Geen aanmelden met Microsoft of Google (`MICROSOFT_*`, `GOOGLE_*`).
- De gratis database heeft geen reservekopieën. Geen echte leerlingen- of personeelsgegevens zolang dat zo is.
