/**
 * "Nieuw in Roostr": wat er onlangs bijkwam, in een paar woorden, bovenaan de hulppagina. Het nieuwste eerst.
 * Een nieuwe functie die collega's zelf zien, krijgt hier een regel (en een onderwerp in help.ts).
 */
export type NewItem = {
  date: string;
  title: string;
  text: string;
  /** De pagina binnen de school, na /scholen/[id] (leeg = het rooster), of null. */
  path: string | null;
};

export const whatsNew: NewItem[] = [
  {
    date: "2026-12-30",
    title: "Een rondleiding voor wie nieuw is",
    text: "Wie een account aanmaakt of als collega binnenkomt, krijgt een korte rondleiding in stappen. Overslaan kan altijd, en bovenaan de hulp doe je ze opnieuw.",
    path: null,
  },
  {
    date: "2026-12-27",
    title: "Zelf kiezen wie een code in je tabel is",
    text: "Plak je een lessentabel met een naam of code die Roostr niet kent, dan kies je zelf wie het is, in plaats van dat er een nieuwe leerkracht bijkomt.",
    path: "",
  },
  {
    date: "2026-12-27",
    title: "Een Excel-blad voor je lessentabel",
    text: "Nog geen lessentabel in Excel? Download bij \"Plak je tabel uit Excel\" een blad met je klassen en een vakkenlijst die erbij past. Vul het in en plak het terug.",
    path: "",
  },
  {
    date: "2026-12-26",
    title: "Je lessentabel plakken uit en kopiëren naar Excel",
    text: "Bij Gegevens, Lessentabel: plak je tabel uit Excel met de lesuren (en wie het vak geeft) in één keer, of kopieer ze terug naar Excel. Roostr toont eerst wat er verandert.",
    path: "",
  },
  {
    date: "2026-12-22",
    title: "Een nieuwe school meteen ingesteld",
    text: "Bij het aanmaken van een eigen school vul je de lesuren per dag, de woensdagnamiddag, je klassen met hun klaslokaal en de Vlaamse schoolvakanties meteen in.",
    path: null,
  },
  {
    date: "2026-12-21",
    title: "Het hele team in één keer uitnodigen",
    text: "Plak bij Team een lijst met namen en e-mailadressen, bv. uit het schoolplatform. Roostr koppelt elke collega aan de juiste leerkracht en maakt alle uitnodigingen in één keer.",
    path: "/team",
  },
  {
    date: "2026-12-21",
    title: "Account aanvragen via de wenslink",
    text: "Een collega met een wenslink vraagt er ook een account aan. Jij nodigt bij Team uit met één klik, en het nieuwe account staat meteen aan de juiste naam in het rooster gekoppeld.",
    path: "/team",
  },
  {
    date: "2026-12-19",
    title: "Je week via de wenslink",
    text: "Een collega zonder account ziet via de wenslink ook de eigen week zodra het rooster gepubliceerd is, en kan die als abonnement in Outlook, Google of op de telefoon zetten.",
    path: "/team",
  },
  {
    date: "2026-12-19",
    title: "Melding bij nieuwe wensen",
    text: "Wie de gegevens bewerkt, krijgt een melding zodra een collega wensen doorgeeft, ook via een wenslink. Een aanpassing die nog niemand bekeek, geeft geen tweede melding.",
    path: "/meldingen",
  },
  {
    date: "2026-12-19",
    title: "Wenslinks op papier",
    text: "Druk voor elke collega met een wenslink een kaartje af met een QR-code, om in het vakje te leggen. Scannen met de telefoon is genoeg om wensen door te geven.",
    path: "/team/wenslinks",
  },
  {
    date: "2026-12-19",
    title: "Wensen zonder account",
    text: "Bij Team maak je voor elke collega een geheime wenslink. Daarmee geeft die zonder account door wanneer hij of zij niet kan; jij beslist of het in de gegevens komt.",
    path: "/team",
  },
  {
    date: "2026-12-19",
    title: "Beschikbaarheid van iedereen",
    text: "Bij Gegevens, Leerkrachten toont Overzicht van de beschikbaarheid per lesuur wie niet kan. Rood: minder leerkrachten dan klassen op school. Klik op een naam om het aan te passen.",
    path: "",
  },
  {
    date: "2026-12-19",
    title: "Een hele dag in één klik",
    text: "Bij de beschikbaarheid van een leerkracht, klas of lokaal en bij de dagindeling wisselt een klik op de dag of het lesuurnummer die hele rij. Zo duid je snel een vrije dag aan.",
    path: "",
  },
  {
    date: "2026-12-19",
    title: "Zien wat verschoven is",
    text: "Na Opnieuw berekenen met Zo weinig mogelijk wijzigen krijgen de lesuren die verschoven zijn een stippellijn. Zo zie je meteen wat er anders staat.",
    path: "",
  },
  {
    date: "2026-12-19",
    title: "Alleen één klas verbeteren",
    text: "Bij Zelf plannen staat Verbeter de lessen van 3A: alleen de lessen van die klas (of leerkracht, of lokaal) zoeken een betere plaats, de rest van het rooster blijft staan.",
    path: "",
  },
  {
    date: "2026-12-19",
    title: "Toon de les bij een overtreden regel",
    text: "Overtreedt het rooster een regel, dan springt Toon de les naar die les in het rooster. Maak die les los laat Opnieuw berekenen ze weer verplaatsen.",
    path: "",
  },
  {
    date: "2026-12-19",
    title: "Opnieuw doen en Ctrl+Z",
    text: "Een verplaatsing die je ongedaan maakte, komt terug met Verplaatsing opnieuw doen. Op het rooster werken ook Ctrl+Z en Ctrl+Shift+Z (Cmd op een Mac).",
    path: "",
  },
  {
    date: "2026-12-19",
    title: "Toch verplaatsen",
    text: "Breekt een les die je zelf verplaatst een regel, dan kan je ze met Toch verplaatsen toch op die plaats zetten. Roostr toont welke regel het rooster dan overtreedt.",
    path: "",
  },
  {
    date: "2026-12-19",
    title: "Minstens zoveel lesuren op een lesdag",
    text: "Bij Leerkrachten vul je \"Min. per dag\" in, bv. 3: wie komt, heeft dan minstens drie lesuren en komt nooit voor één les naar school. Ook in Excel.",
    path: "",
  },
  {
    date: "2026-12-19",
    title: "Springuren eerlijker verdelen",
    text: "Bij Voorkeuren laat je \"Veel springuren voor één leerkracht\" meetellen: elk springuur boven de vier per week weegt dan extra, zodat niet één collega ze allemaal krijgt.",
    path: "",
  },
  {
    date: "2026-12-19",
    title: "Verspringende middagpauze",
    text: "Eet niet iedereen tegelijk? Kies bij Dagindeling de lesuren waarin de middagpauze kan vallen. Elke klas en leerkracht houdt er elke dag een vrij.",
    path: "",
  },
  {
    date: "2026-12-19",
    title: "Een hele praktijkdag",
    text: "Twee blokken van een vak op dezelfde dag, zoals vier lesuren praktijk in de voormiddag en vier in de namiddag. Kies \"per twee op één dag\" bij de lesopdracht.",
    path: "",
  },
  {
    date: "2026-12-19",
    title: "Afmelden op een ander toestel",
    text: "Vergat je af te melden op een computer op school? Bij Mijn account zie je waar je aangemeld bent en meld je elk ander toestel af.",
    path: null,
  },
  {
    date: "2026-12-19",
    title: "Tweestapsverificatie",
    text: "Bij Mijn account zet je tweestapsverificatie aan: na je wachtwoord een code uit een app op je telefoon. Een beheerder kan het bij Team verplicht maken.",
    path: null,
  },
  {
    date: "2026-12-19",
    title: "Een kortere bovenbalk",
    text: "Gebruikt je school geen stages of examens? Een beheerder haalt zulke onderdelen bij Team uit de bovenbalk, voor iedereen in de school.",
    path: "team",
  },
  {
    date: "2026-12-19",
    title: "Jouw stages en meldingen",
    text: "Bij Stages zie je de stages die je begeleidt of bezoekt, en als klastitularis die van je klas. Komt er een stage of bezoek bij of verandert het, dan krijg je een melding.",
    path: "stages",
  },
  {
    date: "2026-12-19",
    title: "Melding bij een andere begeleiding",
    text: "Verandert je begeleiding, die van een leerling uit je klas, of gaat een leerling voortaan tijdens je les naar begeleiding, dan krijg je een melding. Zonder namen.",
    path: "meldingen",
  },
  {
    date: "2026-12-19",
    title: "Jouw klas vandaag",
    text: "Als klastitularis zie je bij Mijn dag welke leerlingen van je klas die dag begeleiding hebben, op stage zijn of niet op school zijn.",
    path: "mijn-dag",
  },
  {
    date: "2026-12-19",
    title: "Leerlingen van jouw klas",
    text: "Ben je klastitularis? Bij Begeleiding zie je wanneer leerlingen van je klas begeleiding hebben, op stage zijn of niet op school zijn, met hun weekrooster.",
    path: "begeleiding",
  },
  {
    date: "2026-12-19",
    title: "Begeleiding voor een tijd",
    text: "Loopt een begeleiding maar een paar maanden? Vul bij Begeleiding in van wanneer tot wanneer. Daarbuiten is de begeleider vrij en staat ze niet bij Mijn dag.",
    path: "begeleiding",
  },
  {
    date: "2026-12-19",
    title: "Zoeken bij Stages",
    text: "Bij Stages zoek je op leerling of stageplaats en toon je de stages van één begeleider of klas. Voorbije stages staan uit het zicht tot je ze vraagt.",
    path: "stages",
  },
  {
    date: "2026-12-19",
    title: "Zoeken bij Begeleiding",
    text: "Bij veel begeleidingen zoek je een leerling op initialen of toon je alleen die van één begeleider of klas. Bewaren blijft onderaan het scherm staan.",
    path: "begeleiding",
  },
  {
    date: "2026-12-19",
    title: "Begeleiding van twee lesuren",
    text: "Duurt een begeleiding telkens twee lesuren na elkaar, zoals zwemmen? Vink het aan bij Begeleiding: Roostr zoekt dan twee uren na elkaar, nooit over de middag.",
    path: "begeleiding",
  },
  {
    date: "2026-12-19",
    title: "Dezelfde leerling herkennen",
    text: "Bij Begeleiding en Stages stelt Roostr de initialen voor die het al kent in die klas. C.D. en CD zijn voortaan dezelfde leerling.",
    path: "begeleiding",
  },
  {
    date: "2026-12-19",
    title: "Niet altijd op school",
    text: "Bij Begeleiding duid je aan wanneer een leerling elke week niet op school is, bv. deeltijds. Geen begeleiding op die uren, en de leerkracht ziet het bij Mijn dag.",
    path: "begeleiding",
  },
  {
    date: "2026-12-18",
    title: "Welke lessen een leerling mist",
    text: "Bij Begeleiding, Per leerling, staat per vak hoeveel lesuren een leerling per week mist door begeleiding. De helft of meer van een vak is gemarkeerd.",
    path: "begeleiding",
  },
  {
    date: "2026-12-18",
    title: "Begeleiding in de klas",
    text: "Komt de begeleider tijdens de les in de klas, vink dan In de klas aan. De leerling mist niets; de leerkracht ziet bij Mijn dag wie er komt.",
    path: "begeleiding",
  },
  {
    date: "2026-12-18",
    title: "Een vast lokaal voor de begeleiding",
    text: "Kies per leerling het lokaal, bv. het kinelokaal. Nooit twee begeleidingen tegelijk in een lokaal; bij Lokalen en op het deurbordje is het dan bezet.",
    path: "begeleiding",
  },
  {
    date: "2026-12-18",
    title: "Wie er niet in je les is",
    text: "Bij Mijn dag staat bij elke les welke leerlingen dan bij begeleiding of op stage zijn, ook voor wie vervangt.",
    path: "mijn-dag",
  },
  {
    date: "2026-12-18",
    title: "Begeleiding plakken uit Excel",
    text: "Bij Begeleiding plak je in één keer een lijst met leerlingen (initialen), klas, begeleider en hoeveel keer per week.",
    path: "begeleiding",
  },
  {
    date: "2026-12-18",
    title: "Begeleiding en stage samen",
    text: "Is een leerling op stage, dan valt de begeleiding die dag weg en is de begeleider vrij om te vervangen. Plan alles in kiest geen stagedag.",
    path: "begeleiding",
  },
  {
    date: "2026-12-18",
    title: "Weekrooster van een leerling op stage",
    text: "Bij Stages opent Weekrooster het rooster van de klas met de stagedagen erin, en de begeleiding van die leerling. Om af te drukken voor de leerling of de ouders.",
    path: "stages",
  },
  {
    date: "2026-12-18",
    title: "Stagebezoeken plannen",
    text: "Bij Stages zet je wie stage loopt, waar en wanneer. Roostr stelt bezoeken voor op momenten dat de stagebegeleider vrij is, met bezoeken in dezelfde gemeente na elkaar.",
    path: "stages",
  },
  {
    date: "2026-12-18",
    title: "Back-up van de school",
    text: "Bij Team downloadt een beheerder alles van de school in één bestand. Bij Mijn scholen zet je het terug als een nieuwe school.",
    path: "team",
  },
  {
    date: "2026-12-18",
    title: "Personeelslijst inlezen",
    text: "Bij Gegevens, Leerkrachten: staan voornaam en naam in aparte kolommen, dan voegt Roostr ze samen. Leerlingen en ouders in de lijst slaat het over.",
    path: "",
  },
  {
    date: "2026-12-18",
    title: "Mijn dag zonder internet",
    text: "Geen wifi in het lokaal? Mijn dag en Mijn week tonen dan wat je het laatst opende, met erbij wanneer dat was.",
    path: "mijn-dag",
  },
  {
    date: "2026-12-18",
    title: "Alles met het toetsenbord",
    text: "Lessen verplaatsen kan nu ook met Tab en Enter, vensters sluiten met Escape en houden de focus vast, en \"Naar de inhoud\" springt voorbij de navigatie.",
    path: "",
  },
  {
    date: "2026-12-18",
    title: "Raad bij weinig rekenkracht",
    text: "Kreeg een berekening weinig rekenkracht, bv. op een gratis server, dan zegt Roostr dat onder het rooster, met een knop om grondiger opnieuw te rekenen.",
    path: "",
  },
  {
    date: "2026-12-18",
    title: "Excel-sjabloon met uitleg",
    text: "Bij Gegevens, Hele school inlezen uit Excel: een leeg sjabloon of een voorbeeld (ook buitengewoon secundair). Elke kolom zegt wat je invult, met keuzelijsten.",
    path: "",
  },
  {
    date: "2026-12-18",
    title: "Oude Excel-bestanden",
    text: "Bij Gegevens kan je nu ook een oud Excel-bestand (.xls) kiezen, niet alleen .xlsx. Je hoeft het dus niet eerst om te zetten.",
    path: "",
  },
  {
    date: "2026-12-18",
    title: "Toezicht na de laatste les",
    text: "Bij Toezichten kan een plaats nu ook toezicht na de laatste les krijgen, bv. aan de bus. Roostr kiest dan liefst wie het laatste lesuur geeft.",
    path: "/toezichten",
  },
  {
    date: "2026-12-18",
    title: "Opvang bij afwezigheid",
    text: "Is wie een klas opvangt tijdens een springuur afwezig, dan staat dat bij Vervangingen. Vul de beste vervangers in kiest ook daar een collega.",
    path: "/vervangingen",
  },
  {
    date: "2026-12-18",
    title: "Opvang bij springuren",
    text: "Bij Toezichten staat nu elk springuur van een klas. Roostr kiest eerlijk een collega die de klas dan opvangt, en die ziet het op Mijn dag.",
    path: "/toezichten",
  },
  {
    date: "2026-12-18",
    title: "Klassen met busvervoer",
    text: "Vink bij Gegevens, Klassen \"Busvervoer\" aan: die klas heeft dan elke dag les van het eerste tot het laatste lesuur waarop ze op school is.",
    path: "",
  },
  {
    date: "2026-12-18",
    title: "De dag begint bij de klastitularis",
    text: "Kies bij Gegevens, Klassen de klastitularis. Zet bij Voorkeuren \"Dag begint niet bij de klastitularis\" hoger dan 0: elke klas begint dan liefst bij haar titularis.",
    path: "",
  },
  {
    date: "2026-12-18",
    title: "Een voorspelbaar rooster",
    text: "Zet bij Gegevens, Voorkeuren \"Vak niet elke dag op hetzelfde lesuur\" hoger dan 0: Roostr zet een vak dan zoveel mogelijk elke dag op hetzelfde lesuur.",
    path: "",
  },
  {
    date: "2026-12-18",
    title: "Lessen op een aparte dag",
    text: "LO en zwemmen liever niet op dezelfde dag? Geef ze bij Gegevens, Lesopdrachten in de kolom Aparte dag dezelfde naam, bv. sport. Roostr zet ze dan elk op een andere dag.",
    path: "",
  },
  {
    date: "2026-12-18",
    title: "Een vak nooit op bepaalde dagen",
    text: "Is het zwembad op maandag niet vrij? Vink bij Gegevens, Lesopdrachten in de kolom Niet op die dag aan. Roostr zet zwemmen dan op een andere dag.",
    path: "",
  },
  {
    date: "2026-12-18",
    title: "Een vak nooit op bepaalde lesuren",
    text: "Geen LO meteen na de middag? Vink bij Gegevens, Lesopdrachten in de kolom Niet op het lesuur aan. Roostr zet die les daar op geen enkele dag.",
    path: "",
  },
  {
    date: "2026-12-18",
    title: "Een lokaal dat niet altijd beschikbaar is",
    text: "Gebruikt de gemeente de sporthal op woensdagvoormiddag? Duid het aan bij Gegevens, Lokalen, Beschikbaar. Roostr zet er dan geen les en niemand kan het dan reserveren.",
    path: "",
  },
  {
    date: "2026-12-18",
    title: "Een klas liever geen les",
    text: "Klik bij Gegevens, Klassen twee keer op een lesuur: de klas heeft dan liever geen les, bv. de eerste graad niet het 8ste uur. Roostr houdt het vrij als het kan.",
    path: "",
  },
  {
    date: "2026-12-18",
    title: "Toetsvrije periodes",
    text: "Maak bij Toetsen bv. de week voor de examens toetsvrij. Een leerkracht plant er dan geen toetsen, taken kunnen wel.",
    path: "/toetsen",
  },
  {
    date: "2026-12-18",
    title: "Een vrije halve dag voor een leerkracht",
    text: "Vraagt iemand een vrije namiddag? Vul bij Gegevens, Leerkrachten Vrije halve dagen in. Roostr houdt er zoveel voormiddagen of namiddagen zonder les vrij als het kan.",
    path: "",
  },
  {
    date: "2026-12-18",
    title: "Toetsenkalender",
    text: "Plan toetsen en taken per klas. Roostr waarschuwt als een klas die dag al genoeg toetsen heeft. Leerlingen zien ze op het digibord en op het weekrooster voor ouders.",
    path: "/toetsen",
  },
  {
    date: "2026-12-18",
    title: "Een lesuur ruilen met een collega",
    text: "Op Mijn dag vraag je een collega van dezelfde klas om die dag van lesuur te wisselen. Aanvaardt die, dan is het meteen geregeld.",
    path: "/mijn-dag",
  },
  {
    date: "2026-12-18",
    title: "Een dag tussen twee lessen van een vak",
    text: "Een vak van twee of drie uur per week staat liefst niet op twee dagen na elkaar, zoals maandag en dinsdag. Kwaliteit telt het per klas.",
    path: "",
  },
  {
    date: "2026-12-18",
    title: "Verzamelrooster afdrukken",
    text: "Bij Afdrukken staan nu alle leerkrachten of alle klassen onder elkaar op één blad, voor de leraarskamer.",
    path: "",
  },
  {
    date: "2026-12-18",
    title: "Een hele klas in één keer vastzetten",
    text: "Bij Zelf plannen zet je alle lessen van de klas, leerkracht of het lokaal op het scherm vast, en bereken je de rest opnieuw.",
    path: "",
  },
  {
    date: "2026-12-18",
    title: "Niet voor één lesuur naar school",
    text: "Roostr vermijdt dagen waarop een leerkracht maar één lesuur heeft. Kwaliteit telt ze per leerkracht; bij Voorkeuren kies je hoe zwaar het weegt.",
    path: "",
  },
  {
    date: "2026-12-18",
    title: "Mijn week",
    text: "Bij Mijn dag toont Hele week je lesdagen naast elkaar, met wat erbij komt en wat wegvalt.",
    path: "/mijn-dag/week",
  },
  {
    date: "2026-12-18",
    title: "Snel naar een klas, leerkracht of pagina",
    text: "Zoeken in de bovenbalk, of Ctrl+K: typ een paar letters en open meteen het rooster van een klas, leerkracht of lokaal.",
    path: null,
  },
  {
    date: "2026-12-18",
    title: "Zelf kiezen welke pushberichten",
    text: "Bij Meldingen zet je soorten pushberichten uit, of houd je ze stil tussen 21 en 7 uur.",
    path: "/meldingen",
  },
  {
    date: "2026-12-18",
    title: "Meldingen op je telefoon",
    text: "Bij Meldingen zet je pushberichten aan op je telefoon of computer, ook als Roostr niet open staat.",
    path: "/meldingen",
  },
  {
    date: "2026-12-18",
    title: "Interim voor een langere afwezigheid",
    text: "Bij Vervangingen kies je een interim tot een datum: die neemt alle lessen en toezichten over. Een nieuwe collega voeg je meteen toe.",
    path: "/vervangingen",
  },
  {
    date: "2026-12-18",
    title: "Bericht als een vervanging wegvalt",
    text: "Wie een vervanging niet meer moet doen, krijgt een melding en een mail, zodat niemand voor niets komt.",
    path: "/vervangingen",
  },
  {
    date: "2026-12-18",
    title: "Lessen overdragen",
    text: "Bij Leerkrachten geeft Overdragen alle lessen van een leerkracht in één keer aan een andere of nieuwe leerkracht.",
    path: "",
  },
  {
    date: "2026-12-17",
    title: "Lessen verschuiven en lokaalwissels",
    text: "Valt een lesuur midden op de dag weg, dan kan de klas later beginnen of vroeger stoppen. Is een lokaal niet beschikbaar, dan kies je in één klik een ander.",
    path: "/vervangingen",
  },
  {
    date: "2026-12-17",
    title: "Voormiddag of namiddag per les",
    text: "Bij een lesopdracht kies je liefst of alleen in de voormiddag of de namiddag, bijvoorbeeld praktijk alleen in de namiddag.",
    path: "",
  },
  {
    date: "2026-12-17",
    title: "Samen aan de gegevens werken",
    text: "Werken twee collega's tegelijk aan de gegevens, dan voegt Roostr beide versies samen. Niemand verliest nog werk.",
    path: "",
  },
];

/** De nieuwste regels, hoogstens `max`. */
export function latestNews(items: NewItem[] = whatsNew, max = 6): NewItem[] {
  return [...items].sort((a, b) => b.date.localeCompare(a.date)).slice(0, max);
}
