import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Suspense } from "react";
import { HeaderLogo, SchoolLogo } from "@/components/Brand";
import { WeekEntry } from "@/components/WeekEntry";
import { weekdayNames } from "@/lib/holidays";
import { daySummary, type MyDay } from "@/lib/my-day";
import { weekRangeText, weekSummaryText } from "@/lib/my-week";
import { defaultMonday, shiftWeek } from "@/lib/public-week";
import { getDailySchoolData } from "@/lib/server/activities";
import { guestDays } from "@/lib/server/my-day";
import { dayIndexOf, weekDates } from "@/lib/substitutions";
import { isScreenToken } from "@/lib/screen";
import { getSchoolLogo } from "@/lib/server/logo";
import { latestWishRequest } from "@/lib/server/teachers";
import { findWishLink } from "@/lib/server/wish-links";
import { dayOf, wishPeriodForTeacher, wishPeriodRefusal } from "@/lib/wish-period";
import { LinkWishes } from "./LinkWishes";
import { AccountRequest } from "./AccountRequest";
import { getAccountRequest } from "@/lib/server/account-requests";
import { listTeacherLinks } from "@/lib/server/teachers";

export const metadata: Metadata = {
  title: "Wensen doorgeven · Roostr",
  // Een geheime link: niet in zoekmachines en geen voorbeeld bij het delen.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function WishLinkPage({ params, searchParams }: PageProps<"/wensen/[token]">) {
  return (
    <Suspense fallback={null}>
      <WishLink params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function WishLink({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await params;
  const nextWeek = (await searchParams).week === "volgende";
  if (!isScreenToken(token)) notFound();
  const link = await findWishLink(token);
  const teacher = link?.data.teachers.find((t) => t.id === link.teacherId);
  if (!link || !teacher) notFound();
  const logo = await getSchoolLogo(link.organizationId);
  const request = await latestWishRequest(link.organizationId, teacher.id);
  const period = link.wishFrom && link.wishUntil ? { from: link.wishFrom, until: link.wishUntil } : null;
  const today = dayOf(new Date());
  // Het eigen rooster, zodra er een gepubliceerd is: deze week (in het weekend al de volgende) of de week erna.
  const daily = await getDailySchoolData(link.organizationId);
  const monday = shiftWeek(defaultMonday(today), nextWeek ? 1 : 0);
  const dates = weekDates(link.data, monday);
  const days = await guestDays(link.organizationId, daily?.data ?? link.data, daily?.activities ?? null, teacher.id, dates);
  const week = dates.map((d) => days.get(d) ?? null);
  const showWeek = nextWeek || week.some((d) => d !== null);
  const h = await headers();
  const origin = process.env.BETTER_AUTH_URL ?? `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const feedUrl = `${origin}/wensen/${token}/agenda.ics`;
  // Wie nog geen account heeft, kan er hier een aanvragen.
  const hasAccount = (await listTeacherLinks(link.organizationId)).some((l) => l.teacherId === teacher.id);
  const accountRequest = hasAccount ? null : await getAccountRequest(link.organizationId, teacher.id);

  return (
    <main id="inhoud" className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center gap-4">
        <SchoolLogo src={logo} schoolName={link.schoolName} className="h-12 max-w-48" />
        <p className="text-lg font-medium">{link.schoolName}</p>
      </header>
      <section className="flex flex-col gap-4 rounded-xl bg-paper p-4 text-ink sm:p-6">
        <h1 className="text-2xl font-semibold">Wensen van {teacher.name || "deze leerkracht"}</h1>
        <LinkWishes
          token={token}
          grid={link.data.grid}
          teacher={{ ...teacher }}
          request={
            request
              ? { unavailable: request.unavailable, wishes: request.wishes, note: request.note, status: request.status, createdAt: request.createdAt.toISOString() }
              : null
          }
          period={wishPeriodForTeacher(period, today)}
          closed={wishPeriodRefusal(period, today) !== null}
        />
      </section>
      {showWeek && (
        <section className="flex flex-col gap-3 rounded-xl bg-paper p-4 text-ink sm:p-6" aria-labelledby="jouw-week" data-guest-week>
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="jouw-week" className="scroll-mt-4 text-xl font-semibold">
              Jouw week <span className="text-base font-normal text-ink-soft">{weekRangeText(dates)}</span>
            </h2>
            <Link href={nextWeek ? `/wensen/${token}#jouw-week` : `/wensen/${token}?week=volgende#jouw-week`} className="text-sm font-medium underline underline-offset-2">
              {nextWeek ? "Terug naar deze week" : "Volgende week"}
            </Link>
          </div>
          {week.every((d) => d === null) ? (
            <p className="text-sm text-ink-soft">Er is nog geen gepubliceerd rooster voor deze week.</p>
          ) : (
            <>
              <p className="text-sm font-medium" data-week-summary>
                {weekSummaryText(week, nextWeek ? "Volgende week" : "Deze week")}
              </p>
              <ol className="flex flex-col gap-3" aria-label="Dagen van de week">
                {dates.map((d, i) => (
                  <GuestDay key={d} date={d} today={today} day={week[i]} weekday={weekdayNames[dayIndexOf(link.data.grid, d) ?? 0]} />
                ))}
              </ol>
              <p className="text-xs text-ink-soft">
                Met vervangingen en toezichten zoals ze nu gepland zijn. Begeleiding van leerlingen en stages staan hier niet.
              </p>
              <details className="rounded-lg border border-rule p-3 text-sm" data-guest-feed>
                <summary className="cursor-pointer font-medium">Je week in je eigen agenda</summary>
                <p className="mt-2 text-ink-soft">
                  Met een abonnement staan je lessen, vervangingen en toezichten altijd bijgewerkt in Outlook, Google Agenda of de
                  agenda op je telefoon, van vorige week tot acht weken vooruit. Ook deze link is alleen voor jou.
                </p>
                <input
                  readOnly
                  value={feedUrl}
                  aria-label="Link voor je agenda"
                  className="mt-2 w-full rounded-lg border border-rule bg-paper px-3 py-2 font-mono text-xs"
                />
                <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-soft">
                  <li>Outlook: Agenda toevoegen, Abonneren vanaf internet, en plak de link.</li>
                  <li>Google Agenda: naast Andere agenda&apos;s op +, Via URL, en plak de link.</li>
                  <li>iPhone of Mac: tik op Abonneren.</li>
                </ul>
                <a
                  href={feedUrl.replace(/^https?:\/\//, "webcal://")}
                  className="mt-3 inline-block rounded-lg px-4 py-2 font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]"
                >
                  Abonneren
                </a>
              </details>
            </>
          )}
        </section>
      )}
      {!hasAccount && (
        <section className="flex flex-col gap-3 rounded-xl bg-paper p-4 text-ink sm:p-6" aria-labelledby="een-account" data-account-section>
          <h2 id="een-account" className="text-xl font-semibold">
            Een account voor Roostr
          </h2>
          <p className="text-sm text-ink-soft">
            Met een account zie je ook Mijn dag met je vervangingen, krijg je meldingen en kan je lesuren ruilen. Laat je
            e-mailadres achter: de roostermaker beslist en nodigt je uit.
          </p>
          <AccountRequest
            token={token}
            request={
              accountRequest
                ? {
                    email: accountRequest.email,
                    status: accountRequest.status,
                    invitationId: accountRequest.invitationExpired ? null : accountRequest.invitationId,
                  }
                : null
            }
          />
        </section>
      )}
      <footer className="mt-auto flex flex-wrap items-center justify-between gap-4 text-sm text-ink-soft">
        <p className="max-w-prose">
          Deze link is alleen voor jou: wie hem heeft, ziet jouw week en kan jouw wensen doorgeven. De roostermaker kan hem intrekken.
        </p>
        <HeaderLogo />
      </footer>
    </main>
  );
}

function GuestDay({ date, today, day, weekday }: { date: string; today: string; day: MyDay | null; weekday: string }) {
  const isToday = date === today;
  return (
    <li
      className={`rounded-lg border border-rule p-3 ${isToday ? "shadow-[inset_4px_0_0_var(--color-marker)]" : ""}`}
      data-week-day={date}
      aria-current={isToday ? "date" : undefined}
    >
      <h3 className="font-semibold">
        <span className="capitalize">{weekday}</span>{" "}
        <span className="font-normal text-ink-soft">
          {Number(date.slice(8, 10))}/{Number(date.slice(5, 7))}
          {isToday && " (vandaag)"}
        </span>
      </h3>
      {!day ? (
        <p className="mt-1 text-sm text-ink-soft">Nog geen rooster.</p>
      ) : day.closed ? (
        <p className="mt-1 text-sm text-ink-soft">{day.closed}</p>
      ) : (
        <>
          <p className="mt-0.5 text-sm text-ink-soft">{daySummary(day)}</p>
          {day.absence && (
            <p className="mt-2 rounded-md bg-warn-bg px-2 py-1 text-sm" data-absent>
              Je bent afwezig{day.absence.part ? ` in de ${day.absence.part}` : ", de hele dag"}
            </p>
          )}
          {day.entries.length > 0 && (
            <ul className="mt-2 flex flex-col gap-1">
              {day.entries.map((e) => (
                <WeekEntry key={e.key} entry={e} />
              ))}
            </ul>
          )}
        </>
      )}
    </li>
  );
}
