import { FullLogo, WideLogo } from "@/components/Brand";
import { HomePreview } from "@/components/HomePreview";
import Link from "next/link";

// De drie stappen van leeg tot gepubliceerd: dat is echt een volgorde, daarom genummerd.
const steps = [
  {
    title: "Je gegevens erin",
    text: "Begin vanaf nul of plak je lessentabel uit Excel. Klassen, leerkrachten, lokalen, en wie wanneer kan.",
  },
  {
    title: "Roostr rekent",
    text: "Je krijgt een rooster dat elke harde regel volgt, met zo weinig mogelijk springuren. Past iets niet, dan lees je waarom.",
  },
  {
    title: "Samen afwerken",
    text: "Schuif zelf lessen, laat de directie meekijken en publiceer. Elke collega ziet meteen de eigen week.",
  },
];

const daily = [
  { title: "Vervangingen", text: "Wie afwezig is, wie vervangt, en welke klas opvang krijgt." },
  { title: "Toezichten", text: "Speeltijd, middag en na de laatste les, eerlijk verdeeld." },
  { title: "Mijn dag", text: "Elke leerkracht ziet de eigen lessen op de telefoon, ook zonder internet." },
  { title: "Scherm in de leraarskamer", text: "Wijzigingen van vandaag, voor iedereen zichtbaar." },
];

export default function Home() {
  return (
    <main id="inhoud" className="flex flex-1 flex-col bg-paper">
      <section className="relative overflow-hidden bg-mist">
        {/* Ruitjespapier van een rooster, dat naar onder vervaagt. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 [mask-image:linear-gradient(to_bottom,black,transparent_85%)]"
          style={{
            backgroundImage:
              "linear-gradient(var(--color-rule) 1px, transparent 1px), linear-gradient(90deg, var(--color-rule) 1px, transparent 1px)",
            backgroundSize: "56px 40px",
            opacity: 0.55,
          }}
        />
        <div className="relative mx-auto grid w-full max-w-6xl items-center gap-14 px-6 pt-10 pb-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-16 lg:pt-14 lg:pb-28">
          <div>
            <FullLogo className="mb-10 w-44 sm:w-52" />
            <h1 className="text-4xl leading-[1.08] font-semibold tracking-tight text-balance sm:text-5xl lg:text-[3.4rem]">
              Het lessenrooster van je school, samen gemaakt.
            </h1>
            <p className="mt-6 max-w-[34rem] text-lg leading-relaxed text-ink-soft">
              Roostr puzzelt de lesopdrachten in tijdslots en lokalen, houdt rekening met beschikbaarheid en wensen, en
              zegt in gewone taal waarom iets niet past.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-4">
              <Link
                href="/scholen"
                className="rounded-lg bg-ink px-6 py-3 text-base font-medium text-paper shadow-[0_10px_24px_-12px_rgba(0,25,94,0.8)] transition-colors hover:bg-ink-deep"
              >
                Aanmelden
              </Link>
              <Link href="/demo" className="text-base font-medium underline decoration-marker decoration-2 underline-offset-[6px] hover:decoration-ink">
                Bekijk eerst de demoschool
              </Link>
            </div>
            <p className="mt-6 text-sm text-ink-soft">Nog geen account? Bij het aanmelden maak je er meteen een.</p>
          </div>
          <HomePreview />
        </div>
      </section>

      <section aria-labelledby="zo-werkt-het" className="mx-auto w-full max-w-6xl px-6 py-20">
        <h2 id="zo-werkt-het" className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Van een lege school tot een gepubliceerd rooster
        </h2>
        <ol className="mt-10 grid gap-10 md:grid-cols-3 md:gap-8">
          {steps.map((step, i) => (
            <li key={step.title} className="border-t-2 border-ink pt-5">
              <p className="flex items-baseline gap-3">
                <span aria-hidden="true" className="text-sm font-semibold text-ink-soft tabular-nums">
                  {i + 1}
                </span>
                <span className="text-lg font-semibold">{step.title}</span>
              </p>
              <p className="mt-2 leading-relaxed text-ink-soft">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="elke-dag" className="bg-ink text-paper">
        <div className="mx-auto grid w-full max-w-6xl gap-10 px-6 py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-16">
          <div>
            <h2 id="elke-dag" className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
              En daarna, elke schooldag
            </h2>
            <p className="mt-4 leading-relaxed text-paper/80">
              Het rooster is pas het begin. Roostr helpt ook als er iemand ziek is of de speelplaats bewaakt moet worden.
            </p>
          </div>
          <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {daily.map((item) => (
              <div key={item.title} className="border-l-2 border-marker pl-4">
                <dt className="font-semibold">{item.title}</dt>
                <dd className="mt-1 leading-relaxed text-paper/80">{item.text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-4 px-6 py-8">
        <WideLogo className="h-9" />
        <nav aria-label="Meer over Roostr" className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-ink-soft">
          <Link href="/hulp" className="underline-offset-2 hover:text-ink hover:underline">
            Hulp
          </Link>
          <Link href="/privacy" className="underline-offset-2 hover:text-ink hover:underline">
            Privacy en gegevens
          </Link>
        </nav>
      </footer>
    </main>
  );
}
