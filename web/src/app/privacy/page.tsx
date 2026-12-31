import type { Metadata } from "next";
import Link from "next/link";
import { PoweredBy } from "@/components/Brand";
import { TopBar } from "@/components/TopBar";

export const metadata: Metadata = {
  title: "Privacy en gegevens · Roostr",
  description: "Wat Roostr bewaart, wie het ziet en hoe je het weghaalt.",
};

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      <div className="mt-3 flex flex-col gap-3 leading-relaxed">{children}</div>
    </section>
  );
}

const list = "flex list-disc flex-col gap-2 pl-5";

export default function PrivacyPage() {
  return (
    <>
      <TopBar />
      <main id="inhoud" className="mx-auto w-full max-w-[68ch] px-6 py-10">
        <h1 className="text-4xl font-semibold tracking-tight">Privacy en gegevens</h1>
        <p className="mt-4 text-lg leading-relaxed text-ink-soft">
          Roostr bewaart wat nodig is om samen een lessenrooster te maken, en niet meer. Hier lees je wat dat is, wie
          het ziet en hoe je het meeneemt of weghaalt.
        </p>

        <Part title="Wat Roostr bewaart">
          <p>Van je account:</p>
          <ul className={list}>
            <li>je naam en je e-mailadres;</li>
            <li>
              je wachtwoord, in een vorm waaruit het niet terug te lezen is. Meld je je aan via Microsoft of Google,
              dan bewaart Roostr geen wachtwoord, wel de koppeling met dat account;
            </li>
            <li>
              zet je tweestapsverificatie aan: het geheim voor de codes uit je app en je reservecodes, versleuteld. Een
              gebruikte reservecode verdwijnt. Kies je dat een computer 30 dagen geen code meer vraagt, dan onthoudt die
              browser dat met een cookie. Een beheerder van een school ziet bij Team of je tweestapsverificatie aan hebt, niet je
              codes;
            </li>
            <li>bij elke aanmelding het tijdstip, het IP-adres en het soort browser. Je ziet je aanmeldingen zelf bij Mijn account en meldt er daar af.</li>
            <li>of en wanneer je de rondleiding afrondde of oversloeg, zodat ze niet telkens terugkomt.</li>
          </ul>
          <p>Van een school, alles wat de school zelf invoert of maakt:</p>
          <ul className={list}>
            <li>de namen van leerkrachten, klassen en lokalen, de lesopdrachten, de dagindeling en de vrije dagen;</li>
            <li>de beschikbaarheid en de wensen van leerkrachten, ook de wensen die ze zelf doorgeven;</li>
            <li>de roosters en hun bewaarde versies, met wie ze bewaarde en goedkeurde, het toezichtrooster, de planning van de klassenraden, het examenrooster (met toezichten en lokalen) en de uitstappen en activiteiten (welke klassen meegaan en wie begeleidt);</li>
            <li>
              afwezige leerkrachten per dag (gemeld door de school of door de leerkracht zelf), met een korte opmerking als die ingevuld is, en wie hun lessen
              overneemt. Een reden zoals een ziekte hoort daar niet in, en Roostr vraagt er ook niet naar;
            </li>
            <li>
              begeleiding van leerlingen (zoals kine of logopedie): welke begeleider een leerling uit welke klas op welk
              uur ziet, en welke vakken de leerling niet mag missen. De leerling staat daar alleen met initialen of een
              code. Een naam of een diagnose hoort daar niet in. Wie les geeft aan die klas (of de les vervangt), ziet bij
              Mijn dag welke leerling dan bij welke begeleider is; dat staat niet in het agenda-abonnement. Is een leerling
              op vaste lesuren niet op school (bv. deeltijds), dan bewaart Roostr alleen de initialen, de klas en die
              lesuren, nooit een reden;
            </li>
            <li>
              stages: de initialen of code van de leerling, de klas, de naam en gemeente van de stageplaats, de periode en
              de stagebegeleider, en wanneer die op bezoek gaat. Geen adres, geen contactpersoon en geen evaluatie;
            </li>
            <li>overleg (zoals het MDO van een klasteam) en permanentie: een naam, welke collega&apos;s deelnemen en op welke lesuren;</li>
            <li>het logo van de school, als de beheerder er een kiest;</li>
            <li>de geheime link voor het rooster voor ouders en leerlingen, en of de namen van de leerkrachten erop staan;</li>
            <li>de geheime wenslinks per leerkracht (welke leerkracht, wanneer gemaakt en door wie);</li>
            <li>
              een accountaanvraag via een wenslink: welke leerkracht, het e-mailadres dat die invulde, wanneer en wat de
              roostermaker besliste. Een nieuwe aanvraag vervangt de vorige, en de aanvraag verdwijnt zodra die leerkracht
              de uitnodiging aanvaardt (of met de school). Bij het hele team uitnodigen bewaart Roostr de geplakte lijst niet,
              alleen de uitnodigingen en bij welke leerkracht elke uitnodiging hoort;
            </li>
            <li>meldingen in Roostr (zoals een nieuwe vervanging of een nieuw rooster) voor wie ze krijgt, 60 dagen lang, zonder de opmerking bij een afwezigheid en zonder leerlingen te noemen (een melding over begeleiding noemt alleen de klas en de lesuren);</li>
            <li>wie op dit moment niet-bewaarde wijzigingen aan de gegevens heeft (om collega&apos;s te tonen dat iemand anders ook bezig is), tot een minuut na het laatste teken van leven;</li>
            <li>reservaties van lokalen: welk lokaal, welke dag en welk lesuur, wie reserveerde en een korte reden;</li>
            <li>
              het oudercontact: per leerling een korte naam of code (bv. de voornaam en de eerste letter van de
              familienaam), de klas, welke leerkrachten de ouders willen spreken, of ze liefst vroeg of laat komen, en
              het uur van elk gesprek. Namen of contactgegevens van ouders horen daar niet in;
            </li>
            <li>opmerkingen bij een rooster, en uitnodigingen met het e-mailadres en de rol van de collega.</li>
          </ul>
          <p>
            Roostr werkt met klassen en hun aantal leerlingen. Namen of andere gegevens van leerlingen vraagt Roostr
            niet en heeft het niet nodig; bij begeleiding volstaan initialen of een code, bij het oudercontact een korte
            naam of code.
          </p>
          <p>
            In je browser staat een cookie om aangemeld te blijven. Daarnaast onthoudt je browser of je de gids
            &quot;Aan de slag&quot; verborgen hebt. Roostr gebruikt geen cookies om je te volgen of voor reclame.
          </p>
          <p>
            Om Mijn dag en Mijn week ook zonder internet te tonen, bewaart je browser de laatste twintig versies van
            die pagina&apos;s die je opende, en de bestanden die ze nodig hebben, alleen op dat toestel. Andere pagina&apos;s
            bewaart hij niet. Afmelden wist ze meteen; meld je dus af op een toestel dat je met anderen deelt.
          </p>
        </Part>

        <Part title="Wie het ziet">
          <p>
            De gegevens van een school zijn alleen zichtbaar voor wie door die school is uitgenodigd. Elk lid kan de
            gegevens van de school lezen, behalve de begeleiding van leerlingen: die zien alleen de beheerder, de
            roostermaker, de directie, de begeleider zelf (alleen de eigen leerlingen) en de klastitularis (alleen de
            leerlingen van de eigen klas), en het oudercontact: een
            leerkracht ziet daar alleen de eigen gesprekken. Wat iemand kan wijzigen,
            hangt af van de rol:
          </p>
          <ul className={list}>
            <li>een beheerder en een roostermaker bewerken de gegevens en maken roosters;</li>
            <li>de directie bekijkt alles, schrijft opmerkingen en keurt een rooster goed of af;</li>
            <li>beheerder, roostermaker en directie plannen de vervangingen, die elk lid van de school kan bekijken;</li>
            <li>elk lid reserveert een vrij lokaal en haalt de eigen reservaties weg;</li>
            <li>een leerkracht ziet het gepubliceerde rooster en geeft eigen wensen door;</li>
            <li>
              wie de geheime link van het scherm in de leraarskamer heeft (als de school die aanzet), ziet zonder aan te melden de
              vervangingen en de uitstappen of activiteiten van vandaag en de volgende lesdag: namen, klassen, vakken en lokalen, zonder opmerkingen.
            </li>
          </ul>
          <p>
            De <Link href="/demo" className="underline underline-offset-2">demoschool</Link> werkt zonder account. Wat
            je daar wijzigt, wordt niet bewaard.
          </p>
          <p>
            Wie Roostr zelf beheert, ziet in een overzicht hoeveel accounts en scholen er zijn, de naam, het e-mailadres
            en de aanmaakdatum van de nieuwste accounts, en per school de naam en enkele aantallen (accounts, klassen,
            leerkrachten, roosterversies, wanneer er het laatst iets gebeurde). Roosters, wensen, leerlingen en andere
            inhoud van een school staan daar niet in.
          </p>
        </Part>

        <Part title="Wat buiten Roostr gaat">
          <ul className={list}>
            <li>
              <span className="font-medium">De rekendienst</span> is een onderdeel van Roostr. Ze krijgt de gegevens
              van de school om het rooster te berekenen en houdt ze alleen bij tijdens de berekening en nog ongeveer
              een kwartier erna.
            </li>
            <li>
              <span className="font-medium">De assistent</span> komt binnenkort, als deel van een abonnement. Hij
              werkt met Claude, een taalmodel van Anthropic. Alleen
              als iemand van de school de assistent een vraag stelt, gaan die vraag en de gegevens van de school die
              voor het antwoord nodig zijn naar Anthropic. Daar horen de namen van leerkrachten en het rooster bij.
              Wie de assistent niet gebruikt, stuurt niets.
            </li>
            <li>
              <span className="font-medium">E-mail</span>: uitnodigingen, bevestigingen en meldingen gaan via een
              mailserver naar het adres van de ontvanger.
            </li>
            <li>
              <span className="font-medium">Pushberichten</span>: wie meldingen op een toestel aanzet, krijgt ze via de
              pushdienst van de eigen browser (Google, Mozilla, Apple of Microsoft). Roostr bewaart daarvoor het adres
              bij die dienst en een sleutel, per toestel. Het bericht is versleuteld: de dienst kan het niet lezen.
              Uitzetten op dat toestel haalt het weg. Welke soorten je als pushbericht wil, bewaart Roostr per school.
            </li>
            <li>
              <span className="font-medium">Aanmelden via Microsoft of Google</span>: die dienst weet dan dat je je
              bij Roostr aanmeldt.
            </li>
          </ul>
        </Part>

        <Part title="Meenemen en weghalen">
          <ul className={list}>
            <li>
              Bij Gegevens download je alle gegevens van de school als Excel-werkmap. Een rooster download je als
              Excel, CSV, agenda of pdf.
            </li>
            <li>
              Een beheerder downloadt bij Team een back-up: alles van de school in één bestand, ook de vervangingen
              (met de notities bij afwezigheden), de begeleiding (met initialen of codes van leerlingen) en wie in het
              team zit met naam en e-mailadres. Geen wachtwoorden, geen meldingen en geen geheime links. Wie het bestand
              heeft, kan het lezen: bewaar het dus even zorgvuldig als de school zelf. Terugzetten maakt een nieuwe
              school; collega&apos;s met een account op die plaats worden meteen weer lid, de anderen krijgen een
              uitnodiging.
            </li>
            <li>
              Bij Mijn dag kan een leerkracht een geheime link maken voor de eigen agenda (Outlook, Google Agenda,
              iPhone). Daarin staan alleen de eigen lessen en afspraken, zonder notities bij afwezigheden. Wie de link
              heeft, kan die agenda lezen; met &quot;Abonnement uitzetten&quot; of &quot;Nieuwe link maken&quot; werkt
              de oude link meteen niet meer.
            </li>
            <li>
              De dagplanning van een klas kan op het digibord staan via een geheime link zonder aanmelden. Daarop staan
              alleen vakken, leerkrachten en lokalen, en of een les vandaag anders is; geen notities en geen reden van een
              afwezigheid. Een nieuwe link maken zet de oude meteen uit. Dezelfde link toont ook het deurbordje van een
              lokaal: welke klassen er les hebben bij wie, examens met de toezichter, en reservaties met de naam van de
              collega en wat die erbij schreef.
            </li>
            <li>
              Het rooster voor ouders en leerlingen staat achter een geheime link zonder aanmelden: het weekrooster van
              elke klas met vakken, lokalen en (als de school dat wil) leerkrachten, en de vrije dagen. Er staan geen
              afwezigheden, vervangingen, opmerkingen of leerlingen op, en zoekmachines nemen de pagina niet op. Een nieuwe
              link maken of de link uitzetten maakt de oude meteen onbruikbaar.
            </li>
            <li>
              Met een wenslink geeft een leerkracht zonder account wensen door. De pagina toont alleen de naam van de school,
              de naam van die leerkracht, de lesuren en wat voor die leerkracht in de gegevens staat, en zoekmachines nemen
              ze niet op. Zodra er een gepubliceerd rooster is, toont ze ook de week van die leerkracht (lessen,
              vervangingen, toezichten, overleg), zoals het agenda-abonnement: zonder begeleiding, stages, leerlingen of
              de opmerking bij een afwezigheid. Dezelfde week kan die leerkracht ook als agenda-abonnement toevoegen; ook
              dat werkt niet meer als de link vernieuwd of ingetrokken wordt. Wat via de link binnenkomt, komt pas in de gegevens als de roostermaker het overneemt. Via de link kan die
              leerkracht ook een account aanvragen; de pagina toont dan het ingevulde e-mailadres en of de roostermaker al
              uitnodigde. Een nieuwe
              link of intrekken maakt de oude meteen onbruikbaar.
            </li>
            <li>
              Een klik op een link naar een andere site geeft die site niet het adres van de pagina mee, zodat een
              geheime link niet uitlekt. Alleen het scherm voor de leraarskamer, het digibord en het rooster voor
              ouders mogen in een andere website getoond worden; de rest van Roostr niet.
            </li>
            <li>
              “Waar is wie?” toont elk lid van de school per lesuur waar elke klas en leerkracht is. Een afwezige leerkracht
              staat er als “afwezig”, zonder opmerking of reden.
            </li>
            <li>
              Een beheerder verwijdert op de teampagina een collega uit de school, of de hele school met al haar
              gegevens en roosters.
            </li>
            <li>
              Van de schoolgegevens houdt Roostr de laatste 50 vorige versies bij, zodat een vergissing terug te draaien is.
              Ze verdwijnen samen met de school.
            </li>
            <li>
              Je eigen account verwijder je bij{" "}
              <Link href="/account" className="underline underline-offset-2">
                Mijn account
              </Link>
              . Roosters en opmerkingen die je in een school maakte, blijven bij die school staan, zonder je naam.
            </li>
          </ul>
        </Part>

        <Part title="Vragen">
          <p>
            Roostr is een product van EM Launchpad. Met een vraag over de gegevens van je school kan je terecht bij
            de beheerder van je school; met een vraag over Roostr zelf bij EM Launchpad.
          </p>
        </Part>
      </main>
      <PoweredBy />
    </>
  );
}
