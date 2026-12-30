import { subjectTone } from "@/lib/subjects";

// Het voorbeeld op de startpagina: een week van klas 1A zoals Roostr ze toont, met de vakkleuren van het echte
// rooster, de vrije woensdagnamiddag gearceerd en één les waarbij Roostr uitlegt waarom ze daar staat.

const days = ["Ma", "Di", "Wo", "Do", "Vr"];
const periods = 7;

// Op een breed scherm de naam van het vak, afgekort als ze niet in het vakje past.
const medium: Record<string, string> = {
  Geschiedenis: "Geschied.",
  Aardrijkskunde: "Aardrijksk.",
  Natuurwetenschappen: "Natuurwet.",
};

const short: Record<string, string> = {
  Nederlands: "Ned",
  Wiskunde: "Wis",
  Frans: "Fra",
  Engels: "Eng",
  Geschiedenis: "Gesch",
  Aardrijkskunde: "Aard",
  Natuurwetenschappen: "NW",
  LO: "LO",
  Muziek: "Muz",
  Techniek: "Tech",
  Godsdienst: "God",
  Beeld: "Beeld",
};

type Block = { day: number; start: number; len?: number; subject: string; teacher: string; explained?: boolean };

const week: Block[] = [
  { day: 0, start: 0, len: 2, subject: "Nederlands", teacher: "Peeters" },
  { day: 0, start: 2, subject: "Wiskunde", teacher: "Janssens" },
  { day: 0, start: 3, subject: "Frans", teacher: "Claes" },
  { day: 0, start: 4, subject: "Geschiedenis", teacher: "Wouters" },
  { day: 0, start: 5, len: 2, subject: "LO", teacher: "Maes" },
  { day: 1, start: 0, subject: "Wiskunde", teacher: "Janssens" },
  { day: 1, start: 1, subject: "Engels", teacher: "Willems" },
  { day: 1, start: 2, subject: "Natuurwetenschappen", teacher: "Goossens" },
  { day: 1, start: 3, subject: "Nederlands", teacher: "Peeters" },
  { day: 1, start: 4, subject: "Muziek", teacher: "Jacobs" },
  { day: 1, start: 5, len: 2, subject: "Techniek", teacher: "Mertens" },
  { day: 2, start: 0, subject: "Frans", teacher: "Claes" },
  { day: 2, start: 1, subject: "Wiskunde", teacher: "Janssens" },
  { day: 2, start: 2, subject: "Aardrijkskunde", teacher: "Wouters" },
  { day: 2, start: 3, subject: "Nederlands", teacher: "Peeters" },
  { day: 3, start: 0, subject: "Godsdienst", teacher: "Dubois" },
  { day: 3, start: 1, subject: "Wiskunde", teacher: "Janssens" },
  { day: 3, start: 2, subject: "Frans", teacher: "Claes", explained: true },
  { day: 3, start: 3, subject: "Engels", teacher: "Willems" },
  { day: 3, start: 4, subject: "Natuurwetenschappen", teacher: "Goossens" },
  { day: 3, start: 5, subject: "Beeld", teacher: "Jacobs" },
  { day: 3, start: 6, subject: "Geschiedenis", teacher: "Wouters" },
  { day: 4, start: 0, subject: "Nederlands", teacher: "Peeters" },
  { day: 4, start: 1, subject: "Aardrijkskunde", teacher: "Wouters" },
  { day: 4, start: 2, subject: "Wiskunde", teacher: "Janssens" },
  { day: 4, start: 3, subject: "Godsdienst", teacher: "Dubois" },
  { day: 4, start: 4, subject: "Frans", teacher: "Claes" },
  { day: 4, start: 5, subject: "Engels", teacher: "Willems" },
  { day: 4, start: 6, subject: "Muziek", teacher: "Jacobs" },
];

export function HomePreview() {
  return (
    <figure className="relative">
      <div
        role="img"
        aria-label="Voorbeeld: het weekrooster van klas 1A in Roostr, met elk vak in de kleur van zijn vakgroep en de woensdagnamiddag vrij."
        className="rounded-2xl border border-rule bg-paper p-3 pb-10 sm:p-5 sm:pb-12 shadow-[0_30px_70px_-30px_rgba(0,25,94,0.45)]"
      >
        <div aria-hidden="true">
          <div className="mb-3 flex items-baseline justify-between gap-3 px-1">
            <p className="text-lg font-semibold">Klas 1A</p>
            <p className="rounded-full bg-good-bg px-2.5 py-0.5 text-xs font-medium text-good">Gepubliceerd</p>
          </div>
          <div
            className="grid gap-1 sm:gap-1.5"
            style={{ gridTemplateColumns: "1.25rem repeat(5, minmax(0, 1fr))", gridTemplateRows: `auto repeat(${periods}, minmax(2.1rem, 1fr))` }}
          >
            {days.map((day, d) => (
              <p key={day} className="pb-1 text-center text-xs font-semibold text-ink-soft" style={{ gridColumn: d + 2, gridRow: 1 }}>
                {day}
              </p>
            ))}
            {Array.from({ length: periods }, (_, p) => (
              <p
                key={p}
                className="flex items-center justify-center text-[11px] font-medium text-ink-soft tabular-nums"
                style={{ gridColumn: 1, gridRow: p + 2 }}
              >
                {p + 1}
              </p>
            ))}
            {/* Woensdagnamiddag: geen les, gearceerd zoals in het echte rooster. */}
            <div
              className="closed-slot flex items-center justify-center rounded-md border border-dashed border-rule"
              style={{ gridColumn: 4, gridRow: `6 / span 3` }}
            >
              <span className="text-[11px] text-ink-soft italic">vrij</span>
            </div>
            {week.map((b, i) => {
              const tone = subjectTone(b.subject);
              return (
                <div
                  key={`${b.day}-${b.start}`}
                  className={`lesson-in flex min-w-0 flex-col justify-center rounded-md border-l-[3px] px-1.5 py-1 sm:px-2 ${
                    b.explained ? "relative z-10 ring-[3px] ring-marker ring-offset-1" : ""
                  }`}
                  style={{
                    background: tone.bg,
                    borderColor: tone.edge,
                    gridColumn: b.day + 2,
                    gridRow: `${b.start + 2} / span ${b.len ?? 1}`,
                    animationDelay: `${120 + (b.day * periods + b.start) * 18}ms`,
                  }}
                  data-preview-lesson={i}
                >
                  <span className="truncate text-[11px] leading-tight font-semibold sm:text-xs" style={{ color: tone.edge }}>
                    <span className="lg:hidden">{short[b.subject] ?? b.subject}</span>
                    <span className="hidden lg:inline">{medium[b.subject] ?? b.subject}</span>
                  </span>
                  <span className="hidden truncate text-[11px] leading-tight text-ink-soft xl:block">{b.teacher}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <figcaption className="relative mx-4 -mt-6 rounded-xl bg-ink px-5 py-4 text-paper shadow-[0_18px_40px_-18px_rgba(0,15,66,0.7)] sm:mx-10 lg:-mr-6 lg:ml-16">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <span aria-hidden="true" className="inline-block size-2.5 rounded-sm bg-marker" />
          Waarom staat Frans hier?
        </p>
        <p className="mt-1.5 text-sm leading-relaxed text-paper/85">
          Op donderdag het 1ste lesuur kon het niet: mevrouw Claes geeft dan les in 2B. Roostr zette Frans op het 3de,
          zonder springuur voor de klas.
        </p>
      </figcaption>
    </figure>
  );
}
