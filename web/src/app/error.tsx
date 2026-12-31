"use client";

import { useEffect } from "react";
import { FullLogo } from "@/components/Brand";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main id="inhoud" className="flex flex-1 items-center justify-center bg-paper px-6 py-16">
      <div className="w-full max-w-md">
        <FullLogo className="mb-10 w-48" />
        <h1 className="text-3xl font-semibold tracking-tight">Er ging iets mis</h1>
        <p className="mt-4 leading-relaxed text-ink-soft">
          Roostr kon deze pagina niet tonen. Wat je al bewaard had, is niet verloren. Probeer het opnieuw.
        </p>
        <button
          type="button"
          onClick={() => retry()}
          className="mt-8 rounded-lg bg-ink px-5 py-2.5 text-sm font-medium text-paper hover:bg-ink-deep"
        >
          Opnieuw proberen
        </button>
      </div>
    </main>
  );
}
