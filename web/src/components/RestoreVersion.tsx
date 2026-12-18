"use client";

import { useState, useTransition } from "react";
import { restoreSchoolData } from "@/app/scholen/actions";

/** Een vorige versie van de gegevens terugzetten (na een bevestiging). */
export function RestoreVersion({ organizationId, version, current }: { organizationId: string; version: number; current: number }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const restore = () => {
    if (!window.confirm(`Versie ${version} terugzetten? De gegevens van nu blijven bewaard als versie ${current}, dus je kan dit ook weer ongedaan maken.`)) return;
    startTransition(async () => {
      const result = await restoreSchoolData(organizationId, version, current);
      if (!result.ok) return setError(result.error);
      // Een volledige navigatie: met router.push zou de werkruimte haar oude gegevens uit het geheugen houden.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(`/scholen/${organizationId}?teruggezet=${version}`);
    });
  };
  return (
    <div className="flex flex-col items-end gap-1">
      <button type="button" onClick={restore} disabled={pending} className="rounded-lg px-4 py-2 text-sm font-medium whitespace-nowrap shadow-[inset_0_0_0_1px_var(--color-ink)] disabled:opacity-60">
        {pending ? "Bezig…" : "Deze versie terugzetten"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-alarm">
          {error}
        </p>
      )}
    </div>
  );
}
