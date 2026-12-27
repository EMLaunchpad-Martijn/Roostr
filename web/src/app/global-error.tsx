"use client";

import "@fontsource-variable/lexend";
import "./globals.css";
import { useEffect } from "react";

// Als zelfs de buitenste opmaak van Roostr faalt: een eigen pagina met html en body, zonder iets van de rest.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="nl-BE" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <main id="inhoud" className="flex flex-1 items-center justify-center bg-paper px-6 py-16 text-ink">
          <div className="w-full max-w-md">
            <p className="mb-10 text-2xl font-semibold text-ink">Roostr</p>
            <h1 className="text-3xl font-semibold tracking-tight">Er ging iets mis</h1>
            <p className="mt-4 leading-relaxed text-ink-soft">
              Roostr kon niet starten. Wat je al bewaard had, is niet verloren. Probeer het opnieuw, of kom over een paar
              minuten terug.
            </p>
            <button type="button" onClick={() => retry()} className="mt-8 rounded-lg bg-ink px-5 py-2.5 text-sm font-medium text-paper hover:bg-ink-deep">
              Opnieuw proberen
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
