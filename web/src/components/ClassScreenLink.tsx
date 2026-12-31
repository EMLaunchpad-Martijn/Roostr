"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { createClassScreenLink, disableClassScreenLink } from "@/app/scholen/class-display-actions";

const field = "rounded-lg border border-rule bg-paper px-3 py-2 text-sm outline-none focus:border-ink";

/**
 * De link voor het digibord in de klas: de dagplanning zonder aan te melden, groot, met wat nu bezig is.
 * Iedereen ziet de link van de eigen klas; wie het rooster publiceert, maakt of vernieuwt ze.
 */
export function ClassScreenLink({ organizationId, token: initial, classId, className, canManage }: { organizationId: string; token: string | null; classId: string; className: string; canManage: boolean }) {
  const [token, setToken] = useState(initial);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "",
  );
  const url = token ? `${origin}/klas/${token}?klas=${encodeURIComponent(classId)}` : "";

  const create = () =>
    startTransition(async () => {
      const result = await createClassScreenLink(organizationId);
      if (!result.ok) return setMessage({ ok: false, text: result.error });
      setToken(result.token ?? null);
      setMessage({ ok: true, text: token ? "Er is een nieuwe link. De vorige werkt niet meer op de digiborden." : "De link is klaar." });
    });
  const disable = () =>
    startTransition(async () => {
      const result = await disableClassScreenLink(organizationId);
      if (!result.ok) return setMessage({ ok: false, text: result.error });
      setToken(null);
      setMessage({ ok: true, text: "De link werkt niet meer op de digiborden." });
    });

  if (!token && !canManage) return null;
  return (
    <details className="mt-8 rounded-xl bg-paper p-5 print:hidden" data-class-screen-link={token ? "aan" : "uit"}>
      <summary className="cursor-pointer font-semibold">Op het digibord in de klas</summary>
      <p className="mt-2 max-w-prose text-sm text-ink-soft">
        Open deze link op het digibord of een scherm in de klas: de dag van {className} staat er groot op, met wat nu bezig is. Het
        scherm werkt zich elke minuut bij, ook als er een vervanging bijkomt. Je hoeft niet aan te melden. Er staan alleen vakken,
        leerkrachten en lokalen op.
      </p>
      {token ? (
        <div className="mt-3 flex flex-col gap-3">
          <input readOnly value={url} onFocus={(e) => e.target.select()} className={`${field} w-full font-mono`} aria-label="Link voor het digibord" />
          <div className="flex flex-wrap gap-2">
            <a href={url} target="_blank" rel="noreferrer" className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]">
              Openen
            </a>
            {canManage && (
              <>
                <button type="button" onClick={create} disabled={pending} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-rule)]">
                  Nieuwe link maken
                </button>
                <button type="button" onClick={disable} disabled={pending} className="rounded-lg px-4 py-2 text-sm font-medium text-alarm">
                  Link uitzetten
                </button>
              </>
            )}
          </div>
          <p className="max-w-prose text-sm text-ink-soft">
            Dezelfde link werkt ook als deurbordje voor een lokaal, op een scherm of tablet aan de deur:{" "}
            <a href={`${origin}/klas/${token}`} target="_blank" rel="noreferrer" className="font-medium text-ink underline" data-room-screens>
              kies een lokaal
            </a>
            .
          </p>
        </div>
      ) : (
        <button type="button" onClick={create} disabled={pending} className="mt-3 rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper disabled:opacity-60">
          Link maken
        </button>
      )}
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`mt-3 rounded-md px-3 py-2 text-sm ${message.ok ? "bg-mist" : "bg-alarm-bg text-alarm"}`}>
          {message.text}
        </p>
      )}
    </details>
  );
}
