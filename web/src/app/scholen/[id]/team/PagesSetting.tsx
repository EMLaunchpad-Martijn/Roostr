"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveHiddenPages } from "@/app/scholen/school-actions";
import { optionalPages, schoolPages } from "@/lib/quick-nav";

const alarm = "rounded-md bg-alarm-bg px-3 py-2 text-sm text-alarm";

/** Een beheerder kiest welke onderdelen in de bovenbalk staan, bv. geen Stages of Examens in een school die ze niet gebruikt. */
export function PagesSetting({ organizationId, hidden }: { organizationId: string; hidden: string[] }) {
  const router = useRouter();
  const [off, setOff] = useState(() => new Set(hidden));
  const [saved, setSaved] = useState(() => [...hidden].sort().join());
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, startSaving] = useTransition();
  const dirty = [...off].sort().join() !== saved;
  const pages = schoolPages.filter((p) => optionalPages.includes(p.key));

  const save = () =>
    startSaving(async () => {
      const next = [...off];
      const res = await saveHiddenPages(organizationId, next);
      setResult(res.ok ? { ok: true, text: res.message ?? "Bewaard." } : { ok: false, text: res.error });
      if (res.ok) {
        setSaved(next.sort().join());
        router.refresh();
      }
    });

  return (
    <section className="mt-8 rounded-xl bg-paper p-6" aria-labelledby="pages-title" data-pages-setting>
      <h2 id="pages-title" className="text-lg font-semibold">
        Onderdelen in de bovenbalk
      </h2>
      <p className="mt-1 max-w-prose text-sm text-ink-soft">
        Gebruikt de school iets niet, zoals stages of examens? Vink het uit: dan staat het niet meer in de bovenbalk, voor niemand in de school. Rooster, Mijn dag,
        Vervangingen en Jaarkalender blijven altijd staan. Met Zoeken vind je een onderdeel nog wel.
      </p>
      <fieldset className="mt-3">
        <legend className="sr-only">Onderdelen in de bovenbalk</legend>
        <div className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {pages.map((p) => (
            <label key={p.key} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={!off.has(p.key)}
                onChange={(e) => {
                  setResult(null);
                  setOff((now) => {
                    const next = new Set(now);
                    if (e.target.checked) next.delete(p.key);
                    else next.add(p.key);
                    return next;
                  });
                }}
              />
              {p.label}
            </label>
          ))}
        </div>
      </fieldset>
      <button type="button" onClick={save} disabled={saving || !dirty} className="mt-4 rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper hover:bg-ink-deep disabled:opacity-80">
        {saving ? "Bezig…" : "Bovenbalk bewaren"}
      </button>
      {result && (
        <p role={result.ok ? "status" : "alert"} className={`mt-3 ${result.ok ? "text-sm text-good" : alarm}`}>
          {result.text}
        </p>
      )}
    </section>
  );
}
