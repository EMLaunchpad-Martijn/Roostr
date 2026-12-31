import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PoweredBy, SchoolLogo } from "@/components/Brand";
import { TopBar } from "@/components/TopBar";
import { Tutorial } from "@/components/Tutorial";
import { tutorialKind } from "@/lib/tutorial";
import { tutorialDone } from "@/lib/server/tutorial";
import { roleLabels, type RoleName } from "@/lib/permissions";
import { listSchools } from "@/lib/server/schools";
import { requireSession } from "@/lib/server/session";
import { currentSchoolYear } from "@/lib/new-school";
import { dayOf } from "@/lib/wish-period";
import { isPlatformAdmin } from "@/lib/platform-admin";
import { mailEnabled } from "@/lib/server/mail";
import { CreateSchoolForm } from "./CreateSchoolForm";
import { RestoreSchoolForm } from "./RestoreSchoolForm";

export const metadata: Metadata = { title: "Mijn scholen · Roostr" };

export default function SchoolsPage({ searchParams }: PageProps<"/scholen">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <Schools searchParams={searchParams} />
    </Suspense>
  );
}

async function Schools({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await requireSession("/scholen");
  const schools = await listSchools(session.user.id);
  // Een nieuw account krijgt eerst de rondleiding; bij Hulp kan je ze opnieuw doen (?rondleiding=1).
  const again = (await searchParams).rondleiding === "1";
  const showTutorial = again || !(await tutorialDone(session.user.id));

  return (
    <>
      <TopBar userName={session.user.name} />
      <main id="inhoud" className="mx-auto grid w-full max-w-5xl gap-8 p-6 md:grid-cols-[1fr_22rem]">
        {showTutorial && <Tutorial kind={tutorialKind(schools.map((s) => s.role))} className="md:col-span-2" />}
        <section>
          <h1 className="text-3xl font-semibold tracking-tight">Mijn scholen</h1>
          {isPlatformAdmin(session.user, process.env.ROOSTR_ADMIN_EMAILS, mailEnabled()) && (
            <p className="mt-2 text-sm">
              <Link href="/admin" className="font-medium underline underline-offset-2">
                Naar het admin center van Roostr
              </Link>
            </p>
          )}
          {schools.length === 0 ? (
            <p className="mt-4 max-w-prose text-ink-soft">
              Je werkt nog aan geen enkele school mee. Maak hiernaast een school aan, of vraag een collega om je uit te
              nodigen.
            </p>
          ) : (
            <ul className="mt-6 flex flex-col gap-2">
              {schools.map((s) => (
                <li key={s.id}>
                  <Link
                    href={`/scholen/${s.id}`}
                    className="flex items-center justify-between gap-4 rounded-xl bg-paper px-5 py-4 hover:shadow-[0_0_0_2px_var(--color-rule)]"
                  >
                    <span className="flex items-center gap-4">
                      <SchoolLogo src={s.logo} schoolName={s.name} decorative className="h-10 max-w-32" />
                      <span className="text-lg font-medium">{s.name}</span>
                    </span>
                    <span className="text-sm text-ink-soft">{roleLabels[s.role as RoleName] ?? s.role}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <aside className="self-start rounded-xl bg-paper p-5">
          <h2 className="text-lg font-semibold">School aanmaken</h2>
          <p className="mt-1 text-sm text-ink-soft">Jij wordt beheerder en kan daarna collega&apos;s uitnodigen.</p>
          <CreateSchoolForm startYear={currentSchoolYear(dayOf(new Date()))} />
          <RestoreSchoolForm />
        </aside>
      </main>
      <PoweredBy />
    </>
  );
}
