# Aannames

De open vragen uit de brainstorm (schooltype, grootte, huidig programma van de testschool) zijn nog niet beantwoord.
Tot dan bouwen we met deze standaarden. Elke aanname is makkelijk aan te passen.

| Onderwerp | Aanname | Waar aan te passen |
| --- | --- | --- |
| Doelgroep | Vlaams secundair onderwijs, te beginnen met één school | – |
| Week | Maandag tot vrijdag, 8 lesuren van 50 minuten, woensdagnamiddag vrij | `grid` in de schoolgegevens |
| Pauzes | Speeltijd na het 2de en 6de uur, middag na het 4de uur. Een blokuur mag over een speeltijd lopen, niet over de middag | `grid.breaks_after`, `grid.lunch_after` |
| Lessen per week | Vast weekrooster, geen A/B-weken of semesters | later, zie roadmap |
| Lesuren | Per lesopdracht kies je hoeveel blokuren (2 lesuren na elkaar, zelfde lokaal) ze heeft; de overige uren staan los. Langere blokken (3 uur) kunnen nog niet | `double_periods` op een lesopdracht |
| Zelf plannen | Een les die je zelf verplaatst, wordt vastgezet. Een verplaatsing die een harde regel breekt, wordt geweigerd met uitleg; er is geen knop om ze toch door te drukken | `web/src/lib/schedule-check.ts` |
| Agenda-export | Het label van een lesuur is het beginuur (bv. 8.25). Een les duurt tot het volgende lesuur, of 50 minuten vóór een pauze. Afspraken herhalen wekelijks tot 30 juni, in de tijdzone Europe/Brussels; vakanties worden nog niet overgeslagen | `web/src/lib/ical.ts` |
| Opnieuw berekenen | Standaard blijft het bestaande rooster zo veel mogelijk staan (4 strafpunten per verschoven lesuur); uitvinken geeft een volledig nieuw rooster | `previous`, `weights.stability` |
| Klassen en clusters | Een klas volgt alle lessen samen; keuzevakken (Latijn/STEM) zijn een cluster die tegelijk staat | `cluster` op een lesopdracht |
| Lokalen | Een lesopdracht vraagt een soort lokaal (klas, labo, techniek, computer, sport) en past op capaciteit | `room_type`, `room_ids` |
| Gewichten zachte regels | Springuur klas 10, klas begint later 8, springuur leerkracht 3, vak 2× op een dag 2, wens 1 × gewicht | `weights` |
| Rekentijd | Max. 20 seconden per berekening | `time_limit_s` |
| Taal | Alles in het Nederlands (Vlaams), ook foutmeldingen van de solver | – |
| Privacy | Demoschool met verzonnen namen. Accounts bewaren naam en e-mailadres; e-mailadressen worden nog niet bevestigd, dus nog niet geschikt voor een echte school | roadmap |
| Accounts | Better Auth met e-mail en wachtwoord; Microsoft en Google staan klaar maar vragen sleutels | `web/.env.example` |
| Rollen | Beheerder, roostermaker, directie en leerkracht; de maker van een school is beheerder | `web/src/lib/permissions.ts` |
| Uitnodigen | Roostr verstuurt nog geen e-mails; je kopieert de uitnodigingslink zelf | roadmap |
| Zichtbaarheid | Leerkrachten zien alleen het gepubliceerde rooster, geen concepten | `web/src/app/scholen/[id]/page.tsx` |
| Bewerken | Wie als tweede bewaart terwijl een collega intussen iets wijzigde, krijgt een melding en overschrijft niets; samen tegelijk bewerken komt later | `saveSchoolData` in `web/src/app/scholen/actions.ts` |
| Importeren | Plakken uit Excel of CSV; namen die al bestaan worden hergebruikt, niet verdubbeld | `web/src/lib/import.ts` |
| Opslag | De gegevens van een school staan als één document in PostgreSQL; aparte tabellen komen bij het bewerken | `web/src/db/schema.ts` |
| AI-assistent | Claude via de Messages API met eigen hulpmiddelen, niet via een gehoste agent: de schoolgegevens blijven zo in onze app en er blijft geen gesprek bij Anthropic bewaard. De assistent doet alleen voorstellen; toepassen doet de roostermaker. Alleen wie het rooster mag maken, kan de assistent gebruiken (30 vragen per 5 minuten). Bij elke vraag gaan de namen van leerkrachten, klassen en lokalen mee naar Anthropic; dat staat onder het invoerveld | `web/src/lib/assistant/`, `web/src/app/api/assistent/route.ts` |
| Techniek | Next.js + TypeScript voor de webapp, Python + OR-Tools CP-SAT voor de solver, volgens de brainstorm | – |

## Nog na te vragen bij de testschool

- Welk onderwijstype en welke graden, hoeveel leerlingen, klassen, leerkrachten en lokalen.
- Welk programma ze nu gebruiken en wat ze er het ergst aan vinden.
- Welke schoolsoftware (Smartschool, Informat, Microsoft 365 of Google).
- Of ze een geanonimiseerde kopie van hun gegevens willen delen om de solver op te testen.
