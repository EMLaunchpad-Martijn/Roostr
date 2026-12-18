import type { Metadata } from "next";
import Link from "next/link";
import { PoweredBy } from "@/components/Brand";
import { TopBar } from "@/components/TopBar";

export const metadata: Metadata = { title: "Account verwijderd · Roostr" };

export default function AccountDeletedPage() {
  return (
    <>
      <TopBar />
      <main id="inhoud" className="mx-auto w-full max-w-xl p-6 pt-16">
        <h1 className="text-3xl font-semibold tracking-tight">Je account is verwijderd</h1>
        <p className="mt-3 max-w-prose leading-relaxed text-ink-soft">
          Je naam, e-mailadres en aanmeldingen zijn weg uit Roostr. Scholen waar je alleen aan werkte, zijn mee
          verwijderd.
        </p>
        <p className="mt-6">
          <Link href="/" className="font-medium underline underline-offset-2">
            Naar de startpagina
          </Link>
        </p>
      </main>
      <PoweredBy />
    </>
  );
}
