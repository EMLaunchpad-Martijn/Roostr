import type { Metadata } from "next";
import Link from "next/link";
import { FullLogo } from "@/components/Brand";

export const metadata: Metadata = { title: "Niet gevonden · Roostr" };

export default function NotFound() {
  return (
    <main id="inhoud" className="flex flex-1 items-center justify-center bg-paper px-6 py-16">
      <div className="w-full max-w-md">
        <FullLogo className="mb-10 w-48" />
        <h1 className="text-3xl font-semibold tracking-tight">Deze pagina is niet gevonden</h1>
        <p className="mt-4 leading-relaxed text-ink-soft">
          De link klopt niet, of je hebt geen toegang tot deze school. Vraag de beheerder van je school om een
          uitnodiging als je erbij hoort.
        </p>
        <Link
          href="/scholen"
          className="mt-8 inline-block rounded-lg bg-ink px-5 py-2.5 text-sm font-medium text-paper hover:bg-ink-deep"
        >
          Naar mijn scholen
        </Link>
      </div>
    </main>
  );
}
