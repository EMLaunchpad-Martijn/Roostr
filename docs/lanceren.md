# Roostr lanceren

Wat er nog moet gebeuren voor echte scholen Roostr gebruiken, wie het doet en wat het kost. De gewone
uitleg over de online versie staat in [online-zetten.md](online-zetten.md). Prijzen komen van
render.com/pricing (stand december 2026) en kunnen veranderen.

## 1. De database houden (dringend)

De gratis database op Render verloopt 30 dagen nadat ze gemaakt is. Daarna heb je 14 dagen om ze op te
waarderen; daarna wist Render ze, met alle scholen en accounts erin. De gratis database heeft ook geen
reservekopieën.

- In Render: open `roostr-db`, kies een ander formaat en neem het kleinste betaalde (minder dan 1 CPU,
  256 MB, ongeveer 6 dollar per maand). De gegevens blijven staan.
- Een betaalde database krijgt herstel naar een vroeger moment (3 dagen terug op het gratis
  werkruimteplan Hobby, 7 dagen op Pro).
- Download daarnaast als beheerder af en toe een back-up (Team, Back-up downloaden).

## 2. Webapp en rekendienst wakker houden

Gratis diensten slapen na 15 minuten zonder bezoek en hebben dan tot een minuut nodig om op te starten. De
rekendienst krijgt gratis ook maar een tiende van een processor. Samen mogen gratis diensten 750 uur per
maand draaien; daarna zet Render ze stil tot de volgende maand.

| Dienst | Formaat | Ongeveer per maand | Waarom |
| --- | --- | --- | --- |
| Webapp `roostr` | minder dan 1 CPU, 512 MB | 7 dollar | slaapt niet meer, mag mailen via SMTP |
| Rekendienst `roostr-rekendienst` | minder dan 1 CPU, 512 MB | 7 dollar | tot een twaalftal klassen |
| Rekendienst, grotere school | 1 CPU, 2 GB | 25 dollar | twintig klassen en meer |
| Database `roostr-db` | minder dan 1 CPU, 256 MB | 6 dollar | blijft bestaan, met herstel |

Voor een eerste school komt dat op ongeveer 20 dollar per maand. Render vraagt daarvoor een betaalkaart.

## 3. E-mail

Zonder mail kan niemand een vergeten wachtwoord herstellen, en uitnodigingen, vervangingen en
roosterwissels komen alleen als melding in Roostr. Gratis diensten op Render mogen niet via SMTP mailen,
daarom mailt Roostr ook via de HTTPS-API van een maildienst.

1. Maak een account bij Brevo (Frans bedrijf, gratis tot 300 mails per dag) of Resend.
2. Bevestig daar het domein waarvan je mailt (een paar DNS-records bij je domeinnaam), zodat de mails
   niet bij de ongewenste post belanden.
3. Maak een API-sleutel.
4. Vul bij Render, webapp `roostr`, Environment in:
   - `MAIL_PROVIDER`: `brevo` of `resend`
   - `MAIL_API_KEY`: de sleutel (alleen bij Render invullen, nergens anders delen)
   - `MAIL_FROM`: bv. `Roostr <rooster@jouwdomein.be>`
5. Test: wachtwoord vergeten op het aanmeldscherm, met je eigen adres.

Getest met een nagebootst verzoek (unittest), nog niet met een echte account bij Brevo of Resend.

## 4. Een eigen adres

Nu is het adres iets als `roostr.onrender.com`. Met een eigen domeinnaam (bv. bij een Belgische
registrar) voeg je die bij Render toe onder Settings, Custom Domains, en zet je bij Environment
`BETTER_AUTH_URL` op het nieuwe adres (`https://…`). Aanmelden met Microsoft of Google moet daarna ook dat
adres kennen.

## 5. Juridisch

De pagina /privacy beschrijft wat de software doet, maar is geen juridische privacyverklaring. Voor een
school echte gegevens van personeel en leerlingen in Roostr zet, zijn nodig:

- een privacyverklaring met wie Roostr aanbiedt (bedrijfsnaam, adres, ondernemingsnummer, contact);
- een verwerkersovereenkomst met elke school: de school is verwerkingsverantwoordelijke, wie Roostr
  aanbiedt is verwerker; Render (Frankfurt) en de maildienst zijn subverwerkers;
- gebruiksvoorwaarden: wat een school mag verwachten, wat het kost, wat er met de gegevens gebeurt als
  een school stopt;
- hoe lang gegevens en reservekopieën bewaard worden.

Ontwerpen van de drie teksten staan in [juridisch/](juridisch/README.md). Laat ze nakijken door iemand die het
Belgische en Europese privacyrecht kent.

## 6. Optioneel

- Het admin center: zet bij Environment `ROOSTR_ADMIN_EMAILS` op het e-mailadres van je eigen account. Dan zie je op Mijn scholen een link naar /admin, met de cijfers over heel Roostr. Voor iedereen anders bestaat die pagina niet. Zodra Roostr mails verstuurt, moet dat adres ook bevestigd zijn.
- De AI-assistent: tot het abonnement er is, toont Roostr bij de assistent "Binnenkort". Aanzetten: `ANTHROPIC_API_KEY` en `ROOSTR_AI_ASSISTANT=aan` bij Environment. Zonder een van beide blijft hij uit.
- Aanmelden met Microsoft of Google: `MICROSOFT_*` of `GOOGLE_*`, zie online-zetten.md.
- Pushberichten werken vanzelf: Roostr maakt de sleutels één keer aan en bewaart ze in de database.

## 7. Op de dag zelf

1. Bij Render: Manual Deploy van de webapp en de rekendienst (de database wordt bij het starten
   bijgewerkt).
2. Open het adres, maak een account, maak een school, bereken een rooster.
3. Wachtwoord vergeten met je eigen adres: komt de mail aan?
4. Nodig een collega uit en kijk of de uitnodiging aankomt.
5. Download een back-up en bewaar die.
