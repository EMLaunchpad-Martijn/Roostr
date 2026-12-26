"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Done = { organizationId: string; name: string; summary: string; dropped: string[]; invited: number };

/** Een school terugzetten uit een back-up (een bestand van "Back-up downloaden" bij Team). */
export function RestoreSchoolForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<Done | null>(null);
  const router = useRouter();

  async function restore(form: HTMLFormElement) {
    const file = (form.elements.namedItem("file") as HTMLInputElement).files?.[0];
    const name = (form.elements.namedItem("name") as HTMLInputElement).value.trim();
    if (!file) return setError("Kies eerst een back-up.");
    setBusy(true);
    setError("");
    setDone(null);
    try {
      const response = await fetch(`/api/back-up?naam=${encodeURIComponent(name)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: await file.text(),
      });
      const result = (await response.json().catch(() => null)) as ({ ok: true } & Done) | { ok: false; error: string } | null;
      if (!result) setError("Er ging iets mis. Probeer het opnieuw.");
      else if (!result.ok) setError(result.error);
      else {
        setDone(result);
        form.reset();
        // De nieuwe school meteen in de lijst.
        router.refresh();
      }
    } catch {
      setError("Roostr is niet bereikbaar. Probeer het opnieuw.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="mt-6 border-t border-rule pt-4" data-restore>
      <summary className="cursor-pointer text-sm font-medium">Een school terugzetten uit een back-up</summary>
      <form
        className="mt-3 flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void restore(e.currentTarget);
        }}
      >
        <p className="text-xs text-ink-soft">
          Kies een bestand van &quot;Back-up downloaden&quot; (bij Team). Het wordt een nieuwe school waarvan jij beheerder bent; een
          school die al bestaat, verandert niet. Collega&apos;s met een account hier zijn meteen weer lid, de anderen krijgen een
          uitnodiging.
        </p>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Back-up
          <input name="file" type="file" accept=".json,application/json" required className="text-sm font-normal" />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Nieuwe naam (mag leeg)
          <input
            name="name"
            maxLength={80}
            placeholder="Zoals in de back-up"
            className="rounded-lg border border-rule px-3 py-2 font-normal outline-none focus:border-ink"
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg border border-ink px-5 py-2 text-sm font-medium hover:bg-mist disabled:opacity-80"
        >
          {busy ? "Bezig met terugzetten…" : "School terugzetten"}
        </button>
        <div role="status" aria-live="polite">
          {error && <p className="rounded-md bg-alarm-bg px-3 py-2 text-sm text-alarm">{error}</p>}
          {done && (
            <div className="rounded-md bg-good-bg px-3 py-2 text-sm" data-restored>
              <p>
                {done.name} is teruggezet: {done.summary}.
                {done.invited > 0 && ` ${done.invited === 1 ? "1 collega kreeg" : `${done.invited} collega's kregen`} een nieuwe uitnodiging (zie Team).`}
              </p>
              {done.dropped.length > 0 && <p className="mt-1">Niet teruggezet omdat het niet klopte: {done.dropped.join(", ")}.</p>}
              <Link href={`/scholen/${done.organizationId}`} className="mt-1 inline-block font-medium underline underline-offset-2">
                Naar {done.name}
              </Link>
            </div>
          )}
        </div>
      </form>
    </details>
  );
}
