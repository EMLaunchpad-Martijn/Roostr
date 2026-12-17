# Roadmap naar de MVP

Doel van de MVP: één school maakt haar volledige jaarrooster met Roostr. We bouwen in stappen, elk als een eigen
pull request.

1. **Basis (deze stap).** Solver met harde en zachte regels, uitleg bij problemen, webapp met demoschool,
   roosterweergaven en lessen vastzetten.
2. **Accounts en database.** Inloggen met e-mail, Microsoft of Google; een werkruimte per school; gegevens in
   PostgreSQL (Supabase, EU-regio) in plaats van een JSON-bestand; collega's uitnodigen met rollen
   (beheerder, roostermaker, directie, leerkracht).
3. **Gegevens invoeren.** Tabellen in spreadsheetstijl voor leerkrachten, klassen, lokalen en lesopdrachten;
   plakken uit Excel; importwizard voor CSV/Excel; beschikbaarheid aanklikken in het rooster.
4. **Solver uitbreiden.** Blokuren, A/B-weken, max. lesuren per dag voor klassen, verplaatsingstijd tussen campussen,
   minimale verstoring bij aanpassingen, berekenen als achtergrondtaak met voortgang.
5. **Handmatig plannen.** Slepen en neerzetten met live conflictcontrole en een "Waarom niet?"-knop per cel.
6. **AI-assistent.** Zijpaneel met Claude: regels opstellen in gewone taal, botsende regels uitleggen en opties
   voorstellen. De AI doet alleen voorstellen; de roostermaker bevestigt.
7. **Versies en publiceren.** Scenario's vergelijken, goedkeuring door directie, PDF- en iCal-export.

Bewust niet in de MVP: real-time samen bewerken, vervangingen, koppelingen met Smartschool en Informat,
examenroosters en een leerlingen-app.
