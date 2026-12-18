import { FullLogo } from "@/components/Brand";
import Link from "next/link";

export default function Home() {
  return (
    <main id="inhoud" className="flex flex-1 items-center justify-center bg-paper px-6 py-16">
      <div className="w-full max-w-xl">
        <FullLogo className="mb-12 w-60" />
        <h1 className="text-4xl leading-tight font-semibold tracking-tight text-balance sm:text-5xl">
          Het lessenrooster van je school, samen gemaakt.
        </h1>
        <p className="mt-6 max-w-prose text-lg leading-relaxed text-ink-soft">
          Roostr puzzelt de lesopdrachten in tijdslots en lokalen, houdt rekening met beschikbaarheid en wensen, en
          zegt in gewone taal waarom iets niet past.
        </p>
        <div className="mt-10 flex flex-wrap items-center gap-4">
          <Link
            href="/scholen"
            className="rounded-lg bg-ink px-6 py-3 text-base font-medium text-paper transition-colors hover:bg-ink-deep"
          >
            Aanmelden
          </Link>
          <Link href="/demo" className="text-base font-medium underline underline-offset-4">
            Bekijk eerst de demoschool
          </Link>
        </div>
        <p className="mt-16 text-sm text-ink-soft">
          <Link href="/privacy" className="underline-offset-2 hover:text-ink hover:underline">
            Privacy en gegevens
          </Link>
        </p>
      </div>
    </main>
  );
}
