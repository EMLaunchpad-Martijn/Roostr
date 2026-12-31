import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { TopBar } from "@/components/TopBar";
import { assistantAvailable } from "@/lib/assistant/run";
import { isPlatformAdmin, sinceText, type WeekCount } from "@/lib/platform-admin";
import { mailEnabled } from "@/lib/server/mail";
import { platformStats, systemHealth, type SchoolRow } from "@/lib/server/platform-stats";
import { getSession } from "@/lib/server/session";

// Het admin center: cijfers over heel Roostr, alleen voor de adressen in ROOSTR_ADMIN_EMAILS. Voor iedereen anders
// (ook zonder aanmelden) bestaat deze pagina niet. Geen inhoud van scholen: alleen tellingen.

export const metadata: Metadata = { title: "Admin center · Roostr", robots: { index: false, follow: false } };

export default function AdminPage() {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <Admin />
    </Suspense>
  );
}

const dateText = (d: Date) => d.toLocaleDateString("nl-BE", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Brussels" });
const weekText = (d: Date) => d.toLocaleDateString("nl-BE", { day: "numeric", month: "short", timeZone: "Europe/Brussels" });

async function Admin() {
  const session = await getSession();
  if (!session || !isPlatformAdmin(session.user, process.env.ROOSTR_ADMIN_EMAILS, mailEnabled())) notFound();

  const now = new Date();
  const [stats, health] = await Promise.all([platformStats(now), systemHealth()]);
  const { totals } = stats;
  const card = "rounded-xl bg-paper p-6";

  return (
    <>
      <TopBar userName={session.user.name} />
      <main id="inhoud" className="mx-auto w-full max-w-6xl p-6" data-admin-center>
        <h1 className="text-3xl font-semibold tracking-tight">Admin center</h1>
        <p className="mt-1 max-w-prose text-ink-soft">
          Heel Roostr in cijfers, over alle scholen heen. Alleen jij ziet deze pagina. Roosters, wensen en leerlingen
          staan er niet op.
        </p>

        <section aria-labelledby="in-cijfers" className="mt-8">
          <h2 id="in-cijfers" className="sr-only">
            In cijfers
          </h2>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Figure label="Accounts" value={totals.accounts} note={`${totals.newAccounts7} nieuw deze 7 dagen`} data="accounts" />
            <Figure label="Scholen" value={totals.schools} note={`${totals.newSchools7} nieuw deze 7 dagen`} data="scholen" />
            <Figure label="Actief, laatste 7 dagen" value={totals.active7} note={`${totals.active30} in de laatste 30 dagen`} data="actief" />
            <Figure
              label="Scholen met een gepubliceerd rooster"
              value={totals.published}
              note={totals.schools ? `${Math.round((totals.published / totals.schools) * 100)}% van alle scholen` : "nog geen scholen"}
              data="gepubliceerd"
            />
          </dl>
          <p className="mt-3 text-sm text-ink-soft">
            {totals.verified} van de {totals.accounts} accounts hebben hun e-mailadres bevestigd, {totals.twoFactor} gebruiken
            tweestapsverificatie. Actief betekent: in die periode aangemeld geweest.
          </p>
        </section>

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <section aria-labelledby="nieuwe-accounts" className={card}>
            <h2 id="nieuwe-accounts" className="text-lg font-semibold">
              Nieuwe accounts per week
            </h2>
            <WeekChart weeks={stats.accountWeeks} unit="accounts" />
          </section>
          <section aria-labelledby="nieuwe-scholen" className={card}>
            <h2 id="nieuwe-scholen" className="text-lg font-semibold">
              Nieuwe scholen per week
            </h2>
            <WeekChart weeks={stats.schoolWeeks} unit="scholen" />
          </section>
        </div>

        <section aria-labelledby="scholen" className={`mt-6 ${card}`}>
          <h2 id="scholen" className="text-lg font-semibold">
            Scholen
          </h2>
          <p className="mt-1 text-sm text-ink-soft">De school waar het laatst iets gebeurde, staat bovenaan.</p>
          <SchoolTable schools={stats.schools} now={now} />
        </section>

        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <section aria-labelledby="nieuwste" className={card}>
            <h2 id="nieuwste" className="text-lg font-semibold">
              Nieuwste accounts
            </h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[32rem] text-left text-sm">
                <thead className="text-ink-soft">
                  <tr className="border-b border-rule">
                    <th className="py-2 pr-4 font-medium">Naam</th>
                    <th className="py-2 pr-4 font-medium">E-mailadres</th>
                    <th className="py-2 pr-4 font-medium">Sinds</th>
                    <th className="py-2 text-right font-medium">Scholen</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.newestAccounts.map((a) => (
                    <tr key={a.id} className="border-b border-rule last:border-0">
                      <td className="py-2 pr-4 font-medium">{a.name}</td>
                      <td className="py-2 pr-4 break-all text-ink-soft">
                        {a.email}
                        {!a.verified && <span className="ml-2 inline-block rounded-full bg-warn-bg px-2 py-0.5 text-xs whitespace-nowrap text-ink">niet bevestigd</span>}
                      </td>
                      <td className="py-2 pr-4 whitespace-nowrap">{dateText(a.createdAt)}</td>
                      <td className="py-2 text-right tabular-nums">{a.schools}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section aria-labelledby="systeem" className={card} data-system>
            <h2 id="systeem" className="text-lg font-semibold">
              Systeem
            </h2>
            <ul className="mt-4 flex flex-col gap-3 text-sm">
              <Status ok={health.database} label="Database" yes="antwoordt" no="antwoordt niet" />
              <Status ok={health.solver} label="Rekendienst" yes="antwoordt" no="antwoordt niet (slaapt misschien)" />
              <Status ok={mailEnabled()} label="E-mail" yes="ingesteld" no="niet ingesteld: er gaan geen mails weg" />
              <Status ok={assistantAvailable()} label="AI-assistent" yes="staat aan" no="binnenkort (staat uit)" neutral />
            </ul>
            {process.env.RENDER_GIT_COMMIT && (
              <p className="mt-4 text-xs text-ink-soft">Versie {process.env.RENDER_GIT_COMMIT.slice(0, 7)}</p>
            )}
          </section>
        </div>
      </main>
      <PoweredBy />
    </>
  );
}

function Figure({ label, value, note, data }: { label: string; value: number; note: string; data: string }) {
  return (
    <div className="rounded-xl bg-paper p-5" data-figure={data}>
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className="mt-1 text-4xl font-semibold tracking-tight tabular-nums">{value}</dd>
      <dd className="mt-1 text-sm text-ink-soft">{note}</dd>
    </div>
  );
}

/** Staafjes per week: één reeks, één kleur. Over een staaf bewegen of erop tabben toont het aantal. */
function WeekChart({ weeks, unit }: { weeks: WeekCount[]; unit: string }) {
  const max = Math.max(1, ...weeks.map((w) => w.count));
  const total = weeks.reduce((s, w) => s + w.count, 0);
  const last = weeks[weeks.length - 1];
  return (
    <figure className="mt-4">
      <div className="flex h-40 items-end gap-0.5 border-b border-rule" aria-hidden="true">
        {weeks.map((w) => (
          <div key={w.start.toISOString()} className="group relative flex h-full flex-1 items-end justify-center">
            <div
              className="w-full max-w-7 rounded-t-[4px] bg-ink group-hover:bg-ink-soft"
              style={{ height: `${w.count ? Math.max(4, (w.count / max) * 100) : 0}%` }}
            />
            <span className="pointer-events-none absolute bottom-full z-10 mb-1 hidden rounded-md bg-ink-deep px-2 py-1 text-xs whitespace-nowrap text-paper group-hover:block">
              Week van {weekText(w.start)}: {w.count}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-ink-soft" aria-hidden="true">
        <span>{weekText(weeks[0].start)}</span>
        <span>deze week: {last.count}</span>
      </div>
      <figcaption className="mt-3 text-sm text-ink-soft">
        {total} {unit} in de laatste {weeks.length} weken.
      </figcaption>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-ink-soft underline-offset-2 hover:underline">Als tabel</summary>
        <table className="mt-2 w-full text-left">
          <thead className="text-ink-soft">
            <tr>
              <th className="py-1 font-medium">Week van</th>
              <th className="py-1 text-right font-medium">Aantal</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((w) => (
              <tr key={w.start.toISOString()} className="border-t border-rule">
                <td className="py-1">{weekText(w.start)}</td>
                <td className="py-1 text-right tabular-nums">{w.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

// De lijst toont de scholen waar het laatst iets gebeurde; de rest telt alleen mee.
const SCHOOLS_SHOWN = 50;

function SchoolTable({ schools, now }: { schools: SchoolRow[]; now: Date }) {
  if (!schools.length) return <p className="mt-4 text-sm">Er zijn nog geen scholen.</p>;
  const shown = schools.slice(0, SCHOOLS_SHOWN);
  const tone = { gepubliceerd: "bg-good-bg text-good", concept: "bg-warn-bg text-ink", "geen rooster": "bg-mist text-ink-soft" } as const;
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full min-w-[44rem] text-left text-sm" data-school-table>
        <thead className="text-ink-soft">
          <tr className="border-b border-rule">
            <th className="py-2 pr-4 font-medium">School</th>
            <th className="py-2 pr-4 text-right font-medium">Accounts</th>
            <th className="py-2 pr-4 text-right font-medium">Uitnodigingen</th>
            <th className="py-2 pr-4 text-right font-medium">Klassen</th>
            <th className="py-2 pr-4 text-right font-medium">Leerkrachten</th>
            <th className="py-2 pr-4 font-medium">Rooster</th>
            <th className="py-2 pr-4 font-medium">Laatst actief</th>
            <th className="py-2 font-medium">Sinds</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((s) => (
            <tr key={s.id} className="border-b border-rule last:border-0" data-school-row={s.name}>
              <th scope="row" className="py-2 pr-4 font-medium">
                {s.name}
              </th>
              <td className="py-2 pr-4 text-right tabular-nums">{s.members}</td>
              <td className="py-2 pr-4 text-right tabular-nums">{s.invitations}</td>
              <td className="py-2 pr-4 text-right tabular-nums">{s.classes}</td>
              <td className="py-2 pr-4 text-right tabular-nums">{s.teachers}</td>
              <td className="py-2 pr-4">
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${tone[s.status]}`}>
                  {s.status}
                  {s.status !== "geen rooster" && ` (${s.versions} ${s.versions === 1 ? "versie" : "versies"})`}
                </span>
              </td>
              <td className="py-2 pr-4 whitespace-nowrap">{sinceText(s.lastActivity, now)}</td>
              <td className="py-2 whitespace-nowrap text-ink-soft">{dateText(s.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {schools.length > shown.length && (
        <p className="mt-3 text-sm text-ink-soft">
          En nog {schools.length - shown.length} scholen waar langer niets gebeurde.
        </p>
      )}
    </div>
  );
}

function Status({ ok, label, yes, no, neutral = false }: { ok: boolean; label: string; yes: string; no: string; neutral?: boolean }) {
  const mark = ok ? "bg-good" : neutral ? "bg-ink-soft" : "bg-alarm";
  return (
    <li className="flex items-start gap-2.5" data-status={label} data-ok={ok ? "ja" : "nee"}>
      <span aria-hidden="true" className={`mt-1.5 inline-block size-2.5 shrink-0 rounded-full ${mark}`} />
      <span>
        <span className="font-medium">{label}</span>: {ok ? yes : no}
      </span>
    </li>
  );
}
