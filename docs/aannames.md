# Aannames

De open vragen uit de brainstorm (schooltype, grootte, huidig programma van de testschool) zijn nog niet beantwoord.
Tot dan bouwen we met deze standaarden. Elke aanname is makkelijk aan te passen.

| Onderwerp | Aanname | Waar aan te passen |
| --- | --- | --- |
| Doelgroep | Vlaams secundair onderwijs, te beginnen met één school | – |
| Week | Maandag tot vrijdag, 8 lesuren van 50 minuten, woensdagnamiddag vrij | `grid` in de schoolgegevens |
| Pauzes | Speeltijd na het 2de en 6de uur, middag na het 4de uur. Een blokuur mag over een speeltijd lopen, niet over de middag | `grid.breaks_after`, `grid.lunch_after` |
| Lessen per week | Vast weekrooster, of A- en B-weken die elke kalenderweek afwisselen (de school kiest welke week een A-week is; zonder keuze de week van 1 september). De school kiest of vakantieweken meetellen in die afwisseling; standaard tellen ze mee. Geen semesters. | hoe telt de testschool A- en B-weken rond vakanties? Dan zetten we dat als standaard. |
| Vakanties en vrije dagen | De Vlaamse schoolvakanties worden berekend volgens het Besluit van de Vlaamse Regering over de organisatie van het schooljaar in het secundair onderwijs (artikel 7, versie vanaf 1 september 2026); nagekeken tegen gepubliceerde kalenders voor 2026-2027 tot 2029-2030. Eigen vrije dagen vult de school zelf aan. Een vrije dag geldt voor de hele school en de hele dag. | heeft de testschool halve vrije dagen of dagen die maar voor een deel van de school gelden (bv. examens, klassenraden)? |
| Lesuren | Per lesopdracht kies je hoeveel blokuren (2 lesuren na elkaar, zelfde lokaal) ze heeft; de overige uren staan los. Langere blokken (3 uur) kunnen nog niet | `double_periods` op een lesopdracht |
| Zelf plannen | Een les die je zelf verplaatst, wordt vastgezet. Een verplaatsing die een harde regel breekt, wordt geweigerd met uitleg; er is geen knop om ze toch door te drukken | `web/src/lib/schedule-check.ts` |
| Agenda-export | Het label van een lesuur is het beginuur (bv. 8.25). Een les duurt tot het volgende lesuur, of 50 minuten vóór een pauze. Afspraken herhalen wekelijks tot 30 juni, in de tijdzone Europe/Brussels; vakanties worden nog niet overgeslagen | `web/src/lib/ical.ts` |
| Opnieuw berekenen | Standaard blijft het bestaande rooster zo veel mogelijk staan (4 strafpunten per verschoven lesuur); uitvinken geeft een volledig nieuw rooster | `previous`, `weights.stability` |
| Klassen en clusters | Een klas volgt alle lessen samen; keuzevakken (Latijn/STEM) zijn een cluster die tegelijk staat | `cluster` op een lesopdracht |
| Lokalen | Een lesopdracht vraagt een soort lokaal (klas, labo, techniek, computer, sport) en past op capaciteit | `room_type`, `room_ids` |
| Gewichten zachte regels | Springuur klas 10, klas begint later 8, springuur leerkracht 3, vak 2× op een dag 2, wens 1 × gewicht | `weights` |
| Rekentijd | De demo rekent hoogstens 20 seconden. Een bewaarde school kiest snel (20 seconden), grondig (2 minuten, de standaard) of zeer grondig (5 minuten); vindt de solver eerder het beste rooster, dan stopt hij vanzelf | `time_limit_s`, `web/src/lib/solve-job.ts` |
| Grote scholen | Vanaf ongeveer 7 klassen zoekt de solver eerst de tijdstippen (80% van de rekentijd), kiest dan de lokalen en verbetert daarna alles samen. Gemeten op een verzonnen school van 20 klassen; nog niet op echte gegevens | `STAGED_FROM`, `TIMES_SHARE` in `solver/roostr_solver/solve.py` |
| Deeltijds | Per leerkracht een maximum aantal dagen per week met les (harde regel). Welke dagen kiest de solver, tenzij de beschikbaarheid het vastlegt | `max_days_per_week` |
| Eigen lokaal | Een les staat liefst in het eigen lokaal van haar leerkracht, anders in het vaste lokaal van de klas, als dat lokaal bij de les past (soort en grootte). Elk lesuur elders kost 1 strafpunt | `home_room_id`, `weights.home_room` |
| Rekendienst | Berekeningen op de achtergrond leven in het geheugen van één rekendienst (2 tegelijk, 8 in de wachtrij). Een berekening waar 60 seconden niemand naar vraagt, stopt vanzelf. Zonder account alleen kleine scholen (tot 120 lesopdrachten) | `solver/roostr_solver/jobs.py`, `web/src/lib/solver-client.ts` |
| Taal | Alles in het Nederlands (Vlaams), ook foutmeldingen van de solver | – |
| Privacy | Demoschool met verzonnen namen. Accounts bewaren naam en e-mailadres. Zonder mailserver worden e-mailadressen niet bevestigd: zo is Roostr niet geschikt voor een echte school | `SMTP_HOST` in `web/.env.example` |
| Accounts | Better Auth met e-mail en wachtwoord; Microsoft en Google staan klaar maar vragen sleutels | `web/.env.example` |
| Rollen | Beheerder, roostermaker, directie en leerkracht; de maker van een school is beheerder | `web/src/lib/permissions.ts` |
| Uitnodigen en e-mail | Met een mailserver (SMTP) gaat de uitnodiging per mail, bevestig je je e-mailadres en kan je een nieuw wachtwoord aanvragen; een leerkracht krijgt een mail bij een beslissing over de wensen. Zonder mailserver kopieer je de uitnodigingslink zelf | `web/src/lib/server/mail.ts`, `web/src/lib/auth.ts` |
| Wensen van leerkrachten | Een leerkracht geeft zelf door wanneer hij of zij niet kan of liever geen les heeft; de roostermaker beslist. Overnemen vervangt de volledige beschikbaarheid van die leerkracht. Een nieuw lid met dezelfde (familie)naam als precies één leerkracht wordt vanzelf gekoppeld; de roostermaker past dat aan op de teampagina | `web/src/lib/wishes.ts`, `handleWishRequest` in `web/src/app/scholen/actions.ts` |
| Goedkeuring | Directie en beheerders keuren goed; een roostermaker niet. Standaard is goedkeuring niet verplicht voor publiceren; een beheerder zet dat aan op de teampagina. Een bewaarde versie verandert niet meer, dus wat goedgekeurd is, is wat gepubliceerd wordt. Een goedkeuring kan nog ingetrokken worden tot de versie gepubliceerd is. Een beheerder die zelf het rooster maakt, kan zijn eigen versie goedkeuren. De mail bij publiceren gaat naar de leerkrachten, na het antwoord aan de gebruiker en zonder nieuwe poging als de mailserver hapert | `web/src/lib/approval.ts`, `web/src/app/scholen/approval-actions.ts` |
| Zichtbaarheid | Leerkrachten zien alleen het gepubliceerde rooster, geen concepten en geen opmerkingen van de directie | `web/src/app/scholen/[id]/page.tsx` |
| Bewerken | Wie als tweede bewaart terwijl een collega intussen iets wijzigde, krijgt een melding en overschrijft niets; samen tegelijk bewerken komt later | `saveSchoolData` in `web/src/app/scholen/actions.ts` |
| Importeren | Plakken uit Excel, of een Excel-bestand (.xlsx) of CSV kiezen; namen die al bestaan worden hergebruikt, niet verdubbeld. Een lokaalnaam in de kolom "Lokaal" van een lesopdracht wordt een vast lokaal, een soort ("Labo") blijft een soort. Meerdere leerkrachten in één cel scheid je met + of &, want een komma kan bij de naam horen | `web/src/lib/import.ts` |
| Excel-werkmap | Het bestand wordt in de browser gelezen en gaat niet naar de server; alleen wat je daarna bewaart. Een tabblad telt mee als de eerste rij alle verplichte kolomnamen heeft; bij twijfel tussen twee soorten leest Roostr het niet in en zegt dat. Maakte Excel van een lesuur zoals "1-4" een datum, dan leest Roostr dat terug als lesuur 1 tot 4. Oude .xls-bestanden en bestanden boven 10 MB worden geweigerd met uitleg. Getest met bestanden van LibreOffice en van Roostr zelf, nog niet met een bestand uit Microsoft Excel | `web/src/lib/xlsx-read.ts`, `web/src/lib/xlsx-write.ts`, `web/src/lib/workbook.ts` |
| Opslag | De gegevens van een school staan als één document in PostgreSQL; aparte tabellen komen bij het bewerken | `web/src/db/schema.ts` |
| AI-assistent | Claude via de Messages API met eigen hulpmiddelen, niet via een gehoste agent: de schoolgegevens blijven zo in onze app en er blijft geen gesprek bij Anthropic bewaard. De assistent doet alleen voorstellen; toepassen doet de roostermaker. Alleen wie het rooster mag maken, kan de assistent gebruiken (30 vragen per 5 minuten). Bij elke vraag gaan de namen van leerkrachten, klassen en lokalen mee naar Anthropic; dat staat onder het invoerveld | `web/src/lib/assistant/`, `web/src/app/api/assistent/route.ts` |
| Techniek | Next.js + TypeScript voor de webapp, Python + OR-Tools CP-SAT voor de solver, volgens de brainstorm | – |

## Nog na te vragen bij de testschool

- Welk onderwijstype en welke graden, hoeveel leerlingen, klassen, leerkrachten en lokalen.
- Welk programma ze nu gebruiken en wat ze er het ergst aan vinden.
- Welke schoolsoftware (Smartschool, Informat, Microsoft 365 of Google).
- Of ze een geanonimiseerde kopie van hun gegevens willen delen om de solver op te testen.
