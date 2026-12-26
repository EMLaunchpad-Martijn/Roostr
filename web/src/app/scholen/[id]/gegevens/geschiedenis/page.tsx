import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { RestoreVersion } from "@/components/RestoreVersion";
import { TopBar } from "@/components/TopBar";
import { dataChanges, dataSize, HISTORY_KEEP } from "@/lib/data-history";
import { can } from "@/lib/permissions";
import type { SchoolData } from "@/lib/school-schema";
import { listDataHistory, userName } from "@/lib/server/data-history";
import { getSchoolData } from "@/lib/server/schools";
import { getMembership, requireSession } from "@/lib/server/session";

export const metadata: Metadata = { title: "Vorige versies van de gegevens · Roostr" };

export default function DataHistoryPage({ params }: PageProps<"/scholen/[id]/gegevens/geschiedenis">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <DataHistoryContent params={params} />
    </Suspense>
  );
}

const when = (d: Date) =>
  new Intl.DateTimeFormat("nl-BE", { timeZone: "Europe/Brussels", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d);

async function DataHistoryContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession(`/scholen/${id}/gegevens/geschiedenis`);
  const membership = await getMembership(id, session.user.id);
  if (!membership || !can(membership.role, "gegevens", "bewerken")) notFound();
  const stored = await getSchoolData(id);
  if (!stored) notFound();
  const history = await listDataHistory(id);
  const currentBy = await userName(stored.updatedBy);
  // Wat elke versie veranderde tegenover de versie ervoor (de volgende in de lijst).
  const versions: { version: number; data: SchoolData; at: Date; by: string | null }[] = [
    { version: stored.version, data: stored.data, at: stored.updatedAt, by: currentBy },
    ...history.map((h) => ({ version: h.version, data: h.data, at: h.updatedAt, by: h.by })),
  ];

  return (
    <>
      <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} active="rooster" />
      <main id="inhoud" className="mx-auto w-full max-w-4xl p-6" data-data-history>
        <p className="text-sm">
          <Link href={`/scholen/${id}`} className="underline underline-offset-2">
            Terug naar het rooster en de gegevens
          </Link>
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Vorige versies van de gegevens</h1>
        <p className="mt-2 max-w-prose text-ink-soft">
          Telkens iemand de gegevens bewaart, houdt Roostr de versie ervoor bij (de laatste {HISTORY_KEEP}). Ging er iets mis, zet dan
          een vorige versie terug. De gegevens van nu blijven dan ook bewaard, zodat je dat weer ongedaan kan maken. Roosters en
          vervangingen veranderen niet mee.
        </p>
        <ol className="mt-8 flex flex-col gap-3">
          {versions.map((v, i) => {
            const older = versions[i + 1];
            const changes = older ? dataChanges(older.data, v.data) : null;
            return (
              <li key={v.version} className="flex flex-wrap items-start justify-between gap-4 rounded-xl bg-paper p-5" data-data-version={v.version}>
                <div className="min-w-0">
                  <p className="font-semibold">
                    Versie {v.version}
                    {i === 0 && <span className="ml-2 rounded-full bg-mist px-2.5 py-0.5 text-sm font-medium">Nu in gebruik</span>}
                  </p>
                  <p className="mt-0.5 text-sm text-ink-soft">
                    {when(v.at)}
                    {v.by ? `, door ${v.by}` : ""}. {dataSize(v.data)}.
                  </p>
                  {changes && (
                    <p className="mt-2 text-sm" data-changes>
                      {changes.length ? `Tegenover versie ${older!.version}: ${changes.join("; ")}.` : `Hetzelfde als versie ${older!.version}.`}
                    </p>
                  )}
                </div>
                {i > 0 && <RestoreVersion organizationId={id} version={v.version} current={stored.version} />}
              </li>
            );
          })}
        </ol>
        {history.length === 0 && <p className="mt-4 text-ink-soft">Er zijn nog geen vorige versies: de gegevens werden nog niet opnieuw bewaard.</p>}
        <div className="mt-12">
          <PoweredBy />
        </div>
      </main>
    </>
  );
}
