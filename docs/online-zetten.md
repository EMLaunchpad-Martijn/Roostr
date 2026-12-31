# Roostr online zetten (Render, EU)

`render.yaml` in de hoofdmap beschrijft alles wat Roostr online nodig heeft, in de regio Frankfurt:

| Onderdeel | Soort bij Render | Formaat | Kost |
| --- | --- | --- | --- |
| `roostr` (webapp, `web/`) | Web Service (Docker) | free | gratis; slaapt na 15 minuten zonder bezoek, wakker worden duurt ongeveer een minuut |
| `roostr-rekendienst` (`solver/`) | Web Service (Docker) | free | gratis; een tiende van een processor, slaapt na 15 minuten; openbaar adres, alleen met `ROOSTR_SOLVER_TOKEN` |
| `roostr-db` (PostgreSQL 16) | Postgres | free | gratis, maar verloopt na 30 dagen; opwaarderen kost ongeveer 6 dollar per maand |

## Eén keer aanmaken

1. Maak een account op render.com (aanmelden met GitHub is het eenvoudigst). Alles is gratis, zonder betaalkaart.
2. Kies **New > Blueprint**, kies de repository en de branch uit `render.yaml`, en klik **Apply**.
3. Render vraagt naar `ANTHROPIC_API_KEY`. Leeg laten mag: de AI-assistent toont dan "Binnenkort". Ook met een sleutel blijft hij uit tot `ROOSTR_AI_ASSISTANT` op `aan` staat.

De webapp vindt de rekendienst via `SOLVER_RENDER_HOST` (de naam die Render de rekendienst gaf):
`web/start.sh` maakt daar `https://<naam>.onrender.com` van. Toont Roostr toch "De rekendienst is niet
bereikbaar", kopieer dan het adres van `roostr-rekendienst` naar `SOLVER_URL` onder Environment van `roostr`.

Render maakt de geheimen zelf aan (`BETTER_AUTH_SECRET`, `ROOSTR_SOLVER_TOKEN`) en geeft de database en het
database door. `web/start.sh` zet `BETTER_AUTH_URL` op het adres van de webapp (`RENDER_EXTERNAL_URL`), voert de
migraties uit en start Next.js. (Met een betaalde private service voor de rekendienst gebruik je `SOLVER_HOSTPORT`
in plaats van `SOLVER_URL`; `start.sh` maakt daar dan `http://host:poort` van.)

Roostr telt aanmeldingen per internetadres (hoogstens 30 per minuut). Achter de proxy van Render staat het adres
van de bezoeker in `x-forwarded-for` net voor het adres van de proxy zelf; `ROOSTR_PROXY_HOPS` (standaard 1) zegt
hoeveel adressen van de hosting achteraan staan. Bij een andere hosting met meer of minder proxy's pas je dat aan,
anders deelt iedereen één teller of telt een verzonnen adres.

Pushberichten (meldingen op de telefoon) werken zonder extra instellingen: Roostr maakt de sleutels bij het eerste
gebruik en bewaart ze in de database. Wil je vaste sleutels, zet dan `ROOSTR_VAPID_PUBLIC_KEY` en
`ROOSTR_VAPID_PRIVATE_KEY` (te maken met `npx web-push generate-vapid-keys`); `ROOSTR_PUSH_CONTACT` is een
mailadres voor de pushdiensten (anders het adres van de site).

Gratis web services delen 750 uur per maand; ze tellen alleen mee als ze wakker zijn. Komt de webapp een rekendienst
wekken die sliep, dan duurt de eerste berekening ongeveer een minuut langer.

Elke push naar de branch zet automatisch een nieuwe versie online.

## Hoe groot mag een school zijn

De rekendienst heeft gratis een tiende van een processor en 512 MB (betaald 0.5c-512mb: een halve processor). Daarom rekent ze met twee zoekdraden
(`ROOSTR_SOLVER_THREADS`) en één berekening tegelijk (`ROOSTR_SOLVER_WORKERS`). Gemeten op een gewone computer
met twee draden: een school van 4 klassen gebruikt ongeveer 185 MB, 10 klassen 360 MB en 20 klassen 420 MB.
Een school van 20 klassen of meer zit dus tegen de grens: kies daarvoor een groter formaat (1 GB of meer) en
zet het aantal draden weer hoger. Met een halve processor duurt rekenen ook merkbaar langer dan lokaal.

Hoe snel de gratis rekendienst (een tiende processor, twee draden) een rooster vindt, gemeten met
`scripts/big_school.py` op een nagebootste school (strafpunten: lager is beter):

| School | Eerste rooster na | Snel (20 s) | Grondig (2 min) |
|---|---|---|---|
| 4 klassen | binnen 20 s | 135 | 0 (beste rooster, na 94 s) |
| 8 klassen | binnen 20 s | 464 | 87 |
| 12 klassen | binnen 20 s | 888 | 215 |
| 20 klassen | 29 s | geen rooster | 686 |

Tot een twaalftal klassen vindt "Snel" dus altijd een rooster, maar met veel tussenuren; "Grondig" (de
standaard) maakt er een goed rooster van. Vanaf een twintigtal klassen vindt "Snel" online geen rooster
meer: kies "Zeer grondig", of geef de rekendienst een betaald formaat met meer processor.

De gratis rekendienst slaapt na een kwartier zonder verkeer en heeft dan tot een minuut nodig om op te
starten. Wie het rooster opent, maakt hem daarom meteen wakker (`/api/solve/wake`, hoogstens één keer per
minuut), en duurt het starten van een berekening langer dan zes seconden, dan zegt Roostr dat de
rekendienst wakker wordt.

## Wat (nog) niet ingesteld is

- Geen mail (`MAIL_PROVIDER`, `MAIL_API_KEY`, `MAIL_FROM`, of `SMTP_*` op een betaald formaat): aanmelden werkt zonder e-mail te bevestigen, en uitnodigingen kopieer je als link. Gratis diensten op Render mogen niet via SMTP mailen (poorten 25, 465 en 587 zijn dicht), daarom kan Roostr ook via de HTTPS-API van Brevo of Resend mailen; zie docs/lanceren.md.
- Geen aanmelden met Microsoft of Google (`MICROSOFT_*`, `GOOGLE_*`).
- De gratis database heeft geen reservekopieën en verloopt na 30 dagen. Geen echte leerlingen- of personeelsgegevens zolang dat zo is. Download als beheerder geregeld een back-up (Team, Back-up downloaden); bij Mijn scholen zet je die terug, ook in een nieuwe database. Met `ROOSTR_BACKUP_REMINDER_DAYS=7` (staat in render.yaml; bij een webapp die al bestaat voeg je het toe bij Environment of synchroniseer je de blueprint) herinnert Roostr een beheerder op het rooster als de laatste back-up langer dan 7 dagen geleden is.
