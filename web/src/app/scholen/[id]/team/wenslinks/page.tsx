import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SchoolLogo } from "@/components/Brand";
import { PrintButton } from "@/components/PrintButton";
import { TopBar } from "@/components/TopBar";
import { can } from "@/lib/permissions";
import { qrCode } from "@/lib/qr";
import { getSchoolLogo } from "@/lib/server/logo";
import { getSchoolData } from "@/lib/server/schools";
import { getMembership, requireSession } from "@/lib/server/session";
import { listWishRequestDates } from "@/lib/server/teachers";
import { listWishLinks } from "@/lib/server/wish-links";
import { dayOf, inWishPeriod, wishPeriodOnPaper } from "@/lib/wish-period";

export const metadata: Metadata = { title: "Wenslinks afdrukken · Roostr", robots: { index: false, follow: false } };

export default function WishLinksPrintPage({ params, searchParams }: PageProps<"/scholen/[id]/team/wenslinks">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <WishLinksPrint params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function WishLinksPrint({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const session = await requireSession(`/scholen/${id}/team/wenslinks`);
  const membership = await getMembership(id, session.user.id);
  // Een wenslink geeft toegang zonder aanmelden: alleen wie ze ook bij Team ziet, drukt ze af.
  if (!membership || !can(membership.role, "gegevens", "bewerken")) notFound();
  const stored = await getSchoolData(id);
  const tokenOf = new Map((await listWishLinks(id)).map((l) => [l.teacherId, l.token]));
  const only = typeof query.leerkracht === "string" ? query.leerkracht : null;
  const period = stored?.wishFrom && stored.wishUntil ? { from: stored.wishFrom, until: stored.wishUntil } : null;
  // "Nog niet": alleen wie in deze periode (of ooit, zonder periode) nog geen wensen doorgaf, voor een tweede ronde kaartjes.
  const sent = new Set((await listWishRequestDates(id)).filter((r) => inWishPeriod(period, r.createdAt)).map((r) => r.teacherId));
  const withLink = (stored?.data.teachers ?? []).filter((t) => tokenOf.has(t.id));
  const notYet = withLink.filter((t) => !sent.has(t.id));
  const onlyMissing = query.nog === "1";
  const teachers = (onlyMissing ? notYet : withLink).filter((t) => !only || t.id === only);
  const logo = await getSchoolLogo(id);
  const h = await headers();
  const origin = process.env.BETTER_AUTH_URL ?? `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const periodText = wishPeriodOnPaper(period, dayOf(new Date()));

  return (
    <>
      <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} active="team" />
      <main id="inhoud" className="mx-auto w-full max-w-4xl p-6 print:max-w-none print:p-0" data-wish-link-cards={teachers.length}>
        <div className="flex flex-wrap items-end justify-between gap-4 print:hidden">
          <div className="max-w-prose">
            <h1 className="text-3xl font-semibold tracking-tight">Wenslinks afdrukken</h1>
            <p className="mt-2 text-ink-soft">
              Een kaartje per collega met een wenslink, om uit te knippen en in het vakje te leggen. Met de telefoon de code scannen
              is genoeg. Wie het kaartje heeft, kan wensen doorgeven voor die collega: geef het dus aan de juiste persoon.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Link href={`/scholen/${id}/team#wish-links-title`} className="rounded-lg px-4 py-2 font-medium shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-mist">
              Terug naar Team
            </Link>
            {teachers.length > 0 && <PrintButton label="Kaartjes afdrukken" />}
          </div>
        </div>
        {withLink.length > 0 && !only && (
          <nav className="mt-4 flex flex-wrap gap-2 text-sm print:hidden" aria-label="Welke kaartjes">
            {[
              { href: `/scholen/${id}/team/wenslinks`, label: `Iedereen met een wenslink (${withLink.length})`, current: !onlyMissing },
              { href: `/scholen/${id}/team/wenslinks?nog=1`, label: `Wie nog geen wensen doorgaf (${notYet.length})`, current: onlyMissing },
            ].map((l) => (
              <Link
                key={l.href}
                href={l.href}
                aria-current={l.current ? "page" : undefined}
                className={`rounded-lg px-3 py-1.5 font-medium ${l.current ? "bg-ink text-paper" : "shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-mist"}`}
              >
                {l.label}
              </Link>
            ))}
          </nav>
        )}
        {teachers.length === 0 ? (
          <p className="mt-6 rounded-xl bg-paper p-6 text-sm">
            {only
              ? "Deze collega heeft geen wenslink (meer)."
              : onlyMissing && withLink.length > 0
                ? "Iedereen met een wenslink gaf al wensen door."
                : "Er zijn nog geen wenslinks. Maak ze bij Team, onder Wensen doorgeven zonder account."}
          </p>
        ) : (
          <ul className="print-cards mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 print:mt-0 print:grid-cols-2 print:gap-0">
            {teachers.map((t) => {
              const url = `${origin}/wensen/${tokenOf.get(t.id)}`;
              const qr = qrCode(url);
              return (
                <li
                  key={t.id}
                  className="flex break-inside-avoid gap-4 rounded-xl border border-dashed border-ink-soft bg-white p-5 text-black print:rounded-none print:p-[5mm]"
                  data-wish-link-card={t.name}
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-2 print:gap-[1.5mm]">
                    <div className="flex items-center gap-2 text-xs print:text-[7pt]">
                      <SchoolLogo src={logo} schoolName={membership.schoolName} className="h-6 max-w-24 print:h-[5mm]" decorative />
                      <span>{membership.schoolName}</span>
                    </div>
                    <h2 className="text-lg font-semibold leading-tight print:text-[12pt]">{t.name || "Naamloos"}</h2>
                    <p className="text-sm leading-snug print:text-[8.5pt]">
                      <span className="font-semibold">Jouw wensen voor het rooster.</span> Scan de code met je telefoon en duid aan
                      wanneer je niet kan of liever geen les hebt. Later zie je er ook je week. Aanmelden hoeft niet.
                    </p>
                    {periodText && <p className="text-sm font-medium leading-snug print:text-[8.5pt]">{periodText}</p>}
                    <p className="mt-auto break-all font-mono text-[0.625rem] leading-tight print:text-[6.5pt]" data-wish-link-url>
                      {url}
                    </p>
                    <p className="text-[0.6875rem] leading-snug print:text-[7pt]">Deze link is alleen voor jou. Geef hem niet door.</p>
                  </div>
                  <svg
                    role="img"
                    aria-label={`QR-code met de wenslink van ${t.name}`}
                    viewBox={`0 0 ${qr.size} ${qr.size}`}
                    className="h-32 w-32 shrink-0 self-center bg-white print:h-[28mm] print:w-[28mm]"
                    shapeRendering="crispEdges"
                    data-wish-link-qr
                  >
                    <path d={qr.path} fill="#000" />
                  </svg>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </>
  );
}
