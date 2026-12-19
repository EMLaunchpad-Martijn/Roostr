/**
 * De hulppagina: korte uitleg per onderdeel, in de woorden die op de knoppen staan. `path` is de pagina binnen een
 * school (leeg = het rooster); zonder school staat er alleen de naam van de pagina.
 */

export type HelpTopic = {
  id: string;
  group: string;
  title: string;
  /** De pagina binnen de school, na /scholen/[id]. Leeg voor het rooster zelf, null als er geen eigen pagina is. */
  path: string | null;
  /** De naam van die pagina zoals ze in de bovenbalk staat. */
  page: string;
  steps: string[];
};

export const helpGroups = ["Aan de slag", "Het rooster", "Elke dag", "Buitengewoon onderwijs", "Het schooljaar", "Delen", "Je account en de school"] as const;

export const helpTopics: HelpTopic[] = [
  {
    id: "vanaf-nul",
    group: "Aan de slag",
    title: "Beginnen vanaf nul",
    path: "",
    page: "Rooster",
    steps: [
      "Maak bij Mijn scholen een school aan. Laat het vinkje voor de demoschool uit als je met je eigen gegevens begint. Wil je eerst rondkijken, kies dan een demoschool: secundair (1ste graad) of buitengewoon secundair (OV3, met ateliers en stage).",
      "Open het tabblad Gegevens. Een lege school opent in de Lessentabel: typ je klassen en je vakken, en vul per klas de lesuren in. Voor de vakken kan je ook beginnen met een lijst (secundair, of buitengewoon secundair OV3 of OV1 en OV2) die je daarna aanpast.",
      "Kies per vak wie het geeft. Weet je dat nog niet, laat het dan open: Roostr plant de les toch, met \"geen leerkracht\".",
      "Met \"Ook voor\" kopieer je de lesuren van een klas naar de andere klassen van hetzelfde leerjaar.",
      "Bij Lokalen maakt \"Geef elke klas een eigen klaslokaal\" in één keer een lokaal per klas.",
      "Neemt iemand de opdracht van een collega over, bv. een interim? Klik bij Leerkrachten op \"Overdragen\": alle lesopdrachten gaan in één keer naar die leerkracht, het rooster blijft gelijk.",
      "Klik op Wijzigingen bewaren. De gids \"Aan de slag\" bovenaan toont telkens de volgende stap.",
    ],
  },
  {
    id: "excel",
    group: "Aan de slag",
    title: "Lijsten uit Excel overnemen",
    path: "",
    page: "Rooster",
    steps: [
      "Bij Gegevens kan je bij elk onderdeel een lijst plakken met \"Plakken uit Excel\": kopieer de kolommen in Excel en plak ze.",
      "Met \"Importeren uit Excel of CSV\" lees je een hele werkmap in: leerkrachten, klassen, lokalen en lesopdrachten in één keer.",
      "Nog niets in Excel? Kies \"Hele school inlezen uit Excel\" en dan \"Leeg sjabloon downloaden\" (of een voorbeeld, ook voor het buitengewoon secundair). Het tabblad Uitleg en elke kolom zeggen wat je invult; bij sommige kolommen kies je uit een lijst.",
      "Dat kan met een .xlsx-bestand en ook met een oud Excel-bestand (.xls). Is een .xls beveiligd met een wachtwoord, bewaar het dan eerst zonder.",
      "Een lijst van het personeel uit het schoolplatform kan ook bij Leerkrachten: staan voornaam en naam apart, dan voegt Roostr ze samen, en leerlingen en ouders in de lijst slaat het over.",
      "Roostr toont eerst wat het las en wat het overslaat. Pas na \"importeren\" verandert er iets.",
    ],
  },
  {
    id: "overstappen",
    group: "Aan de slag",
    title: "Overstappen van Untis of aSc Timetables",
    path: "",
    page: "Rooster",
    steps: [
      "Kies bij Gegevens \"Overstappen van Untis of aSc\" en lees het exportbestand in.",
      "Met \"Rooster overnemen\" neem je ook het bestaande rooster mee, zodat je niet opnieuw moet beginnen.",
    ],
  },
  {
    id: "zoeken",
    group: "Aan de slag",
    title: "Snel iets terugvinden",
    path: null,
    page: "Zoeken",
    steps: [
      "Met Zoeken in de bovenbalk, Ctrl+K (Cmd+K op een Mac) of de toets / typ je een klas, een leerkracht, een lokaal of een pagina. Een paar letters is genoeg, hoofdletters en accenten maken niet uit.",
      "Kies met de pijltjes en druk op Enter: een klas, leerkracht of lokaal opent meteen het rooster ervan. Ook andere woorden werken, zoals ziek voor Vervangingen of kine voor Begeleiding.",
    ],
  },
  {
    id: "rooster-maken",
    group: "Het rooster",
    title: "Een rooster laten berekenen",
    path: "",
    page: "Rooster",
    steps: [
      "Klik op Rooster maken. Roostr zoekt een rooster dat alle harde regels volgt (niemand op twee plaatsen tegelijk, beschikbaarheid, lokalen).",
      "Lukt het niet, dan toont Roostr welke regels niet samen kunnen en wat je kan loslaten.",
      "Kies bij Rekentijd hoe lang Roostr mag zoeken. Kreeg de berekening weinig rekenkracht (bv. op een gratis server), dan zegt Roostr dat onder het resultaat, met een knop om grondiger opnieuw te rekenen.",
      "Bij Gegevens, Voorkeuren kies je wat het zwaarst weegt: springuren, laat beginnen, een vak twee keer op een dag, een vak van twee of drie uur op twee dagen na elkaar, of een leerkracht die voor één lesuur naar school komt.",
      "Moet een vak in de voormiddag of de namiddag staan? Kies bij Gegevens, Lesopdrachten in de kolom Moment \"liefst\" (een voorkeur) of \"alleen\" (altijd zo).",
      "Moet een vak in blokken staan, zoals praktijk in twee keer vier lesuren? Vul bij Gegevens, Lesopdrachten het aantal blokken en de lesuren per blok in. Voor een hele praktijkdag kies je daarnaast \"per twee op één dag\": twee blokken op dezelfde dag, een in de voormiddag en een in de namiddag. In Excel schrijf je \"2x4 op één dag\".",
      "Mag een vak nooit op een bepaald lesuur, zoals LO meteen na de middag? Vink bij Gegevens, Lesopdrachten in de kolom Niet op die lesuren aan. Dat geldt voor elke dag.",
      "Mag een vak op een bepaalde dag nooit, zoals zwemmen op maandag omdat het zwembad dan niet vrij is? Vink in dezelfde kolom Niet op die dag aan.",
      "Komt een klas met de bus, zodat ze niet later kan beginnen of vroeger stoppen? Vink bij Gegevens, Klassen \"Busvervoer\" aan. Roostr zet dan elke dag een les op het eerste en het laatste lesuur waarop de klas op school is.",
      "Moeten twee vakken van een klas op een andere dag staan, zoals LO en zwemmen? Geef ze bij Gegevens, Lesopdrachten in de kolom Aparte dag dezelfde naam (bv. sport). Ze komen dan nooit samen op één dag.",
      "Krijgen enkele collega's veel meer springuren dan de rest? Zet bij Gegevens, Voorkeuren \"Veel springuren voor één leerkracht\" hoger dan 0. Elk springuur boven de vier in een week voor dezelfde leerkracht telt dan extra, zodat Roostr de springuren eerlijker verdeelt.",
      "Hebben je leerlingen nood aan een voorspelbaar rooster? Zet bij Gegevens, Voorkeuren \"Vak niet elke dag op hetzelfde lesuur\" hoger dan 0. Roostr zet een vak dan zoveel mogelijk elke dag op hetzelfde lesuur.",
      "Begint een klas haar dag liefst bij de klastitularis? Kies bij Gegevens, Klassen de klastitularis en zet bij Voorkeuren \"Dag begint niet bij de klastitularis\" hoger dan 0. Roostr laat de dag van de klas dan zoveel mogelijk beginnen met een les van die leerkracht. In de demoschool voor het buitengewoon secundair staat dat al aan.",
      "Eten niet alle klassen tegelijk? Kies bij Gegevens, Dagindeling bij Middagpauze \"verspringend\" en vink de lesuren aan waarin de pauze kan vallen, bv. het 5de en 6de. Elke klas en leerkracht houdt dan elke dag een van die lesuren vrij, en dat lesuur telt niet als springuur.",
      "Mag iemand niet voor één of twee lesuren naar school komen? Vul bij Gegevens, Leerkrachten \"Min. per dag\" in (bv. 3). Op elke dag met les krijgt die leerkracht dan minstens zoveel lesuren.",
      "Geeft iemand liever niet te veel lesuren na elkaar? Vul bij Gegevens, Leerkrachten \"Max. na elkaar\" in; de middagpauze onderbreekt, een korte pauze niet.",
      "Vraagt een leerkracht een vrije namiddag of voormiddag? Vul bij Gegevens, Leerkrachten \"Vrije halve dagen\" in (bv. 1). Roostr probeert er zoveel halve dagen zonder les vrij te houden; halve dagen waarop de school dicht is, tellen niet mee.",
      "Is een lokaal elke week op vaste uren niet te gebruiken, zoals een sporthal die de gemeente dan gebruikt? Klik bij Gegevens, Lokalen op Beschikbaar en duid die lesuren aan. Roostr zet er dan geen les, en niemand kan het dan reserveren.",
      "Varianten vergelijken legt drie roosters met een andere nadruk naast elkaar.",
      "Het tabblad Kwaliteit toont per leerkracht, klas en lokaal de springuren en andere aandachtspunten.",
    ],
  },
  {
    id: "zelf-plannen",
    group: "Het rooster",
    title: "Zelf lessen verplaatsen",
    path: "",
    page: "Rooster",
    steps: [
      "Sleep een les naar een ander lesuur, of klik op de les en daarna op het nieuwe uur.",
      "Met het toetsenbord: ga met Tab naar de les en druk Enter, kies Verplaatsen, ga met Tab naar het nieuwe lesuur en druk Enter. Escape laat de les weer los.",
      "Roostr kijkt meteen na of dat kan en legt uit waarom niet. Een les die vastligt, blijft staan bij een nieuwe berekening.",
      "Breekt de verplaatsing een regel en wil je ze toch, bv. omdat je de regel daarna aanpast? Klik dan op Toch verplaatsen. Roostr toont rechts welke regel het rooster dan overtreedt; met Toon de les zie je meteen welke les erbij hoort. Met Maak die les los mag Opnieuw berekenen ze weer verplaatsen.",
      "Met Verbeter de lessen van … (rechts, bij Zelf plannen) zoeken alleen de lessen van de klas, leerkracht of het lokaal op het scherm een betere plaats; al de rest blijft staan.",
      "Met Alle lessen van … vastzetten (rechts, bij Zelf plannen) zet je een hele klas, leerkracht of lokaal in één keer vast, bijvoorbeeld om een klas te houden zoals ze is en de rest opnieuw te berekenen.",
      "Met Ongedaan maken (Ctrl+Z) zet je een verplaatsing terug, met Opnieuw doen (Ctrl+Shift+Z of Ctrl+Y) komt ze terug. Opnieuw berekenen houdt zoveel mogelijk van wat je al had; wat toch verschoof, krijgt een stippellijn tot je iets verplaatst.",
    ],
  },
  {
    id: "publiceren",
    group: "Het rooster",
    title: "Bewaren, goedkeuren en publiceren",
    path: "",
    page: "Rooster",
    steps: [
      "Klik op Bewaren om een versie te bewaren. Zo kan je later vergelijken of terugkeren.",
      "Moet de directie goedkeuren (in te stellen bij Team), kies dan Goedkeuring vragen. De directie kan opmerkingen geven, ook bij één les.",
      "Met Publiceren zien alle leerkrachten het rooster. Wie een account heeft, krijgt in Mijn rooster en in de mail te zien wat er voor hem of haar verandert.",
      "Een nieuw rooster vanaf een latere datum (bv. na de krokusvakantie) publiceer je met een begindatum; tot dan blijft het huidige gelden.",
    ],
  },
  {
    id: "afdrukken",
    group: "Het rooster",
    title: "Afdrukken en naar Excel",
    path: "",
    page: "Rooster",
    steps: [
      "Afdrukken maakt een blad per klas, leerkracht of lokaal, met het logo van de school als je er een koos.",
      "Verzamelrooster leerkrachten of Verzamelrooster klassen zet iedereen onder elkaar op één liggend blad, zoals het vaak in de leraarskamer hangt.",
      "Exporteren geeft een Excel-werkmap met de weekroosters, een agendabestand, of de bestanden in het formaat van Untis voor een schoolplatform.",
    ],
  },
  {
    id: "wensen",
    group: "Het rooster",
    title: "Wensen van leerkrachten",
    path: "team",
    page: "Team",
    steps: [
      "Nodig collega's uit bij Team en koppel hun account aan hun naam in het rooster.",
      "Een leerkracht met een account kiest bij Mijn rooster \"Mijn wensen doorgeven\": wanneer hij of zij niet kan of liever geen les heeft.",
      "De roostermaker neemt een wens over of niet; de leerkracht krijgt dat te horen. Bij Team kan je een vaste periode kiezen om wensen door te geven.",
    ],
  },
  {
    id: "vervangingen",
    group: "Elke dag",
    title: "Vervangingen bij afwezigheid",
    path: "vervangingen",
    page: "Vervangingen",
    steps: [
      "Kies bij Afwezige leerkracht toevoegen wie afwezig is (de hele dag of een halve dag). Roostr vraagt nooit naar een reden.",
      "Vul de beste vervangers in stelt per les een collega voor die dan vrij is, eerlijk gespreid over het schooljaar. Je kan ook kiezen voor opvang of de les laten vervallen.",
      "Klik op Vervangingen bewaren. Wie een vervanging krijgt, ziet ze bij Mijn dag, krijgt een melding en een mail als de school mail gebruikt. Wie een vervanging verliest (de les valt weg, iemand anders neemt over of de collega is er toch), krijgt ook bericht.",
      "Een leerkracht kan zelf afwezig melden bij Mijn dag en opdrachten voor de vervanger achterlaten.",
      "Is iemand langer afwezig, klik dan bij die persoon op Meerdere dagen of interim. Kies tot wanneer, en eventueel een interim (staat die nog niet bij de leerkrachten, kies dan Een nieuwe leerkracht…): die neemt elke dag alle lessen en toezichten over op de uren dat het kan, en krijgt één bericht voor de hele periode. Terug vanaf deze dag haalt de afwezigheid weg op deze dag en alle dagen erna.",
      "Valt een les midden op de dag weg, dan stelt Roostr bij Lessen verschuiven voor om het eerste of laatste lesuur van die klas naar dat uur te zetten. Klik op Verschuiven: de klas begint later of is vroeger klaar, alleen die dag.",
      "Is een lokaal een dag niet beschikbaar, kies het dan bij Lokaal niet beschikbaar. Roostr toont per les de vrije lokalen; \"Kies overal het best passende vrije lokaal\" vult ze in één keer in.",
      "Vangt de afwezige een klas op tijdens een springuur, dan staat dat bij Opvang bij springuren zonder iemand. Vul de beste vervangers in kiest ook daar een collega die dan vrij is.",
    ],
  },
  {
    id: "mijn-dag",
    group: "Elke dag",
    title: "Mijn dag en Waar is wie?",
    path: "mijn-dag",
    page: "Mijn dag",
    steps: [
      "Mijn dag toont voor een leerkracht alles van een dag: lessen met lokaal, vervangingen, toezichten, begeleiding en overleg. Bij een les staat welke leerlingen dan bij begeleiding of op stage zijn (met initialen; niet in de agenda-link).",
      "Ben je klastitularis (bij Gegevens, Klassen), dan staat onder je dag ook Jouw klas vandaag: welke leerlingen van je klas die dag begeleiding hebben (en wanneer), op stage zijn of niet op school zijn, ook op lesuren dat je zelf geen les hebt in de klas. Bij Hele week staat dat onder elke dag (Uit je klas).",
      "Met Hele week zie je de dagen van de week naast elkaar, met wat erbij komt en wat wegvalt. Vorige week en Volgende week bladeren verder; Afdrukken past op één blad.",
      "Met Naar agenda maak je een geheime link voor je eigen agenda (Outlook, Google Agenda, iPhone).",
      "Zonder internet (bv. op een telefoon in een lokaal zonder wifi) zie je Mijn dag en Mijn week zoals je ze het laatst opende, met bovenaan wanneer dat was. Afmelden wist wat op het toestel bewaard is.",
      "Waar is wie? toont per lesuur waar elke klas en elke leerkracht is.",
    ],
  },
  {
    id: "ruilen",
    group: "Elke dag",
    title: "Een lesuur ruilen met een collega",
    path: "mijn-dag",
    page: "Mijn dag",
    steps: [
      "Op Mijn dag kies je bij Lesuren ruilen voor Een lesuur ruilen. Je ziet de lessen van collega's in dezelfde klas die die dag met jou van uur kunnen wisselen.",
      "Kies een les: je collega krijgt een melding en ziet je vraag op Mijn dag, met Aanvaarden en Weigeren. Zolang er niet geantwoord is, kan je de vraag intrekken.",
      "Na Aanvaarden staan beide lessen die dag op hun nieuwe uur. De roostermaker ziet de ruil bij de vervangingen. Met Terugzetten staan de lessen weer op hun eigen uur.",
    ],
  },
  {
    id: "toetsen",
    group: "Elke dag",
    title: "Toetsen en taken plannen",
    path: "toetsen",
    page: "Toetsen",
    steps: [
      "Op Toetsen (via Mijn dag of Examens) zie je per klas welke toetsen en taken er deze week gepland zijn. Met Klas tonen kies je één klas.",
      "Bij Toets of taak plannen kies je een klas, de datum, eventueel het lesuur, het vak en of het een toets of een taak is. Als leerkracht plan je alleen voor je eigen klassen, vanaf vandaag.",
      "Heeft de klas die dag al genoeg toetsen, dan zegt Roostr dat en wordt de toets niet gepland. De roostermaker kan dan Toch plannen kiezen. Taken tellen niet mee.",
      "De roostermaker kiest bij Hoeveel toetsen per klas? de grens per dag en per week en bewaart met Grenzen bewaren.",
      "Met Toetsvrije periode toevoegen maak je bv. de week voor de examens toetsvrij: dan plant een leerkracht er geen toetsen, wel taken.",
      "Je eigen toetsen en taken staan ook op Mijn dag en in je agenda-abonnement. De toetsen van een klas staan op het digibord van die dag en op het weekrooster voor ouders en leerlingen.",
    ],
  },
  {
    id: "meldingen",
    group: "Elke dag",
    title: "Meldingen",
    path: "meldingen",
    page: "Meldingen",
    steps: [
      "Bij Meldingen in de bovenbalk staat met een getal hoeveel nieuwe meldingen je hebt: een vervanging, een beslissing over je wensen, een nieuw rooster, een vraag om goedkeuring, een andere stage of stagebezoek, of een andere begeleiding (je eigen uren als begeleider, leerlingen uit je klas als klastitularis, of een leerling die voortaan tijdens je les bij begeleiding is; zonder de leerling te noemen).",
      "Je krijgt ze ook als de school geen mail verstuurt. Klik op een melding om naar de juiste pagina te gaan.",
      "Met Aanzetten op dit toestel komen nieuwe meldingen ook als bericht op je telefoon of computer, ook als Roostr niet open staat. Dat doe je per toestel; met Testbericht sturen zie je of het werkt. Onder Welke pushberichten? zet je soorten uit, of kies je Geen pushberichten tussen 21 en 7 uur. Op een iPhone of iPad zet je Roostr eerst op je beginscherm.",
    ],
  },
  {
    id: "toezichten",
    group: "Elke dag",
    title: "Toezichten",
    path: "toezichten",
    page: "Toezichten",
    steps: [
      "Voeg de plaatsen toe (speelplaats, refter, poort) met hoeveel toezichters er nodig zijn.",
      "Toezicht na de laatste les (bv. aan de bus): klik bij een plaats op Alleen na de laatste les, of vink het per dag aan. Een nieuwe plaats \"Bus\" staat er meteen zo.",
      "Verdeel eerlijk verdeelt de toezichten over wie dan op school is. Pas aan waar nodig en klik op Toezichten bewaren.",
      "Heeft een klas een springuur? Bij Opvang bij springuren staat elk leeg lesuur tussen twee lessen. Verdeel de opvang kiest een collega die dan vrij is, liefst iemand die de klas les geeft. Die ziet het op Mijn dag.",
    ],
  },
  {
    id: "lokalen",
    group: "Elke dag",
    title: "Lokalen reserveren",
    path: "lokalen",
    page: "Lokalen",
    steps: [
      "Per dag zie je welk lokaal wanneer vrij is. Klik op een vrij uur en kies Reserveren, met een korte reden.",
      "Een lokaal dat elke week op een lesuur niet beschikbaar is (bij Gegevens, Lokalen), staat er als niet beschikbaar en kan je dan niet reserveren.",
    ],
  },
  {
    id: "begeleiding",
    group: "Buitengewoon onderwijs",
    title: "Begeleiding van leerlingen (kine, logo, zorg)",
    path: "begeleiding",
    page: "Begeleiding",
    steps: [
      "Voeg per leerling een item toe met alleen initialen of een code, de begeleider, de klas en hoeveel keer per week. Een lijst in Excel? Kopieer de rijen en gebruik Begeleiding plakken uit Excel; Leeg Excel-blad voor begeleiding geeft de kolommen met uitleg.",
      "Duid aan welke vakken de leerling niet mag missen. Plan alles in zoekt uren waarop de klas les heeft en de begeleider vrij is, en spreidt wat de leerling mist over de vakken (ook als de leerling bij meer begeleiders gaat). Kies bij Lokaal waar de begeleiding doorgaat (bv. het kinelokaal): dan komen er nooit twee begeleidingen tegelijk in dat lokaal, en niet als er les is. Bij Lokalen, in het rooster van het lokaal en op het deurbordje staat het lokaal dan bezet door de begeleiding, met de begeleider maar zonder de leerling. Komt de begeleider tijdens de les in de klas, vink dan In de klas aan: de leerling mist niets en elk lesuur van de klas kan.",
      "Bij elk bewaard item toont Weekrooster het rooster van de leerling met de begeleiding erin. Per leerling zet de begeleiding en de stages van elke leerling samen, met een link naar het weekrooster en welke lessen de leerling per week mist (gemarkeerd als het de helft of meer van een vak is). Naar Excel geeft ook een blad Per leerling, bv. voor het MDO. Alle weekroosters van een klas zet die van elke leerling van de klas na elkaar, elk op een eigen blad om af te drukken.",
      "Is een leerling op vaste lesuren niet op school (deeltijds, later beginnen, vroeger naar huis), voeg die dan toe bij Niet altijd op school met de lesuren (of de hele dag). Roostr plant dan geen begeleiding, het weekrooster van de leerling toont het (ook zonder begeleiding, via Per leerling) en de leerkracht ziet het bij Mijn dag. Een lijst in Excel? Gebruik Plakken uit Excel (één rij per leerling en dag) of Leeg Excel-blad voor niet altijd op school. Geen reden invullen.",
      "Duurt een begeleiding telkens twee lesuren na elkaar (bv. zwemmen of hippotherapie), vink dan Telkens 2 lesuren na elkaar aan. Keer per week blijft het aantal keer; Roostr zoekt dan twee lesuren na elkaar, nooit over de middagpauze. Plakken uit Excel kan met een kolom Na elkaar (2 of leeg).",
      "Veel begeleidingen? Boven de lijst zoek je een leerling op initialen of toon je alleen de begeleidingen van één begeleider of klas. Zolang er iets niet bewaard is, blijft Begeleiding bewaren onderaan het scherm staan. Bij een bewaarde begeleiding staan de klas, het lokaal en de vakken dicht: klik op Klas, lokaal en vakken om ze aan te passen.",
      "Loopt een begeleiding maar een tijd (bv. kine van februari tot juni), vul dan bij Klas, lokaal en vakken de datums in bij Loopt. Buiten die datums staat ze niet bij Mijn dag, Waar is wie?, Lokalen en in de agenda, en is de begeleider vrij om te vervangen. Twee begeleidingen die nooit tegelijk lopen, mogen hetzelfde uur hebben. Plakken uit Excel kan met de kolommen Van en Tot.",
      "Bij het invullen van de initialen stelt Roostr de leerlingen voor die het al kent in die klas (uit Begeleiding, Niet altijd op school en Stages). Hoofdletters, spaties en punten tellen niet: C.D. en CD in dezelfde klas zijn dezelfde leerling. Schrijf je een leerling anders dan eerder, dan zegt Roostr dat en kan je de bekende schrijfwijze overnemen.",
      "Het weekoverzicht per begeleider toont hoeveel uren begeleiding ingepland zijn, de eigen lesuren en, als die bij Leerkrachten ingevuld is, de opdracht.",
      "Een leerkracht ziet hier alleen de eigen begeleidingen. Is die leerkracht bij Gegevens, Klassen de klastitularis van een klas, dan staat er ook Leerlingen van jouw klas: wanneer elke leerling van die klas begeleiding heeft (en bij wie), op stage is of niet op school is, met het weekrooster van de leerling en Alle weekroosters afdrukken. Aanpassen kan alleen wie de begeleiding regelt.",
      "Staat de leerling bij Stages, dan stelt Plan alles in geen uur voor op een stagedag. Op een dag dat de leerling op stage is, valt de begeleiding weg en is de begeleider vrij om te vervangen.",
    ],
  },
  {
    id: "stages",
    group: "Buitengewoon onderwijs",
    title: "Stages en stagebezoeken",
    path: "stages",
    page: "Stages",
    steps: [
      "Bij Stages voeg je per leerling een stage toe: initialen of een code, de klas, de stageplaats en de gemeente, van wanneer tot wanneer, de stagedagen en de stagebegeleider. Een lijst in Excel? Kopieer de rijen en gebruik Stages plakken uit Excel; Leeg Excel-blad voor stages geeft de kolommen met uitleg.",
      "Kies hoeveel bezoeken er nodig zijn en hoeveel lesuren één bezoek duurt (met de verplaatsing). Stel bezoeken voor zoekt momenten waarop de begeleider geen les heeft, verspreid over de stage, met bezoeken in dezelfde gemeente na elkaar.",
      "Een ander moment? Haal het bezoek weg en kies er een bij Bezoek toevoegen. Vergeet niet op Stages bewaren te klikken.",
      "De begeleider ziet de bezoeken bij Mijn dag en in het agenda-abonnement, en krijgt op dat moment geen vervanging voorgesteld. Bij Waar is wie? staat de begeleider dan op stagebezoek. Naar Excel geeft de stages en alle bezoeken. Wordt de begeleider afwezig gemeld, dan zeggen Vervangingen en Stages welk bezoek verzet moet worden.",
      "Weekrooster bij een stage toont het rooster van de klas met op de stagedagen de stage in de plaats van de lessen, ook met de begeleiding van die leerling erin. Om af te drukken voor de leerling of de ouders.",
      "Veel stages? Zoek op leerling of stageplaats, of toon alleen de stages van één stagebegeleider of klas. Voorbije stages zijn verborgen; vink Ook voorbije stages aan om ze te zien.",
      "Een leerkracht ziet bij Jouw stages de stages die hij of zij begeleidt of bezoekt, en als klastitularis die van de leerlingen van de klas. Wie een stage begeleidt of bezoekt en de klastitularis krijgen een melding als er een stage of een bezoek bijkomt, verandert of wegvalt (zonder de leerling te noemen).",
    ],
  },
  {
    id: "dagplanning",
    group: "Buitengewoon onderwijs",
    title: "Dagplanning met pictogrammen en het digibord",
    path: "dagplanning",
    page: "Dagplanning",
    steps: [
      "De dagplanning toont de dag van een klas met een pictogram per vak; Week toont de hele week om op te hangen.",
      "Kies zelf een ander pictogram per vak en klik op Pictogrammen bewaren.",
      "Bij \"Op het digibord in de klas\" maak je een link voor het digibord, zonder aan te melden. Dezelfde link werkt als deurbordje voor een lokaal.",
    ],
  },
  {
    id: "stage",
    group: "Buitengewoon onderwijs",
    title: "Stage en klassen die niet op school zijn",
    path: "",
    page: "Rooster",
    steps: [
      "Bij Gegevens, Klassen duid je per klas de lesuren aan waarop ze niet op school is (stage, zwemmen). Daar komt geen les.",
      "Klik nog eens op hetzelfde lesuur: dan heeft de klas er liever geen les (bv. de eerste graad niet het 8ste uur). Roostr houdt het vrij als het kan; in Kwaliteit zie je hoeveel van die wensen gehaald zijn.",
      "Stage in blokken van een paar weken of elke donderdag: voeg bij Dagindeling een vrije periode toe voor alleen die klassen, eventueel op een vaste weekdag.",
    ],
  },
  {
    id: "overleg",
    group: "Buitengewoon onderwijs",
    title: "Overleg (MDO) en permanentie",
    path: "overleg",
    page: "Overleg",
    steps: [
      "Voeg een overleg toe, kies een klasteam of zelf de collega's, en hoeveel lesuren per week.",
      "Roostr stelt uren voor waarop iedereen vrij is. Klik op Overleg bewaren: die uren blijven vrij in elk nieuw rooster.",
      "Bij Permanentie kies je collega's die klaarstaan om te vervangen. Verdeel de permanenties spreidt ze over de week; bij vervangingen komen zij eerst.",
    ],
  },
  {
    id: "keuzevakken",
    group: "Het rooster",
    title: "Keuzevakken in blokken",
    path: "",
    page: "Rooster",
    steps: [
      "Kies bij Gegevens, Lesopdrachten de knop Keuzevakken indelen en plak per leerling een code, de klas en de gekozen vakken.",
      "Roostr maakt blokken zodat geen leerling twee keuzes tegelijk heeft, en voegt ze toe als lesopdrachten. De keuzes zelf worden niet bewaard.",
    ],
  },
  {
    id: "kalender",
    group: "Het schooljaar",
    title: "Vakanties, jaarkalender en activiteiten",
    path: "kalender",
    page: "Jaarkalender",
    steps: [
      "Bij Gegevens, Dagindeling zet je de Vlaamse schoolvakanties er in één keer in, en voeg je eigen vrije dagen toe (ook halve dagen of voor enkele klassen).",
      "De Jaarkalender toont het hele schooljaar. Met Activiteit toevoegen plan je een uitstap of sportdag: de lessen van de klassen die meegaan vallen weg, en wie begeleidt, staat bij de vervangingen voor zijn of haar andere lessen.",
    ],
  },
  {
    id: "klassenraden",
    group: "Het schooljaar",
    title: "Klassenraden, oudercontact en examens",
    path: "klassenraden",
    page: "Klassenraden",
    steps: [
      "Klassenraden: maak de momenten en klik op Klassenraden verdelen. Niemand zit in twee klassenraden tegelijk.",
      "Oudercontact: voeg de gezinnen toe met een korte naam of code, en Gesprekken verdelen maakt per gezin een tijdstip.",
      "Examens: Examens uit de lessentabel maakt de examens, Examens verdelen plant ze met toezichten en lokalen.",
      "Lessen tellen (bij de Jaarkalender, of zoek het met Snel naar) toont hoeveel lessen van elk vak er echt zijn tussen twee datums.",
    ],
  },
  {
    id: "ouders",
    group: "Delen",
    title: "Rooster voor ouders en leerlingen",
    path: "team",
    page: "Team",
    steps: [
      "Bij Team, Rooster voor ouders en leerlingen, maak je een link met het weekrooster van elke klas, zonder aan te melden.",
      "Zet de link op de website van de school of in een bericht aan de ouders. Je kiest of de namen van de leerkrachten erop staan.",
      "Er staan geen afwezigheden of vervangingen op. Wel de toetsen en taken van de klas uit de toetsenkalender. Nieuwe link maken zet de oude meteen uit.",
    ],
  },
  {
    id: "scherm",
    group: "Delen",
    title: "Scherm in de leraarskamer",
    path: "vervangingen",
    page: "Vervangingen",
    steps: [
      "Onderaan bij Vervangingen maak je een link voor een scherm in de leraarskamer: wie afwezig is, de vervangingen en de activiteiten van vandaag en morgen.",
      "Het scherm werkt zich elke minuut bij. Er staat geen reden of opmerking bij een afwezigheid.",
      "Valt het internet weg, dan blijft het scherm staan met onderaan een rode balk \"Niet bijgewerkt sinds …\". Zodra de verbinding terug is, werkt het zich vanzelf weer bij. Dat geldt ook voor het digibord en het deurbordje.",
    ],
  },
  {
    id: "team",
    group: "Je account en de school",
    title: "Collega's uitnodigen en rollen",
    path: "team",
    page: "Team",
    steps: [
      "Bij Team maak je een uitnodiging per collega en kies je een rol: beheerder, roostermaker, directie of leerkracht.",
      "Een roostermaker maakt het rooster, de directie keurt goed, een leerkracht ziet het rooster en geeft wensen door.",
      "Een beheerder kan het logo van de school kiezen, de school hernoemen of verwijderen.",
      "Gebruikt de school iets niet, zoals stages, examens of oudercontact? Een beheerder vinkt het bij Team uit onder Onderdelen in de bovenbalk. Dan staat het voor niemand meer in de bovenbalk; Rooster, Mijn dag, Vervangingen en Jaarkalender blijven altijd. Met Zoeken vind je het nog wel.",
    ],
  },
  {
    id: "tweestaps",
    group: "Je account en de school",
    title: "Tweestapsverificatie",
    path: null,
    page: "Mijn account",
    steps: [
      "Bij Mijn account (je naam rechtsboven) zet je Tweestapsverificatie aan met je wachtwoord. Scan de QR-code met een app voor codes, zoals Microsoft Authenticator of Google Authenticator, en typ de code van zes cijfers.",
      "Bewaar de tien reservecodes die Roostr dan toont, bv. als tekstbestand of op papier. Elke code werkt één keer.",
      "Bij het aanmelden vraagt Roostr na je wachtwoord de code uit je app. Vink aan dat je computer 30 dagen geen code meer vraagt als het je eigen computer is.",
      "Telefoon niet bij? Kies Gebruik een reservecode. Telefoon kwijt? Meld je aan met een reservecode en zet bij Mijn account tweestapsverificatie uit en opnieuw aan met je nieuwe telefoon.",
      "Meld je je aan via Microsoft of Google, dan zet je tweestapsverificatie daar aan.",
      "Een beheerder kan het bij Team verplicht maken, voor iedereen behalve leerkrachten of voor iedereen. Wie het dan nog niet aanzette, komt bij het openen van de school eerst op Mijn account terecht. Bij Team staat wie het nog moet doen.",
    ],
  },
  {
    id: "toestellen",
    group: "Je account en de school",
    title: "Afmelden op een ander toestel",
    path: null,
    page: "Mijn account",
    steps: [
      "Bij Mijn account, Waar je aangemeld bent, staat elk toestel waarop je nu aangemeld bent, bv. Chrome op Windows of Safari op iPhone, en sinds wanneer.",
      "Vergat je af te melden op een computer op school? Klik daar op Afmelden. Met Overal anders afmelden blijf je alleen aangemeld op het toestel dat je nu gebruikt.",
      "Telefoon kwijt? Meld hem hier af en wijzig je wachtwoord. Heb je tweestapsverificatie, zet die dan ook opnieuw aan met je nieuwe telefoon.",
    ],
  },
  {
    id: "volgend-jaar",
    group: "Je account en de school",
    title: "Volgend schooljaar voorbereiden",
    path: "team",
    page: "Team",
    steps: [
      "Bij Team, Volgend schooljaar voorbereiden, maakt Kopie maken een nieuwe school met dezelfde leerkrachten, klassen, lokalen en lesopdrachten.",
      "De vrije dagen van dit jaar gaan niet mee; de Vlaamse schoolvakanties van het nieuwe jaar komen erin als je dat aanvinkt. Het team kan mee, met dezelfde rollen.",
      "Pas in de kopie aan wat verandert en maak daar het nieuwe rooster. Het huidige rooster blijft ondertussen gewoon gelden.",
    ],
  },
  {
    id: "back-up",
    group: "Je account en de school",
    title: "Back-up van de school",
    path: "team",
    page: "Team",
    steps: [
      "Bij Team kiest een beheerder Back-up downloaden: alles van de school in één bestand (gegevens, roosterversies, vervangingen, toezichten, plannen en het team).",
      "Bewaar het bestand op een veilige plaats, bv. elke week of na een grote wijziging. Er staan namen, e-mailadressen en notities in. Bij Team zie je wanneer de laatste back-up was.",
      "Terugzetten: bij Mijn scholen, Een school terugzetten uit een back-up. Het wordt een nieuwe school waarvan jij beheerder bent; collega's met een account zijn meteen weer lid, de anderen krijgen een uitnodiging.",
      "Geheime links (scherm, digibord, agenda, rooster voor ouders) gaan niet mee: maak ze na het terugzetten opnieuw.",
    ],
  },
  {
    id: "samen-bewerken",
    group: "Je account en de school",
    title: "Met meer collega's aan de gegevens werken",
    path: "",
    page: "Gegevens",
    steps: [
      "Werkt een collega tegelijk aan de gegevens, dan staat bovenaan \"Ook bezig met de gegevens\" met de naam.",
      "Bewaar gerust: bewaarde een collega intussen, dan voegt Roostr jullie wijzigingen samen. Niets gaat verloren.",
      "Wijzigden jullie allebei hetzelfde (bv. de lesuren van dezelfde les), dan kies je welke versie blijft. Standaard is dat de jouwe.",
      "Heb je zelf niets gewijzigd, dan werkt je scherm vanzelf bij met wat een collega bewaarde.",
    ],
  },
  {
    id: "vergissing",
    group: "Je account en de school",
    title: "Een vergissing terugdraaien",
    path: "gegevens/geschiedenis",
    page: "Vorige versies",
    steps: [
      "Bij elke keer bewaren houdt Roostr de vorige versie van de gegevens bij (de laatste 50).",
      "Kies bij Gegevens Vorige versies en zet een oudere versie terug. Bewaarde roosters blijven bewaard.",
    ],
  },
];

/** Past een onderwerp bij de zoekterm? Hoofdletters en accenten tellen niet. */
export function matchesHelp(topic: HelpTopic, query: string): boolean {
  const norm = (s: string) => s.toLocaleLowerCase("nl").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const text = norm([topic.title, topic.group, topic.page, ...topic.steps].join(" "));
  return words.every((w) => text.includes(w));
}
