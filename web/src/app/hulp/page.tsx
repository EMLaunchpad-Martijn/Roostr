import type { Metadata } from "next";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { HelpList } from "@/components/HelpList";
import { TopBar } from "@/components/TopBar";
import { helpGroups, helpTopics } from "@/lib/help";
import { getMembership, getSession } from "@/lib/server/session";

export const metadata: Metadata = {
  title: "Hulp · Roostr",
  description: "Korte uitleg bij elk onderdeel van Roostr: gegevens invoeren, een rooster maken, vervangingen, dagplanning en meer.",
};

export default function HelpPage({ searchParams }: PageProps<"/hulp">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <Help searchParams={searchParams} />
    </Suspense>
  );
}

async function Help({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  // Vanuit een school: de links gaan meteen naar de juiste pagina van die school.
  const asked = typeof query.school === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(query.school) ? query.school : null;
  // Wie aangemeld is, houdt de bovenbalk van de school; anders zonder school (de links tonen dan alleen de naam).
  const session = await getSession();
  const membership = session && asked ? await getMembership(asked, session.user.id) : null;
  const school = membership ? asked : null;
  return (
    <>
      <TopBar userName={session?.user.name} school={membership && school ? { id: school, name: membership.schoolName } : undefined} active="hulp" />
      <main className="mx-auto w-full max-w-4xl p-6">
        <h1 className="text-3xl font-semibold tracking-tight">Hulp</h1>
        <p className="mt-2 max-w-prose text-ink-soft">
          Korte uitleg bij elk onderdeel, met de woorden die op de knoppen staan. Zoek een onderwerp of blader per thema.
        </p>
        <HelpList topics={helpTopics} groups={[...helpGroups]} school={school} initialQuery={typeof query.q === "string" ? query.q : ""} />
      </main>
      <PoweredBy />
    </>
  );
}
