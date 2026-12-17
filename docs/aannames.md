# Aannames

De open vragen uit de brainstorm (schooltype, grootte, huidig programma van de testschool) zijn nog niet beantwoord.
Tot dan bouwen we met deze standaarden. Elke aanname is makkelijk aan te passen.

| Onderwerp | Aanname | Waar aan te passen |
| --- | --- | --- |
| Doelgroep | Vlaams secundair onderwijs, te beginnen met één school | – |
| Week | Maandag tot vrijdag, 8 lesuren van 50 minuten, woensdagnamiddag vrij | `grid` in de schoolgegevens |
| Pauzes | Speeltijd na het 2de en 6de uur, middag na het 4de uur (alleen voor de weergave) | `grid.breaks_after`, `grid.lunch_after` |
| Lessen per week | Vast weekrooster, geen A/B-weken of semesters | later, zie roadmap |
| Lesuren | Elk uur van een lesopdracht wordt apart geplaatst; blokuren (2 uur na elkaar) zitten nog niet in de solver | roadmap |
| Klassen en clusters | Een klas volgt alle lessen samen; keuzevakken (Latijn/STEM) zijn een cluster die tegelijk staat | `cluster` op een lesopdracht |
| Lokalen | Een lesopdracht vraagt een soort lokaal (klas, labo, techniek, computer, sport) en past op capaciteit | `room_type`, `room_ids` |
| Gewichten zachte regels | Springuur klas 10, klas begint later 8, springuur leerkracht 3, vak 2× op een dag 2, wens 1 × gewicht | `weights` |
| Rekentijd | Max. 20 seconden per berekening | `time_limit_s` |
| Taal | Alles in het Nederlands (Vlaams), ook foutmeldingen van de solver | – |
| Privacy | Demoschool met verzonnen namen; nog geen echte persoonsgegevens | – |
| Techniek | Next.js + TypeScript voor de webapp, Python + OR-Tools CP-SAT voor de solver, volgens de brainstorm | – |

## Nog na te vragen bij de testschool

- Welk onderwijstype en welke graden, hoeveel leerlingen, klassen, leerkrachten en lokalen.
- Welk programma ze nu gebruiken en wat ze er het ergst aan vinden.
- Welke schoolsoftware (Smartschool, Informat, Microsoft 365 of Google).
- Of ze een geanonimiseerde kopie van hun gegevens willen delen om de solver op te testen.
