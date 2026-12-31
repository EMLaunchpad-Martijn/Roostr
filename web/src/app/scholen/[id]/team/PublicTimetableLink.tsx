"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { createPublicTimetableLink, disablePublicTimetableLink, setPublicTimetableShowTeachers } from "@/app/scholen/public-timetable-actions";

const field = "rounded-lg border border-rule bg-paper px-3 py-2 text-sm outline-none focus:border-ink";

type Props = { organizationId: string; initial: { token: string; showTeachers: boolean } | null; classes: { id: string; name: string }[] };

/** De geheime link met het weekrooster van elke klas, voor ouders en leerlingen (zonder aanmelden). */
export function PublicTimetableLink({ organizationId, initial, classes }: Props) {
  const [token, setToken] = useState(initial?.token ?? null);
  const [showTeachers, setShowTeachers] = useState(initial?.showTeachers ?? true);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "",
  );
  const url = token ? `${origin}/rooster/${token}` : "";

  const create = () =>
    startTransition(async () => {
      const result = await createPublicTimetableLink(organizationId);
      if (!result.ok) return setMessage({ ok: false, text: result.error });
      setToken(result.token ?? null);
      setMessage({ ok: true, text: token ? "Er is een nieuwe link. De vorige werkt niet meer." : "De link is klaar." });
    });
  const disable = () =>
    startTransition(async () => {
      const result = await disablePublicTimetableLink(organizationId);
      if (!result.ok) return setMessage({ ok: false, text: result.error });
      setToken(null);
      setMessage({ ok: true, text: "De link werkt niet meer." });
    });
  const toggle = (value: boolean) => {
    // Het vinkje volgt meteen; lukt het bewaren niet, dan springt het terug.
    setShowTeachers(value);
    startTransition(async () => {
      const result = await setPublicTimetableShowTeachers(organizationId, value);
      if (!result.ok) {
        setShowTeachers(!value);
        return setMessage({ ok: false, text: result.error });
      }
      setMessage({ ok: true, text: value ? "De namen van de leerkrachten staan op het rooster." : "De namen van de leerkrachten staan niet meer op het rooster." });
    });
  };

  return (
    <section className="mt-8 rounded-xl bg-paper p-6" aria-labelledby="public-title" data-public-timetable={token ? "aan" : "uit"}>
      <h2 id="public-title" className="text-lg font-semibold">
        Rooster voor ouders en leerlingen
      </h2>
      <p className="mt-1 max-w-prose text-sm text-ink-soft">
        Een link met het weekrooster van elke klas, zonder aan te melden: om op de website van de school, in de nieuwsbrief of in
        een bericht aan de ouders te zetten. Er staan alleen het gepubliceerde rooster, de vrije dagen en de toetsen en taken uit
        de toetsenkalender op, geen afwezigheden, vervangingen of leerlingen.
      </p>
      {token ? (
        <div className="mt-4 flex flex-col gap-3">
          <input readOnly value={url} onFocus={(e) => e.target.select()} className={`${field} w-full font-mono`} aria-label="Link voor ouders en leerlingen" />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={showTeachers} disabled={pending} onChange={(e) => toggle(e.target.checked)} />
            De namen van de leerkrachten tonen
          </label>
          <div className="flex flex-wrap gap-2">
            <a href={url} target="_blank" rel="noreferrer" className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]">
              Openen
            </a>
            <button type="button" onClick={create} disabled={pending} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-rule)]">
              Nieuwe link maken
            </button>
            <button type="button" onClick={disable} disabled={pending} className="rounded-lg px-4 py-2 text-sm font-medium text-alarm">
              Link uitzetten
            </button>
          </div>
          {classes.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer font-medium">Een link per klas</summary>
              <ul className="mt-2 flex flex-col gap-1" data-public-class-links>
                {classes.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-baseline gap-x-3">
                    <span className="w-16 font-medium">{c.name}</span>
                    <code className="break-all text-ink-soft">{`${url}?klas=${encodeURIComponent(c.id)}`}</code>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      ) : (
        <button type="button" onClick={create} disabled={pending} className="mt-4 rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper disabled:opacity-60">
          Link maken
        </button>
      )}
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`mt-3 rounded-md px-3 py-2 text-sm ${message.ok ? "bg-mist" : "bg-alarm-bg text-alarm"}`}>
          {message.text}
        </p>
      )}
    </section>
  );
}
