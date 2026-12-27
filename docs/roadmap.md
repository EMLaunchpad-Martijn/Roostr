# Roadmap naar de MVP

Doel van de MVP: één school maakt haar volledige jaarrooster met Roostr. We bouwen in stappen, elk als een eigen
pull request.

1. **Basis (klaar).** Solver met harde en zachte regels, uitleg bij problemen, webapp met demoschool,
   roosterweergaven en lessen vastzetten.
2. **Accounts en database (klaar).** Inloggen met e-mail, Microsoft of Google; een werkruimte per school; gegevens
   en roosterversies in PostgreSQL; collega's uitnodigen met rollen (beheerder, roostermaker, directie, leerkracht).
   Met een mailserver (SMTP) ingesteld: e-mailadres bevestigen, uitnodiging per mail en wachtwoord vergeten.
   Een nieuwe school krijgt de gids "Aan de slag": vijf stappen van gegevens invoeren tot publiceren.
   Beheer: de school hernoemen, verlaten of verwijderen, naam en wachtwoord wijzigen, het account verwijderen,
   en een pagina die zegt wat Roostr bewaart.
   Nog te doen voor een echte school: hosten in de EU, een mailserver kiezen, en een juridische
   privacyverklaring met verwerkersovereenkomst.
3. **Gegevens invoeren (klaar).** Tabellen voor leerkrachten, klassen, lokalen en lesopdrachten; plakken uit Excel
   en Excel- of CSV-bestanden importeren met kolomherkenning; een hele school inlezen uit één Excel-werkmap en
   alle gegevens weer downloaden als werkmap; beschikbaarheid en wensen aanklikken of inlezen; dagindeling per
   school. Vanaf nul beginnen in de lessentabel (klassen naast elkaar, vakken onder elkaar, lesuren en
   leerkracht per vak), ook met lesopdrachten waarvoor de leerkracht nog niet gekozen is.
   Overstappen van een ander programma: de DIF-bestanden van Untis en het XML-bestand van aSc
   Timetables inlezen, en het rooster dat daar gemaakt was overnemen als nieuw rooster (gemaakt volgens de
   documentatie, nog niet getest met het bestand van een echte school). Oude .xls-bestanden (Excel 97-2003) lezen ook, zonder extra bibliotheek (stap 123).
4. **Solver uitbreiden (deels klaar).** Klaar: blokuren, max. lesuren per dag voor klassen, opnieuw berekenen
   met zo weinig mogelijk wijzigingen, max. dagen per week voor deeltijdse leerkrachten, een eigen lokaal per
   leerkracht en een vast lokaal per klas, berekenen op de achtergrond met voortgang en een stopknop, en rekenen
   in stappen voor grote scholen (eerst de tijdstippen, verbeterd door telkens een paar klassen opnieuw te
   puzzelen, dan de lokalen), en A- en B-weken (een lesopdracht staat elke week, of alleen in week A of
   week B; een A-les en een B-les delen een lesuur; vakantieweken tellen mee of niet, naar keuze van de school),
   en campussen (een lokaal ligt op een campus, een klas heeft er een; niemand wisselt van campus tussen twee
   lesuren na elkaar, en verplaatsingen van leerkrachten kosten strafpunten).
   Een vak dat drie keer op één dag staat, weegt zwaarder dan twee keer. Blokken van drie en vier lesuren
   (bv. een halve dag praktijk), in te vullen als "2x4" of met een keuzelijst.
   De school kiest zelf wat zwaarst weegt: de strafpunten per regel staan bij Gegevens, Voorkeuren.
   Nog te doen: de solver meten op de echte gegevens van de testschool.
5. **Handmatig plannen (klaar).** Lessen verplaatsen met klikken of slepen, live conflictcontrole, uitleg waarom
   iets niet kan, wisselen met een andere les en ongedaan maken, en een heel blok in één keer verplaatsen of
   vastzetten. Op een telefoon toont het rooster één dag tegelijk. Daarbij: kwaliteitsrapport per leerkracht, klas en
   lokaal, afdrukken (pdf) en export naar Excel (werkmap met weekroosters, of CSV).
6. **AI-assistent (deels klaar).** Klaar: zijpaneel met Claude dat vragen over het rooster en de gegevens
   beantwoordt, uitlegt waarom een verplaatsing niet kan, en voorstellen klaarzet (beschikbaarheid, wensen, maxima,
   blokuren, een les verplaatsen of vastzetten) die de roostermaker toepast of negeert. Is er geen rooster
   mogelijk, dan toont Roostr zelf welke regels niet samen kunnen en of één regel loslaten volstaat, en de
   assistent krijgt die uitleg mee. "Varianten vergelijken" legt drie roosters met een andere nadruk naast
   elkaar (evenwicht, klassen eerst, leerkrachten eerst), zonder AI. De assistent beantwoordt ook vragen over afwezigheden en
   vervangingen van een dag (vandaag, morgen of een datum), zonder opmerkingen of redenen. Nog te doen: testen met het echte model en
   de opdracht bijsturen op echte vragen.
7. **Versies en publiceren (deels klaar).** Klaar: twee roosters vergelijken, agenda-export (iCal) per klas,
   leerkracht of lokaal, en goedkeuring door de directie met opmerkingen (verplicht als de beheerder dat
   instelt), en vakanties en vrije dagen per school (de Vlaamse schoolvakanties in één klik, eigen vrije dagen
   erbij, ook halve dagen, vrije dagen voor enkele klassen zoals een uitstap of stage, en een periode met elke week dezelfde vrije dag, zoals stage op donderdag van januari tot maart) die de agenda overslaat. Een opmerking kan ook bij één les staan: de directie klikt de les aan, de les
   krijgt een teken in het rooster en de roostermaker klikt vanuit de opmerking door naar die les. Bij een nieuw
   gepubliceerd rooster leest elke leerkracht met een account in de mail en bovenaan "Mijn rooster" wat er voor
   haar of hem verandert tegenover het vorige gepubliceerde rooster (lessen op een ander moment, erbij, weg of in een
   ander lokaal), tot ze op "Gezien" klikt. Een roosterwissel (bv. na de krokusvakantie): de roostermaker publiceert
   een versie vanaf een latere datum. Tot dan blijft het huidige rooster gelden; iedereen krijgt meteen een mail met
   wat er voor hem of haar verandert, en op die dag neemt het nieuwe rooster vanzelf over. Vervangingen, Mijn dag,
   lokalen, het scherm in de leraarskamer en Lessen tellen gebruiken voor elke dag het rooster dat dan geldt.
8. **Leerkrachten betrekken (klaar).** Een leerkracht met een account ziet "Mijn rooster" en geeft zelf wensen
   door; de roostermaker neemt ze over of niet, en de leerkracht krijgt daar een mail over; een mail als het
   rooster gepubliceerd is. De roostermaker kiest een vaste periode waarin wensen doorgegeven kunnen worden, ziet
   wie al iets doorgaf en stuurt een oproep of herinnering per mail.
9. **Vervangingen (klaar, na de MVP).** Per dag melden wie afwezig is (de hele dag of een halve dag). Roostr
   toont welke lessen van het gepubliceerde rooster daardoor zonder leerkracht vallen en wie ze kan overnemen
   (aanwezig, niet zelf aan het lesgeven, liefst met een springuur, iemand die de klas kent of het vak geeft, of de
   begeleider die al in de klas staat). Per lesuur: een vervanger, opvang of de les valt weg, met een opmerking.
   Een dagoverzicht om af te drukken, en een leerkracht ziet bij "Mijn vervangingen" wat er de komende twee weken
   aan de eigen lessen verandert. Vervangers met een account krijgen een mail. Een telling per schooljaar toont wie
   al hoeveel overnam (zonder afwezigheden), en bij het kiezen zakt wie de voorbije vier weken al vaak overnam. Bovenaan
   staat de hele week: per lesdag hoeveel mensen afwezig zijn en wat nog geregeld moet worden, en "Deze week aanvullen"
   vult in één keer alle open lessen en toezichten van vandaag en de rest van de week in, eerlijk gespreid over de
   dagen (wie maandag overneemt, zakt dinsdag), en bewaart meteen. Wie afwezig is, zet bij Mijn dag per les een
   opdracht klaar; de vervanger ziet ze bij Mijn dag, in de mail en de roostermaker in de lijst. Een geheime link toont
   de vervangingen van vandaag en de volgende lesdag op een scherm in de leraarskamer (zonder aanmelden, zonder opmerkingen).
10. **Toezichten (klaar, na de MVP).** De school kiest plaatsen (speelplaats, refter, poort) met het aantal
   mensen en op welke pauzes. Roostr verdeelt de toezichten eerlijk naar de lesuren in het gepubliceerde rooster,
   liefst aan wie vlak voor of na de pauze lesgeeft en nooit twee keer op dezelfde pauze. Afdrukbaar; een
   leerkracht ziet "Mijn toezichten"; bij een afwezigheid staan de toezichten mee bij de vervangingen.
11. **Begeleiding van leerlingen (klaar, na de MVP).** Een therapeut of begeleider haalt een leerling een lesuur uit
   de klas (kine, logopedie, extra zorg). De school geeft per leerling (alleen initialen of een code) de klas, de
   begeleider, hoe vaak per week en welke vakken de leerling niet mag missen. Roostr plant de uren in het
   gepubliceerde rooster: de begeleider is vrij, de klas heeft les, nooit twee begeleidingen tegelijk voor dezelfde
   leerling, liefst op verschillende dagen en niet telkens tijdens hetzelfde vak. Een weekoverzicht per begeleider
   om af te drukken; een begeleider ziet alleen de eigen leerlingen. Bij de vervangingen staat welke begeleiding vervalt
   (de begeleider is afwezig of de klas is op uitstap), en wie op dat uur begeleidt, wordt niet als vervanger
   voorgesteld. Een groepje leerlingen uit meerdere klassen kan ook: dan zoekt Roostr een uur waarop al die klassen les hebben.
12. **Lokalen reserveren (klaar, na de MVP).** Per dag een overzicht van alle lokalen en lesuren: waar les is volgens
   het gepubliceerde rooster, wat al gereserveerd is en wat vrij is (te filteren op soort, zoals labo of computerklas).
   Elk lid reserveert een vrij lokaal voor een lesuur met een korte reden en ziet de eigen reservaties.
13. **Mijn dag (klaar, na de MVP).** Een leerkracht ziet op één pagina alles van een dag: de eigen lessen met lokaal,
   wat wegvalt (zelf afwezig, de klas op uitstap) en wie overneemt, lessen en toezichten die erbij komen, de eigen
   toezichten, begeleiding van leerlingen en reservaties van lokalen. Afdrukbaar. Beheerder, roostermaker en
   directie bekijken de dag van elke leerkracht. Een leerkracht meldt zich daar ook zelf afwezig (vandaag of later,
   zonder reden); de roostermaker ziet "zelf gemeld" bij de vervangingen en krijgt een mail. Intrekken kan zolang er nog
   niets geregeld is.
   Het toezichtrooster, de begeleiding en de vervangingen van een dag gaan ook naar een Excel-werkmap (met logo),
   voor wie verder in Excel werkt.

14. **Klassenraden (klaar, na de MVP).** De school kiest momenten (bv. drie namiddagen van 13.00 tot 17.00 uur), hoe
   lang één klassenraad duurt en hoeveel er tegelijk kunnen. Roostr verdeelt de klassen zodat niemand in twee
   klassenraden tegelijk moet zijn, zo weinig mogelijk mensen een extra keer moeten komen en zo weinig mogelijk
   mensen moeten wachten tussen hun klassenraden. Met de hand verplaatsen kan, met een waarschuwing bij een botsing.
   Afdrukbaar en naar Excel; een leerkracht ziet de eigen klassenraden, ook bij "Mijn dag", en zet ze in de eigen agenda.

15. **Oudercontact (klaar, na de MVP).** De school kiest de avond (datum, van, tot) en hoe lang een gesprek duurt, en
   vult per leerling (korte naam of code) de leerkrachten in die de ouders willen spreken, met de hand of geplakt uit
   Excel, eventueel met "liefst vroeg" of "liefst laat". Roostr zet de gesprekken zo dat geen leerkracht en geen gezin
   twee gesprekken tegelijk heeft en ouders zo weinig mogelijk wachten. Een overzicht per leerkracht, briefjes voor
   de ouders om af te drukken en Excel; een leerkracht ziet alleen de eigen gesprekken, ook bij "Mijn dag", en zet ze
   in de eigen agenda (één afspraak met de lijst van gesprekken).

16. **Examenrooster (klaar, na de MVP).** De school kiest de examenperiode (voormiddagen, en eventueel ook
   namiddagen; vakanties en weekends vallen weg) en hoeveel examens een klas per dag mag hebben. De examens komen uit
   de lessentabel (vakken met genoeg lesuren), parallelle klassen van hetzelfde leerjaar samen; met de hand toevoegen
   of weglaten kan. Roostr geeft geen klas twee examens tegelijk en spreidt ze zodat een klas zo weinig mogelijk dagen
   na elkaar examen heeft. Met de hand verplaatsen met waarschuwing, afdrukken en Excel; een leerkracht ziet de
   examens van de eigen vakken, ook bij "Mijn dag". Toezichten: elke klas met een examen krijgt een
   toezichter, eerlijk verdeeld (wie het minst had, liefst niet twee dagdelen na elkaar, nooit twee klassen
   tegelijk, niet wie dan niet op school is); met de hand te wijzigen, in Excel en bij "Mijn dag" van de
   toezichter. Lokalen: elke klas haar eigen lokaal, anders een gewoon klaslokaal waar ze in past, liefst
   telkens hetzelfde; twee klassen samen in een groot lokaal kan met de hand, Roostr kijkt na of ze erin passen.
17. **Jaarkalender (klaar, na de MVP).** Eén pagina met het hele schooljaar per maand (september tot juni):
   vakanties en vrije dagen (gearceerd als de hele school vrij is), klassenraden, het oudercontact en de
   examendagen, met een lijst eronder en het aantal lesdagen. Een leerkracht ziet met een rand wat haar of hem
   aangaat (eigen klassenraden, gesprekken, examens en toezichten) en kan de rest verbergen. Alles in één keer
   naar de eigen agenda (vakanties als hele dagen), afdrukken, en vorige of volgende schooljaren bekijken.
18. **Uitstappen en activiteiten (klaar, na de MVP).** Op de jaarkalender plant de school een uitstap, sportdag of
   schoolreis (één dag, een halve dag of tot twee weken), met de klassen die meegaan en wie begeleidt. De lessen van
   die klassen vallen weg bij Vervangingen, Mijn dag, het scherm in de leraarskamer en de lokalen; bij Vervangingen
   staat de activiteit bovenaan en meld je de begeleiders in één klik afwezig voor hun andere lessen. De begeleiders
   zien de activiteit bovenaan bij Mijn dag; de activiteit staat in de jaarkalender en in de agenda. Het scherm in de
   leraarskamer toont de activiteiten van de dag bovenaan (naam, dagdeel, klassen, begeleiders), en de assistent
   noemt ze als je vraagt naar de vervangingen van een dag.
19. **Lessen tellen (klaar, na de MVP).** Hoeveel lessen van elk vak een leerkracht of klas echt heeft tussen twee
   datums, per maand en in totaal, volgens het gepubliceerde rooster: vakanties, vrije (halve) dagen, uitstappen van
   de klas, de A- en B-week en examendagen tellen niet als les. Snelle keuzes: tot de volgende vakantie, tot de examens,
   tot het einde van het schooljaar. Af te drukken en naar Excel. Voor de jaarplanning van elke leerkracht.
20. **Agenda-abonnement (klaar, na de MVP).** Een leerkracht met een account maakt bij Mijn dag een geheime link
   en abonneert zich daarop in Outlook, Google Agenda of op de iPhone. De agenda toont de eigen dag van vorige week tot
   acht weken vooruit: lessen (met de juiste roosterversie per dag), wat wegvalt of erbij komt door vervangingen,
   toezichten, begeleiding, klassenraden, oudercontact, examens, toezichten tijdens examens, uitstappen en eigen
   lokaalreservaties. De agenda haalt dat zelf opnieuw op. Een nieuwe link maken of het abonnement uitzetten maakt de
   oude link meteen ongeldig.
21. **Dagplanning met pictogrammen (klaar, na de MVP).** Voor het buitengewoon onderwijs: de dag van een klas zoals de
   leerlingen hem zien, met een pictogram per vak, de speeltijden, de middagpauze en "naar huis". Wat vandaag anders is
   (een vervanger, studie, een les die wegvalt, een uitstap, stage, een examen) staat er duidelijk bij, zonder notities.
   Op een geheime link voor het digibord in de klas (groot, met wat nu bezig is, elke minuut bijgewerkt) en als
   weekrooster met pictogrammen om af te drukken. Roostr kiest het pictogram uit de naam van het vak; de school kan
   per vak een ander kiezen. De pictogrammen zijn eigen tekeningen.
22. **Overzicht van de lesuitval (klaar, na de MVP).** Voor de directie: over een periode (standaard het schooljaar tot
   vandaag) hoeveel lesuren een afwezige leerkracht hadden en wat ermee gebeurde (vervanger of collega, studie of opvang,
   valt weg, niet geregeld), tegenover de geplande lesuren. Per maand, per klas en per vak, af te drukken en naar Excel.
   Bewust zonder wie afwezig was.
23. **Vorige versies van de gegevens (klaar, na de MVP).** Bij elke keer bewaren houdt Roostr de versie ervoor bij (de
   laatste 50), met wie ze bewaarde en wanneer, en in gewone taal wat er veranderde ("2 lesopdrachten erbij, de
   dagindeling gewijzigd"). Een vorige versie terugzetten is zelf een nieuwe versie, dus ook dat kan weer ongedaan.
24. **Als app op het startscherm (klaar, na de MVP).** Roostr heeft een webapp-manifest met pictogrammen: op een telefoon
   of laptop zet je het met "Zet op beginscherm" of "Installeren" als app neer, die opent bij je scholen. Mijn dag en
   Mijn week werken ook offline (punt 76).
25. **Deurbordje per lokaal (klaar, na de MVP).** Dezelfde geheime link als het digibord toont voor een lokaal wat er
   vandaag gebeurt: welke klas er les heeft en bij wie (met de vervanger), een examen met de toezichter, een reservatie,
   en wanneer het lokaal vrij is. Bovenaan groot of het nu bezet of vrij is en wat daarna komt. Voor een scherm of
   tablet aan de deur.
26. **Export in het formaat van Untis (klaar, na de MVP).** Bij Rooster, Exporteren: een zip met de DIF-bestanden van
   Untis (GPU001 het rooster, GPU002 tot GPU006 de gegevens), om het rooster in te lezen in een schoolplatform of
   programma dat Untis kent (bv. het lesrooster van Smartschool of Informat). Elke leerkracht heeft een code (afkorting
   of roostercode) bij Gegevens; leeg maakt Roostr er een uit de naam. Getest door de bestanden terug in Roostr in te
   lezen, niet in Smartschool of Informat zelf. Een echte koppeling met die platformen blijft buiten de MVP.
27. **Waar is wie? (klaar, na de MVP).** Per lesuur van een dag (standaard het lesuur van nu) voor elke klas en elke
   leerkracht waar ze zijn: welk lokaal, welk vak, bij wie, met de vervangingen, examens, uitstappen en afwezigheden van
   die dag, ook therapeuten of begeleiders die een leerling uit de les halen. Met een zoekveld, voor het secretariaat of wie een collega zoekt. De link "Team" staat nu rechts bovenaan.
28. **Toegankelijkheid (klaar, na de MVP).** Een browsertest kijkt elke pagina na met axe-core op de regels van WCAG 2.1
   A en AA (ook de onderdelen van Gegevens, het digibord, het deurbordje en drie pagina's op een telefoon). Verbeterd:
   het contrast van de vakkleuren in het rooster (minstens 5:1), het rooster als echte tabel voor een schermlezer (rijen
   met een kop), en knoppen waarvan de naam de zichtbare tekst bevat. Een automatische controle vindt niet alles: een
   test met een echte schermlezer is nog niet gebeurd (met alleen het toetsenbord wel, zie 75).
29. **Lesverdeling (klaar, na de MVP).** Voor wie het rooster publiceert: per leerkracht de lessen (vak, klas, lesuren,
   samen met wie), het totaal tegenover de opdracht, de toezichten en de begeleiding van leerlingen; per klas de lesuren
   tegenover de lesuren op school en de vakken zonder leerkracht. Af te drukken (elke leerkracht een eigen stuk, om de
   opdracht mee te geven) en naar Excel. Te vinden bij Gegevens.
30. **Overleg (klaar, na de MVP).** Een vast lesuur per week waarop een groep collega's samen vrij is: het MDO van een
   klasteam (in één klik: wie in de klas lesgeeft of er leerlingen begeleidt), een vakgroep of een werkgroep. Roostr stelt
   uren voor waarop iedereen vrij is (liefst in een springuur of aansluitend bij de lessen), zegt bij de andere uren wie
   niet kan, en houdt de gekozen uren vrij in elk nieuw rooster. Het overleg staat in het rooster van de leerkracht,
   Mijn dag, het agenda-abonnement en Waar is wie?, en wie vergadert krijgt geen vervanging voorgesteld.
31. **Permanentie (klaar, na de MVP).** Op dezelfde pagina: collega's die een aantal uren per week klaarstaan om te
   vervangen. Roostr verdeelt die uren over hun vrije lesuren, liefst verspreid zodat zo veel mogelijk uren gedekt zijn,
   en houdt ze vrij in een nieuw rooster. Bij een afwezigheid komt wie permanentie heeft bovenaan de voorstellen.
32. **Weekrooster van een leerling (klaar, na de MVP).** Bij de begeleiding: het weekrooster van de klas met
   pictogrammen, met de kine, logopedie of zorg van die leerling erin en de les die de leerling dan mist doorstreept.
   Om af te drukken voor de leerling of de ouders. Een begeleider ziet alleen het weekrooster van de eigen leerlingen.
33. **Keuzevakken indelen (klaar, na de MVP).** Bij de lesopdrachten: plak per leerling een code, de klas en de gekozen
   vakken. Roostr verdeelt de keuzevakken over zo weinig mogelijk blokken zodat geen leerling twee keuzes in hetzelfde
   blok heeft, splitst te grote groepen, en zet elk blok als cluster in de lesopdrachten (nog zonder leerkracht). De
   keuzes van de leerlingen worden niet bewaard.
34. **Logo van de school (klaar, na de MVP).** Bij Team kiest een beheerder het logo van de school (PNG, JPEG, SVG of
   WebP). De browser verkleint het tot hoogstens 480 bij 160 pixels; de server bewaart alleen PNG of JPEG. Het logo
   staat bovenaan de afgedrukte roosters, op het scherm in de leraarskamer, het digibord, het deurbordje en bij Mijn
   scholen.
35. **Rooster voor ouders en leerlingen (klaar, na de MVP).** Bij Team maakt wie het rooster publiceert een geheime
   link met het weekrooster van elke klas, zonder aanmelden: voor de website van de school of een bericht aan de
   ouders. Vorige en volgende week, de vrije dagen erbij, een roosterwissel telt vanaf zijn datum; op een telefoon
   staan de dagen onder elkaar. De school kiest of de namen van de leerkrachten erop staan. Er staan geen
   afwezigheden, vervangingen, opmerkingen of leerlingen op.
36. **Hulp (klaar, na de MVP).** Een hulppagina (/hulp, ook zonder account) met korte uitleg per onderdeel in de
   woorden die op de knoppen staan, per thema en met een zoekveld. Vanuit een school brengt elke uitleg je naar de
   juiste pagina. De link "Hulp" staat in de bovenbalk.
37. **Volgend schooljaar voorbereiden (klaar, na de MVP).** Bij Team maakt wie de gegevens bewerkt een kopie van de
   school voor het volgende schooljaar: gegevens, logo, pictogrammen en (naar keuze) het team met dezelfde rollen en
   koppelingen. De vrije dagen van dit jaar gaan niet mee; de Vlaamse schoolvakanties van het nieuwe jaar wel, naar
   keuze. Roosters en de dagelijkse werking blijven bij de oude school, die gewoon blijft gelden.
38. **Demoschool voor het buitengewoon secundair (klaar, na de MVP).** Bij een nieuwe school kan je naast de demo van
   de 1ste graad een verzonnen BuSO-school kiezen (OV3, 4 klassen): PAV bij de klastitularis, ateliers en verzorging
   in blokken van vier lesuren, een opvoeder bij sociale vaardigheden, een kinesist en een logopedist zonder lessen
   (voor de begeleiding), een deeltijdse leerkracht en een klas die op donderdag op stage is.
39. **Meldingen (klaar, na de MVP).** Naast de mails (en in de plaats ervan als de school geen mailserver heeft)
   zet Roostr een melding klaar bij Meldingen in de bovenbalk, met het aantal ongelezen: een nieuwe vervanging (met
   wat en wanneer), een beslissing over je wensen, een nieuw rooster of een roosterwissel, een collega die zich zelf
   afwezig meldt (zonder de opmerking) en een vraag of beslissing over goedkeuring. Meldingen blijven 60 dagen.
40. **Samen aan de gegevens werken (klaar, na de MVP).** Werken twee collega's tegelijk aan de gegevens, dan ziet
   elk bovenaan dat de ander ook bezig is. Wie als tweede bewaart, verliest niets meer: Roostr voegt beide versies samen
   per leerkracht, klas, lokaal en lesopdracht (en daarbinnen per veld). Alleen wat jullie allebei anders wijzigden,
   vraagt een keuze, standaard de eigen versie. Wie zelf niets gewijzigd heeft, ziet de wijzigingen van een collega
   binnen de 20 seconden verschijnen, met wat er veranderde. Ook een tweede tabblad van jezelf wordt zo samengevoegd.
41. **Lessen verschuiven bij een afwezigheid (klaar, na de MVP).** Valt bij Vervangingen een lesuur van een klas
   midden op de dag weg, dan stelt Roostr voor om het eerste of laatste lesuur van die klas naar dat uur te schuiven
   (met een leerkracht die dan vrij is en een vrij lokaal): de klas begint later of is vroeger klaar in plaats van een
   uur studie. Alleen voor die dag; Mijn dag, het digibord, het scherm in de leraarskamer, Waar is wie?, de lokalen,
   het agenda-abonnement en de lesuitval tonen de les op haar nieuwe uur, en de leerkracht krijgt bericht.
42. **Lokaal niet beschikbaar op een dag (klaar, na de MVP).** Bij Vervangingen kies je een lokaal dat vandaag bezet of
   buiten gebruik is; Roostr toont per les die er staat de vrije lokalen (eerst dezelfde soort, groot genoeg) en vult
   ze in één klik in. Alleen voor die dag, ook zonder afwezige leerkracht; Mijn dag, het digibord, het deurbordje, het
   scherm in de leraarskamer en Waar is wie? tonen het andere lokaal, en de leerkracht krijgt bericht.
43. **Voormiddag of namiddag per les (klaar, na de MVP).** Bij een lesopdracht kies je "liefst voormiddag",
   "liefst namiddag", "alleen voormiddag" of "alleen namiddag" (bv. praktijk alleen in de namiddag, wiskunde liefst
   in de voormiddag). De solver volgt het als voorkeur of als harde regel, Kwaliteit telt de lesuren buiten de
   voorkeur per klas, zelf plannen legt uit waarom een les niet naar de namiddag mag, en het staat als kolom
   "Moment" in Excel (ook "vm", "nm" of "alleen nm" wordt herkend). De assistent kan het voorstellen.
44. **Hoogstens zoveel lesuren na elkaar (klaar, na de MVP).** Per leerkracht een maximum aantal lesuren na elkaar
   (harde regel). De middagpauze onderbreekt de reeks, een korte pauze niet. Ook in Excel ("Max na elkaar"), bij zelf
   plannen met uitleg, en als voorstel van de assistent.
45. **Schermen aan de muur blijven werken zonder internet (klaar, na de MVP).** Het scherm in de leraarskamer, het
   digibord en het deurbordje vragen eerst of Roostr bereikbaar is voor ze verversen. Zonder verbinding blijft wat er
   stond staan, met een rode balk "Niet bijgewerkt sinds …"; daarna werkt het scherm zich vanzelf weer bij (voordien
   toonde de browser een foutpagina tot iemand de pagina opnieuw laadde). Na vijf minuten zonder verversing laadt een
   scherm met internet de pagina helemaal opnieuw, bv. na een nieuwe versie van Roostr.
46. **Lessen overdragen (klaar, na de MVP).** Bij Leerkrachten geeft "Overdragen" alle lesopdrachten van een leerkracht
   in één keer aan een andere of een nieuwe leerkracht (bv. een interim of wie de opdracht overneemt), eventueel met de
   vorige leerkracht uit de lijst. De lessen blijven op hun plaats in het rooster.
47. **Interim voor een langere afwezigheid (klaar, na de MVP).** Bij Vervangingen meld je een leerkracht afwezig tot
   een datum (tot ongeveer een half schooljaar) en kies je een interim: die neemt elke lesdag alle lessen en toezichten
   van die collega over op de uren dat het kan (een nieuwe interim komt er meteen bij de leerkrachten bij), ook waar al een andere vervanger stond (opvang of een les die wegvalt
   blijft). Wat de interim niet kan, blijft open. De interim krijgt één bericht voor de hele periode en telt niet mee
   bij wie het meest overnam. "Terug vanaf deze dag" haalt een afwezigheid in één keer weg op alle dagen erna.
48. **Bericht als een vervanging wegvalt (klaar, na de MVP).** Wie een vervanging verliest (de les valt weg, een
   collega of interim neemt over, of de afwezige is er toch), krijgt een melding en een mail met wat en wanneer, zodat
   niemand voor niets komt. Over meerdere dagen (een interim, "Terug vanaf deze dag") is dat één bericht per persoon.
   Meldingen voor vervangers gaan nu ook zonder mailserver en zonder het vinkje voor de mail.
49. **Meldingen als pushbericht (klaar, na de MVP).** Bij Meldingen zet een leerkracht met "Aanzetten op dit
   toestel" pushberichten aan: een nieuwe vervanging, een vervanging die wegvalt of een nieuw rooster verschijnt dan
   op de telefoon of computer, ook als Roostr niet open staat. Een tik opent de juiste pagina. Werkt zonder extra
   instellingen (Roostr maakt zelf de sleutels). Met "Testbericht sturen" zie je meteen of het op je toestel werkt.
   Getest met een nagebootste pushdienst, nog niet op echte toestellen.
50. **Zelf kiezen welke pushberichten (klaar, na de MVP).** Bij Meldingen vinkt elke collega per soort aan of uit
   wat als pushbericht komt (vervanging, wensen, nieuw rooster, afwezigheid, goedkeuring), en kan 's avonds en
   's nachts (21 tot 7 uur) stil houden. De meldingen zelf blijven altijd in Roostr staan.
51. **Snel naar (klaar, na de MVP).** Met Zoeken in de bovenbalk, Ctrl+K of / spring je naar het rooster van een
   klas, leerkracht of lokaal, naar elke pagina of naar een uitleg bij de hulp. Hoofdletters, accenten en punten maken
   niet uit, en pagina's vind je ook met andere woorden (ziek, kine, vakantie). De bovenbalk en het zoekveld halen hun
   pagina's uit één lijst.
52. **Mijn week (klaar, na de MVP).** Bij Mijn dag toont "Hele week" de lesdagen van de week naast elkaar: lessen,
   overnames, toezichten, overleg en activiteiten, met wat wegvalt en wat erbij komt, een zin over de hele week en
   vakanties. Met het rooster dat op elke dag geldt (ook na een roosterwissel). Wie vervangingen regelt, bekijkt de
   week van elke leerkracht.
53. **Nieuw in Roostr (klaar, na de MVP).** Bovenaan de hulppagina staat in een paar woorden wat er onlangs bijkwam,
   met een link naar de juiste pagina van de school (`web/src/lib/whats-new.ts`).
54. **Niet voor één lesuur naar school (klaar, na de MVP).** Nieuwe zachte regel: elke dag waarop een leerkracht maar
   één lesuur heeft, kost 4 strafpunten (bij Voorkeuren te kiezen, 0 zet ze uit). De solver, Kwaliteit (kolom "Dagen
   met één lesuur" per leerkracht), zelf plannen, varianten vergelijken en de assistent tellen ze op dezelfde manier.
55. **Een hele klas vastzetten (klaar, na de MVP).** Bij Zelf plannen zet "Alle lessen van 1A vastzetten" elke les
   van de klas, leerkracht of het lokaal op het scherm in één keer vast (of weer los), om dat deel te houden en de rest
   opnieuw te laten berekenen.
56. **Verzamelrooster (klaar, na de MVP).** Afdrukken kan ook alle leerkrachten of alle klassen onder elkaar op één
   liggend blad zetten: per lesuur de klas (bij leerkrachten) of het vak met de code van de leerkracht (bij klassen).
57. **Een dag ertussen (klaar, na de MVP).** Nieuwe zachte regel: een vak van 2 of 3 keer per week staat liefst niet
   op twee dagen na elkaar (2 strafpunten per keer, bij Voorkeuren te kiezen). Solver, Kwaliteit (kolom per klas),
   zelf plannen, varianten en de assistent tellen het gelijk.
58. **Lesuren ruilen (klaar, na de MVP).** Op Mijn dag vraagt een leerkracht een collega van dezelfde klas om op één dag
   twee lessen van uur te wisselen. De collega krijgt een melding en aanvaardt of weigert; na aanvaarden staan beide
   lessen op hun nieuwe uur en ziet de roostermaker de ruil bij de vervangingen. Beide leerkrachten (en de roostermaker)
   kunnen de ruil terugzetten.
59. **Toetsenkalender (klaar, na de MVP).** Per klas en per week zien welke toetsen en taken gepland zijn. Een leerkracht
   plant voor de eigen klassen; de school kiest hoeveel toetsen een klas hoogstens per dag en per week krijgt, en de
   roostermaker kan die grens bewust overschrijden. Eigen toetsen staan op Mijn dag en in het agenda-abonnement; de toetsen
   van een klas staan op het digibord en op het weekrooster voor ouders en leerlingen. De school kan periodes toetsvrij
   maken (bv. de week voor de examens).
60. **Een vrije halve dag (klaar, na de MVP).** Bij een leerkracht vul je in hoeveel voormiddagen of namiddagen per
   week die liefst zonder les heeft. Nieuwe zachte regel (5 strafpunten per halve dag die ontbreekt), gelijk geteld in
   de solver, Kwaliteit, zelf plannen, varianten en de assistent; ook in Excel en bij het plakken.
61. **Een klas liever geen les (klaar, na de MVP).** Naast "niet op school" kan een klas lesuren hebben waarop ze liefst
   geen les heeft (bv. de eerste graad niet het 8ste lesuur). Dat telt als een wens, net als bij een leerkracht: in de
   solver, Kwaliteit, zelf plannen, Excel, plakken en als voorstel van de assistent.
62. **Een lokaal dat niet altijd beschikbaar is (klaar, na de MVP).** Een lokaal kan elke week op vaste lesuren niet te
   gebruiken zijn, bv. een sporthal die de gemeente of een andere school dan gebruikt. Harde regel in de solver (ook in
   de berekening in twee stappen en in de uitleg bij botsende regels), bij zelf plannen, lokalen reserveren, een ander
   lokaal voor een dag en lessen verschuiven; ook in Excel en bij plakken.
63. **Een vak nooit op bepaalde lesuren (klaar, na de MVP).** Per lesopdracht vink je lesuren aan waarop ze op geen
   enkele dag mag staan (bv. LO niet meteen na de middag). Harde regel in de solver, met uitleg bij botsende regels en
   in de voorcontrole; zelf plannen, lessen verschuiven en ruilen houden er rekening mee; kolom "Niet op lesuur" in
   Excel; voorstel van de assistent.
64. **Een vak nooit op bepaalde dagen (klaar, na de MVP).** In dezelfde kolom "Niet op" vink je ook dagen aan (bv.
   zwemmen niet op maandag). Harde regel in de solver, met uitleg bij botsende regels en in de voorcontrole; zelf
   plannen meldt een botsing; kolom "Niet op dag" in Excel; voorstel van de assistent. De dagindeling aanpassen laat
   ook wensen van klassen, dichte lokalen en "niet op" meeschuiven.
65. **Lessen op een aparte dag (klaar, na de MVP).** Lesopdrachten van een klas met dezelfde naam in de kolom "Aparte
   dag" (bv. sport voor LO en zwemmen) staan nooit op dezelfde dag. Harde regel in de solver, met voorcontrole (te veel
   lessen voor het aantal dagen, vastgezet op dezelfde dag) en uitleg bij botsende regels; zelf plannen meldt een
   botsing; kolom in Excel en plakken; voorstel van de assistent.
66. **Een voorspelbaar rooster (klaar, na de MVP).** Nieuwe zachte regel "Vak niet elke dag op hetzelfde lesuur" bij
   Voorkeuren (standaard 0): een vak staat dan zoveel mogelijk elke dag op hetzelfde lesuur, zoals
   leerlingen met autisme het best kunnen volgen. In de solver, het narekenen, Kwaliteit, varianten, vergelijken en de
   assistent.
67. **De dag begint bij de klastitularis (klaar, na de MVP).** Elke klas kan een klastitularis krijgen (Gegevens,
   Klassen; ook in Excel en plakken, en als voorstel van de assistent). Nieuwe zachte regel "Dag begint niet bij de
   klastitularis" bij Voorkeuren (standaard 0, in de BuSO-demo 3): elke lesdag van de klas begint dan liefst met een les
   van de titularis, zoals in het buitengewoon onderwijs vaak gewenst is. Een leerkracht verwijderen haalt de titularis
   weg; lessen overdragen geeft de klas ook de nieuwe titularis.
68. **Klassen met busvervoer (klaar, na de MVP).** Vinkje "Busvervoer" per klas (Gegevens, Klassen; ook in Excel en
   plakken, en als voorstel van de assistent): elke dag les op het eerste en het laatste lesuur waarop de klas op school
   is, omdat de bus op een vast uur komt. Harde regel in de solver met voorcontrole (te weinig lesuren) en uitleg bij
   botsende regels; zelf plannen meldt een botsing.
69. **Opvang bij springuren (klaar, na de MVP).** Bij Toezichten staat elk springuur van een klas in het gepubliceerde
   rooster. "Verdeel de opvang" kiest eerlijk een collega die dan vrij is, liefst iemand die de klas les geeft of net
   ervoor of erna lesgeeft. De opvang staat op Mijn dag, bij "Jouw toezichten" en in Excel.
70. **Opvang bij afwezigheid (klaar, na de MVP).** Is wie een klas opvangt tijdens een springuur afwezig, dan staat
   die opvang bij Vervangingen. "Vul de beste vervangers in" kiest een collega die dan vrij is (ook over meerdere
   dagen), en wie een klas opvangt wordt op dat uur niet als vervanger voorgesteld. De opvang staat op Mijn dag van wie
   overneemt, in de mail, op het scherm in de leraarskamer, in Excel en in de telling over het schooljaar.
71. **Toezicht na de laatste les (klaar, na de MVP).** Een plaats bij Toezichten kan ook toezicht na de laatste les van
   elke dag krijgen (bv. aan de bus, ook op woensdag na de middag): "Alleen na de laatste les" of een vinkje per dag, en
   een nieuwe plaats "Bus" staat er meteen zo. Verdeel eerlijk kiest liefst wie het laatste lesuur geeft; vervangingen,
   Mijn dag, Excel en de agenda houden er rekening mee.
72. **Oude Excel-bestanden (klaar, na de MVP).** Bij Gegevens kan je naast een .xlsx ook een oud .xls-bestand (Excel 97
   tot 2003) kiezen, voor één tabel of de hele school. Roostr leest het in de browser, zonder extra bibliotheek. Getest
   met bestanden uit LibreOffice, nog niet met een bestand uit Microsoft Excel zelf.
73. **Excel-sjabloon met uitleg (klaar, na de MVP).** Bij "Hele school inlezen uit Excel" download je een leeg
   sjabloon of een voorbeeld (secundair of buitengewoon secundair). Een tabblad Uitleg zegt in welke volgorde je
   invult en wat elke kolom betekent; klik je in Excel in een cel, dan staat de uitleg erbij, en bij kolommen zoals
   Leerkracht, Klas, Moment, Busvervoer of Dag kies je uit een lijst (iets anders typen mag ook). Ook "Alle gegevens
   downloaden" krijgt die uitleg. Voor wie vanaf nul in Excel begint.
74. **Raad bij weinig rekenkracht (klaar, na de MVP).** De rekendienst meet hoeveel rekenkracht een berekening kreeg.
   Was dat weinig (bv. een gratis server met een tiende van een processor) en is het rooster niet bewezen het beste,
   dan zegt Roostr dat onder het resultaat, met een knop om grondiger opnieuw te rekenen.
75. **Alles met het toetsenbord (klaar, na de MVP).** Een browsertest doet zonder muis wat een roostermaker doet:
   aanmelden, een school maken, een rooster berekenen, een les verplaatsen en vensters openen en sluiten, en kijkt bij
   elke stap of je ziet waar de focus staat. Verbeterd: alle vensters (importeren, wensen, vergelijken, varianten,
   overdragen …) houden de focus vast, sluiten met Escape en geven de focus terug aan de knop; een leeg lesuur is bij
   het verplaatsen met Tab en Enter te kiezen; een link "Naar de inhoud" springt voorbij de navigatie; en na het
   wisselen van pagina begint de focus weer bovenaan.
76. **Mijn dag zonder internet (klaar, na de MVP).** Een leerkracht die Mijn dag of Mijn week een keer opende, ziet die
   ook zonder verbinding (een lokaal zonder wifi, de bus), met bovenaan dat het een bewaarde versie is en van wanneer.
   Een andere datum toont de laatst bewaarde dag; een pagina die nooit geopend werd, zegt dat eerlijk. Alleen die twee
   pagina's worden op het toestel bewaard (de laatste twintig), en afmelden wist ze.
77. **Personeelslijst uit het schoolplatform (klaar, na de MVP).** Bij Leerkrachten mag je een lijst gebruikers plakken
   of inlezen waarin voornaam en naam in aparte kolommen staan: Roostr maakt er "An Peeters" van. Rijen met de rol
   leerling of ouder slaat het over, met één melding. Nog niet getest met een echte export uit Smartschool.
78. **Back-up van een school (klaar, na de MVP).** Een beheerder downloadt bij Team alles van de school in één
   JSON-bestand: gegevens, roosterversies met opmerkingen, vervangingen, toezichten, begeleiding, overleg,
   klassenraden, oudercontact, examens, activiteiten, toetsen, reservaties, logo en team. Bij Mijn scholen zet je het
   terug als een nieuwe school, ook op een andere installatie (bv. als de gratis database verloopt). Elk onderdeel
   wordt nagekeken zoals bij het bewaren; wat niet klopt, valt weg en Roostr zegt wat. Bij Team staat wanneer de
   laatste back-up was; op een server zonder reservekopieën (`ROOSTR_BACKUP_REMINDER_DAYS`, 7 op de gratis server)
   herinnert een balk op het rooster de beheerder eraan.
79. **Beveiligingskoppen (klaar, na de MVP).** Elke pagina zegt de browser dat ze niet in een kader van een
   andere site mag (tegen clickjacking), dat bestanden niet anders gelezen worden dan hun type (nosniff) en dat
   een geheime link niet via de Referer naar een andere site lekt. Alleen het scherm voor de leraarskamer, het
   digibord of deurbordje en het rooster voor ouders mogen in een kader, zodat een school ze in haar eigen
   website of schermsoftware kan tonen. Op de server (HTTPS) ook HSTS.
80. **Stagebezoeken (klaar, na de MVP).** Bij Stages staat per leerling (initialen of een code) de stageplaats met
   gemeente, de periode, de stagedagen en de stagebegeleider. Roostr stelt bezoeken voor op momenten waarop de
   begeleider lang genoeg vrij is (geen les, geen activiteit, niet onbeschikbaar), verspreid over de stage, met
   bezoeken in dezelfde gemeente op dezelfde dag na elkaar. Een gepland rooster vanaf een datum telt mee. De
   bezoeken staan bij Mijn dag en in het agenda-abonnement, en wie op bezoek is, krijgt geen vervanging of ruil
   voorgesteld. Bij "Waar is wie?" staat de begeleider op stagebezoek (klas en stageplaats, niet de leerling).
   Stages en bezoeken naar Excel. Wordt de begeleider afwezig gemeld, dan tonen Vervangingen en Stages welk bezoek
   verzet moet worden (en op die dag stelt Roostr geen bezoek voor). Een stagelijst plak je in één keer uit Excel.
   Zit in de back-up.
81. **Weekrooster van een leerling op stage (klaar, na de MVP).** Bij Stages opent "Weekrooster" het rooster van de
   klas met op de stagedagen de stage (stageplaats en gemeente) in de plaats van de lessen, die doorstreept staan.
   De begeleiding van dezelfde leerling staat er ook in, behalve op een stagedag. Een stage die nog moet beginnen
   telt mee, een voorbije niet. De stagebegeleider mag het weekrooster zien, net als wie de begeleiding regelt.
82. **Begeleiding en stage samen (klaar, na de MVP).** Op een dag waarop een leerling op stage is, valt de begeleiding
   van die leerling weg (bij Vervangingen, Mijn dag en Waar is wie?) en is de begeleider vrij om te vervangen of te
   ruilen. Bij Begeleiding staat de stage bij de leerling, en Plan alles in stelt geen uur voor op een stagedag; een
   uur dat er al staat, blijft staan (een stage duurt vaak maar enkele weken).
83. **Stagedagen tellen (klaar, na de MVP).** Bij elke stage staat hoeveel stagedagen er zijn (zonder vakanties en
   dagen zonder school) en hoeveel daarvan nog komen; ook als kolom "Stagedagen" in Excel.
84. **Hoe vol de week van een begeleider is (klaar, na de MVP).** In het weekoverzicht per begeleider staat hoeveel
   uren begeleiding ingepland zijn (van hoeveel gevraagd), de eigen lesuren en, als die ingevuld is, de opdracht:
   samen meer, minder of precies de opdracht. Handig voor kine, logo en zorg in het buitengewoon onderwijs.
85. **Begeleiding plakken uit Excel (klaar, na de MVP).** Bij Begeleiding plak je een lijst uit Excel: leerling
   (initialen of een code), klas (een groepje: "1A en 1B"), begeleider (naam of code), keer per week en vakken die de
   leerling niet mag missen. Met of zonder kopregel; fouten en dubbels worden per rij gemeld, de goede rijen komen erbij.
86. **Wie er niet in je les is (klaar, na de MVP).** Bij Mijn dag en Mijn week staat bij een les welke leerlingen dan
   bij begeleiding zijn (en bij wie) of op stage, met initialen. Ook voor wie de les vervangt. Begeleiding die niet
   doorgaat (begeleider afwezig, leerling op stage) telt niet. Niet in het agenda-abonnement, dat bij Google of
   Microsoft terechtkomt.
87. **Stages als volgende stap (klaar, na de MVP).** Na het publiceren toont "Wat nu?" ook Stages, als de school er een
   teken van heeft: een vak met "stage" in de naam of een klas die een hele lesdag niet op school is (een vaste
   stagedag), of als er al stages staan.
88. **De BuSO-demo met begeleiding en stages (klaar, na de MVP).** Een nieuwe school met de demo voor het buitengewoon
   secundair krijgt drie begeleidingen (kine en logo, verzonnen initialen) en twee stages van 3VZ op donderdag, die over
   twee weken beginnen. Zo tonen Begeleiding en Stages meteen hoe ze werken; uren en bezoeken plant Roostr zodra er
   een gepubliceerd rooster is.
89. **Een leeg Excel-blad om in te vullen (klaar, na de MVP).** Bij Stages en Begeleiding geeft "Leeg Excel-blad" een
   werkmap met de kolommen die het plakken herkent en een blad Uitleg per kolom. Invullen in Excel, kopiëren met de
   kopregel en plakken in Roostr.
90. **Per leerling (klaar, na de MVP).** Bij Begeleiding staat elke leerling (of elk groepje) één keer, met alle
   begeleiding (bij wie, hoeveel keer per week) en de stages die nog niet voorbij zijn, en een link naar het
   weekrooster. Dezelfde initialen in dezelfde klas horen samen.
91. **Alle weekroosters van een klas (klaar, na de MVP).** Bij Per leerling drukt een link per klas de
   weekroosters van alle leerlingen van die klas met begeleiding of een stage in één keer af, elk op een eigen blad.
   Een groepje uit meer klassen hoort bij geen enkele klas.
92. **Een vast lokaal voor de begeleiding (klaar, na de MVP).** Per begeleiding een lokaal (bv. het kinelokaal):
   Plan alles in kiest geen uur waarop er les is in dat lokaal of al een andere begeleiding. Het lokaal staat in het
   weekrooster van de leerling, Mijn dag, Waar is wie?, de agenda en Excel, en kan mee geplakt worden. Bij Lokalen
   reserveren, in het rooster van het lokaal en op het deurbordje is het lokaal dan bezet (met de begeleider, zonder
   de leerling; is de begeleider afwezig, dan is het op het deurbordje vrij).
93. **Begeleiding in de klas (klaar, na de MVP).** Een begeleiding kan ook in de klas, tijdens de les: de leerling
   mist niets, dus elk lesuur van de klas kan. De leerkracht ziet bij Mijn dag wie er in de les komt (zonder de leerling).
94. **Welke lessen een leerling mist (klaar, na de MVP).** Per leerling en op het weekrooster: per vak hoeveel lesuren
   de leerling per week mist door begeleiding buiten de klas, tegenover de lesuren van de klas. De helft of meer is
   gemarkeerd, om met het MDO te bespreken. Plan alles in vermijdt dat een leerling de helft van een vak mist en telt
   wat de leerling al mist bij een andere begeleider mee. Naar Excel heeft een blad Per leerling voor het MDO.
95. **Niet altijd op school (klaar, na de MVP).** Bij Begeleiding: leerlingen die op vaste lesuren niet op school
   zijn (deeltijds, later beginnen, vroeger naar huis), met alleen initialen, klas en lesuren. Geen begeleiding op die
   uren; het weekrooster van de leerling (ook zonder begeleiding, `?niet=`) en Mijn dag tonen het. Kolom `away` in
   `care_plan` (migratie 0032). Plakken uit Excel met één rij per leerling en dag (Van lesuur, Tot lesuur).
96. **Dezelfde leerling herkennen (klaar, na de MVP).** Hoofdletters, spaties en punten tellen niet mee bij het
   herkennen van een leerling (`studentKey` in `lib/students.ts`): C.D. en CD in dezelfde klas zijn dezelfde leerling
   in Per leerling, het weekrooster, Plan alles in, stages en het plakken. Bij Begeleiding, Niet altijd op school en
   Stages stelt Roostr de initialen voor die het al kent in de gekozen klas, en zegt het wanneer een leerling anders
   geschreven wordt dan eerder (met een knop om de bekende schrijfwijze over te nemen). De BuSO-demo heeft ook een
   leerling die op maandagvoormiddag niet op school is.
97. **Begeleiding van twee lesuren na elkaar (klaar, na de MVP).** Per begeleiding "Telkens 2 lesuren na elkaar"
   (`pair` op CareItem, geen migratie): elk uur blijft een eigen CareSlot, dus weekrooster, Mijn dag, agenda en
   vervangingen werken zoals voor één uur. Plan alles in en de keuzes zoeken twee lesuren na elkaar zonder middagpauze
   ertussen; een uur zonder partner wordt gemeld en bij opnieuw inplannen vervangen. Kolom Na elkaar bij het plakken.
98. **Begeleiding met veel leerlingen (klaar, na de MVP).** Vanaf vier begeleidingen staat boven de lijst een
   zoekveld voor initialen (zonder punten of spaties) en een keuze per begeleider en per klas. Zolang er iets niet
   bewaard is, blijft de balk met Begeleiding bewaren onderaan het scherm staan. Bij een bewaarde begeleiding staan klas, lokaal
   en vakken ingeklapt onder "Klas, lokaal en vakken", met in één regel wat er ingesteld is; een nieuwe staat open.
99. **Stages met veel leerlingen (klaar, na de MVP).** Vanaf vier stages zoeken op leerling of stageplaats en tonen
   per stagebegeleider of klas; voorbije stages zijn verborgen tot je "Ook voorbije stages" aanvinkt. Niet bewaard:
   Stages bewaren blijft onderaan het scherm staan.
100. **Begeleiding die maar een tijd loopt (klaar, na de MVP).** Per begeleiding optioneel "Loopt van … tot en
   met …" (`from`/`until` op CareItem, geen migratie). `carePlanOn(plan, datum)` laat alleen wat op die datum loopt:
   Mijn dag, Waar is wie?, vervangingen (de begeleider is anders vrij), Lokalen en het deurbordje, en de agenda
   (reeks binnen de datums). Begeleidingen die nooit tegelijk lopen, botsen niet op hetzelfde uur. Een voorbije
   begeleiding is gemarkeerd en staat niet meer in het weekrooster of bij het rooster van de begeleider. Plakken uit
   Excel met de kolommen Van en Tot; Naar Excel heeft een kolom Loopt. De BuSO-demo heeft hippotherapie voor I.J. (2GR):
   twee lesuren na elkaar, alleen tijdens de stageperiode.
101. **Leerlingen van jouw klas (klaar, na de MVP).** Een leerkracht die klastitularis is (bij Gegevens, Klassen)
   ziet bij Begeleiding ook de leerlingen van de eigen klas: bij wie en wanneer ze begeleiding hebben, hun stages en
   de uren dat ze niet op school zijn, met hun weekrooster en alle weekroosters van de klas om af te drukken. Alleen
   bekijken. De server stuurt alleen die gegevens mee (`onlyClasses`, `titularClassIds` in care.ts); van de stages
   krijgt wie de begeleiding niet regelt nu alleen die van de eigen leerlingen en de eigen klas (`stagesFor`).
102. **Jouw klas vandaag (klaar, na de MVP).** Bij Mijn dag ziet de klastitularis onder de eigen dag welke
   leerlingen van de klas die dag begeleiding hebben (bij wie, welke lesuren, in of uit de klas, of dat het wegvalt
   omdat de begeleider afwezig is), op stage zijn of niet op school zijn, ook buiten de eigen lessen
   (`classToday` in my-day.ts), en in Mijn week onder elke dag ("Uit je klas", `MyDay.classPupils` uit myDays).
   Niet in het agenda-abonnement.
103. **Melding bij een andere begeleiding (klaar, na de MVP).** Bewaart de roostermaker de begeleiding, dan krijgt
   elke begeleider voor wie iets verandert een melding (welke lesuren erbij komen en wegvallen, met de klas) en de
   klastitularis hoeveel leerlingen van de klas het aangaat, en wie les geeft op een lesuur dat een leerling
   voortaan (of niet meer) bij begeleiding is, welke les (`careChangeNotes` in care-notes.ts, soort
   "begeleiding", ook als pushbericht). Een melding noemt nooit een leerling: ze kan op een vergrendeld scherm staan.
104. **Jouw stages en meldingen bij stages (klaar, na de MVP).** Wie de stages niet regelt, ziet bij Stages "Jouw
   stages": de stages die hij of zij begeleidt of bezoekt, en als klastitularis die van de eigen klas, met het
   weekrooster (`stagesFor`). Bij bewaren krijgen de (oude en nieuwe) stagebegeleider, wie een bezoek erbij krijgt of
   verliest, en de klastitularis een melding van de soort "stage" (`stageChangeNotes` in stage-notes.ts), zonder
   de leerling te noemen. Voorbije stages en bezoeken tellen niet.
105. **Onderdelen in de bovenbalk kiezen (klaar, na de MVP).** Een beheerder vinkt bij Team onderdelen uit die de
   school niet gebruikt (Waar is wie?, Dagplanning, Toezichten, Begeleiding, Stages, Lokalen, Klassenraden, Overleg,
   Oudercontact, Examens). Ze verdwijnen voor iedereen uit de bovenbalk; Rooster, Mijn dag, Vervangingen en
   Jaarkalender blijven. De pagina zelf blijft werken (via Zoeken of een link) en staat in de balk zolang je erop
   bent. Tabel `school_pages_hidden` (migratie 0033), ook in de kopie voor volgend schooljaar.
106. **Begeleiding inplannen voor een grote school (klaar, na de MVP).** Gemeten op een verzonnen school van 40
   klassen met 150 begeleidingen: Plan alles in duurde 13 seconden in de browser, nu 0,8 seconden met dezelfde
   uitkomst. planCare bewaart de keuzes van een begeleiding tot een nieuw uur van dezelfde begeleider, leerling of
   lokaal ze verandert; blocked kijkt alleen naar uren op hetzelfde lesuur. Stagebezoeken (60 stages: 0,2 s) en
   vervangingen (8 afwezigen: 45 ms) waren al snel genoeg.
107. **Toegankelijkheid voor de klastitularis (klaar, na de MVP).** De browsertest voor begeleiding laat axe
   (WCAG 2.1 A en AA) los op Mijn week, Mijn dag, Begeleiding en Stages zoals een klastitularis ze ziet. Daarbij
   bleek de link per dag op Mijn week een schermlezernaam te hebben zonder de zichtbare tekst ("maandag 21/12"):
   wie met spraak "klik maandag" zegt, vond ze niet. Nu staat de extra uitleg als verborgen tekst achter de zichtbare.
108. **Tweestapsverificatie (klaar, na de MVP).** Bij Mijn account zet je met je wachtwoord een code uit een app
   aan (Microsoft Authenticator, Google Authenticator, ...): QR-code of sleutel om over te typen, tien reservecodes
   om te downloaden, nieuwe reservecodes en uitzetten. Bij het aanmelden volgt na het wachtwoord "Nog één stap",
   met de keuze voor een reservecode en "30 dagen geen code op deze computer". Na tien foute codes een kwartier op
   slot. Plugin two-factor van Better Auth, geheim en reservecodes versleuteld (tabel `two_factor`, migratie 0034).
   Wie zich aanmeldt via Microsoft of Google, regelt het daar.
109. **Tweestapsverificatie verplicht per school (klaar, na de MVP).** Een beheerder kiest bij Team: niet verplicht,
   verplicht voor iedereen behalve leerkrachten, of voor iedereen, en ziet wie het nog moet aanzetten. Wie het nog niet
   aan heeft (met een wachtwoord), komt bij elke pagina of actie van die school eerst op Mijn account, met uitleg en
   daarna een link terug. Alleen het agenda-abonnement (geheime link) blijft werken. Verplicht maken kan pas als de
   beheerder het zelf aan heeft. Tabel `school_security` (migratie 0035), ook in de back-up en de kopie voor volgend
   schooljaar.
110. **Afmelden op een ander toestel (klaar, na de MVP).** Mijn account toont waar je aangemeld bent ("Chrome op
   Windows, aangemeld gisteren", "Dit toestel") met Afmelden per toestel en Overal anders afmelden. Alleen een grove
   naam uit de browser, geen IP-adres op het scherm; de server meldt nooit de aanmelding van iemand anders af.
111. **Een hele praktijkdag (klaar, na de MVP).** Bij een lesopdracht met twee of meer blokken kies je "per twee op
   één dag": twee blokken op dezelfde dag zonder overlap, bv. praktijk 4 + 4 voor en na de middag, in plaats van twee
   aparte lesopdrachten. De rekendienst en de controle in de browser rekenen het gelijk (ook de spreiding: zo'n dag telt
   als één keer), en de rekendienst legt uit als het niet past (oneven aantal blokken, maximum per dag te laag, te
   weinig dagen). In Excel: "2x4 op één dag".
112. **Verspringende middagpauze (klaar, na de MVP).** Voor scholen waar niet iedereen tegelijk eet: bij Dagindeling
   kies je de lesuren waarin de middagpauze kan vallen. Elke klas en leerkracht houdt er elke dag een vrij; dat lesuur
   telt niet als springuur. Rekendienst, controle in de browser en zelf plannen volgen dezelfde regel, en de
   rekendienst legt uit als het niet past (te veel lesuren, of een les die er vast staat).
113. **Springuren eerlijk verdelen (klaar, na de MVP).** Een nieuwe voorkeur "Veel springuren voor één leerkracht":
   elk springuur boven de vier in een week voor dezelfde leerkracht telt extra, zodat niet één collega alle springuren
   krijgt. Standaard 0 (telt niet mee); in Kwaliteit, Varianten en Versies vergelijken verschijnt het aantal.
114. **Minstens zoveel lesuren op een lesdag (klaar, na de MVP).** Per leerkracht "Min. per dag": op een dag met les
   minstens zoveel lesuren, als harde regel in de rekendienst, de controle in de browser en zelf plannen. Met uitleg als
   het niet kan (te weinig lesuren in de week, hoger dan het maximum per dag) en in de botsende regels. Ook in Excel,
   bij plakken en voor de assistent.
115. **Toch verplaatsen (klaar, na de MVP).** Breekt een verplaatsing bij zelf plannen een harde regel, dan zegt
   Roostr nog altijd waarom, maar met "Toch verplaatsen" gaat ze toch door. Het rooster toont dan welke regels het
   overtreedt en Ongedaan maken zet het terug. Niet buiten de lesdag, op een lesuur zonder les of over een vastgezette les.
116. **Opnieuw doen en sneltoetsen (klaar, na de MVP).** Naast "Verplaatsing ongedaan maken" staat "Verplaatsing opnieuw
   doen". Op het rooster maakt Ctrl+Z (Cmd+Z op een Mac) ongedaan en doet Ctrl+Shift+Z of Ctrl+Y opnieuw, niet in een
   invulveld of een venster. Een nieuwe verplaatsing, een nieuwe berekening of een andere versie wist wat je opnieuw kon doen.
117. **Toon de les bij een overtreden regel (klaar, na de MVP).** Bij elke regel die het rooster overtreedt, staat "Toon
   de les": Roostr opent het rooster van de klas en duidt de les aan. Welke les erbij hoort, zoekt Roostr door lessen weg
   te laten tot de melding verdwijnt (vastgezette lessen eerst, hoogstens 400 lessen en een kwart seconde). "Maak die
   lessen los" haalt de vastgezette lessen (met hun blok) die een regel breken in één keer los voor Opnieuw berekenen.
118. **Alleen één klas verbeteren (klaar, na de MVP).** Bij Zelf plannen: "Verbeter de lessen van 3A" (of een
   leerkracht, of een lokaal). Voor die ene berekening staan alle andere lessen vast; de lessen van 3A (ook die ze met
   een andere klas deelt) zoeken een betere plaats. De extra vastgezette lessen blijven daarna niet vast.
119. **Zien wat verschoven is (klaar, na de MVP).** Na opnieuw berekenen met "zo weinig mogelijk wijzigen" krijgen de
   lesuren die op een ander moment staan een stippellijn (niet op papier), tot je iets verplaatst of een andere versie opent.
120. **Een hele dag in één klik (klaar, na de MVP).** In de beschikbaarheid van een leerkracht, een klas of een lokaal,
   bij de wensen van een leerkracht en bij de lesuren zonder les wisselt een klik op een dag of een lesuurnummer de hele
   rij. Staan de vakjes door elkaar, dan worden ze allemaal "niet beschikbaar" (of "niet op school", "geen les").
121. **Beschikbaarheid van iedereen (klaar, na de MVP).** Bij Leerkrachten: per lesuur hoeveel leerkrachten niet kunnen
   of liever niet, met de namen bij een klik en een link naar hun beschikbaarheid. Rood is een lesuur waarop minder
   leerkrachten kunnen dan er klassen op school zijn. De assistent kent dat overzicht ook: vraag "Op welke lesuren kunnen
   de meeste collega's niet?".
122. **Wensen zonder account (klaar, na de MVP).** Bij Team maakt de roostermaker voor elke leerkracht een geheime
   wenslink (ook voor iedereen in één keer, en alle links kopiëren met de naam ervoor). Wie de link opent, duidt zonder
   aan te melden aan wanneer hij of zij niet kan of liever niet; het komt binnen bij Wensen van leerkrachten, met
   dezelfde periode als voor wie een account heeft. Een nieuwe link of intrekken maakt de oude onbruikbaar.
123. **Aanmelden als iedereen tegelijk begint (klaar, na de MVP).** Op een school zitten alle collega's achter
   hetzelfde internetadres. Roostr laat nu 30 aanmeldingen per minuut per adres toe (in plaats van 3 per 10 seconden),
   en zegt duidelijk dat er te veel pogingen vanaf dit netwerk waren als het toch eens te veel wordt. De minuut
   begint bij de eerste poging en loopt vast af, ook als er intussen elke paar seconden iemand aanmeldt.
124. **Wenslinks op papier (klaar, na de MVP).** Niet iedereen leest berichten op het schoolplatform. Bij Team drukt de
   roostermaker voor elke collega met een wenslink een kaartje af met een QR-code, de naam en de periode, om in het
   vakje te leggen. Met de telefoon scannen is genoeg; een nieuwe link of intrekken maakt het oude kaartje onbruikbaar.
   Voor een tweede ronde drukt de roostermaker alleen de kaartjes af van wie nog geen wensen doorgaf.
125. **Melding bij nieuwe wensen (klaar, na de MVP).** Geeft een collega wensen door (met een account of via een
   wenslink), dan krijgt wie de gegevens bewerkt een melding in Roostr (en een pushbericht, wie dat aanzette). Past de
   collega wensen aan die nog niemand bekeek, dan komt er geen tweede melding.
126. **Je week via de wenslink (klaar, na de MVP).** Een collega zonder account ziet op de pagina van de wenslink ook
   de eigen week (en de volgende) zodra er een gepubliceerd rooster is: lessen, vervangingen, toezichten en overleg,
   zoals in Mijn week. Zonder begeleiding, stages of leerlingen, net als het agenda-abonnement.
   Dezelfde week staat er ook als agenda-abonnement (/wensen/<sleutel>/agenda.ics) voor Outlook, Google of de telefoon.
127. **Een account aanvragen via de wenslink (klaar, na de MVP).** Wie via een wenslink werkt, vraagt op dezelfde pagina
   een account aan met een e-mailadres. De roostermaker krijgt een melding en nodigt bij Team uit met één klik (of
   weigert); daarna staat op de wenspagina de knop om het account te maken, en dat account staat meteen aan de juiste
   leerkracht gekoppeld.
128. **Het hele team in één keer uitnodigen (klaar, na de MVP).** Een school die vanaf nul begint, plakt bij Team de
   gebruikerslijst uit het schoolplatform of een Excel-lijst met namen en e-mailadressen. Roostr slaat leerlingen en
   ouders over, zoekt bij elke naam de leerkracht in de gegevens, toont alles om na te kijken en maakt de uitnodigingen
   in één keer. Wie aanvaardt, staat meteen aan de juiste leerkracht gekoppeld.
129. **Een nieuwe school meteen ingesteld (klaar, na de MVP).** Wie een eigen school aanmaakt, vult meteen het aantal
   lesuren per dag, de woensdagnamiddag, de klassen (met een eigen klaslokaal) en de Vlaamse schoolvakanties in. Zo
   begint de lessentabel meteen met de klassen erin.
130. **De lessentabel plakken uit Excel (klaar, na de MVP).** Wie de lessentabel al in Excel heeft (vakken onder elkaar,
   klassen naast elkaar, in elke cel de lesuren en eventueel de leerkracht), plakt ze in één keer in de lessentabel.
   Roostr toont eerst wat er verandert, met nieuwe klassen, nieuwe leerkrachten en de cellen die het niet begreep.
131. **De lessentabel terug naar Excel kopiëren (klaar, na de MVP).** In dezelfde vorm (lesuren en leerkracht per cel,
   totaal per klas onderaan), zodat je ze in Excel kan aanvullen of delen en daarna opnieuw plakken.
132. **Een Excel-blad om de lessentabel in te vullen (klaar, na de MVP).** Met de klassen bovenaan en de vakken die er al
   zijn, of een vakkenlijst die bij de klassen past (OV3, OV1-2 of de 1ste graad). Een vak dat twee keer bij dezelfde klas
   staat, meldt Roostr bij het plakken.
133. **Zelf kiezen wie een onbekende naam of code is (klaar, na de MVP).** Bij het plakken van een lessentabel kies je per
   naam of code die Roostr niet herkent een bestaande leerkracht, of laat je er een nieuwe leerkracht van maken.

Bewust niet in de MVP: real-time samen bewerken (letter per letter), koppelingen met Smartschool en Informat,
en een leerlingen-app.
