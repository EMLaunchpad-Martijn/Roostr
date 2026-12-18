"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { createFeedLink, disableFeedLink } from "@/app/scholen/feed-actions";

const field = "rounded-lg border border-rule bg-paper px-3 py-2 text-sm outline-none focus:border-ink";

/** Het eigen agenda-abonnement: een geheime link voor Outlook, Google Agenda of de agenda op de telefoon. */
export function FeedLink({ organizationId, token: initial }: { organizationId: string; token: string | null }) {
  const [token, setToken] = useState(initial);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "",
  );
  const url = token ? `${origin}/agenda/${token}.ics` : "";
  // webcal:// opent op een telefoon of Mac meteen de agenda met de vraag om te abonneren.
  const webcal = url.replace(/^https?:\/\//, "webcal://");

  const create = () =>
    startTransition(async () => {
      const result = await createFeedLink(organizationId);
      if (!result.ok) return setMessage({ ok: false, text: result.error });
      setToken(result.token ?? null);
      setMessage({ ok: true, text: token ? "Er is een nieuwe link. De vorige werkt niet meer: abonneer opnieuw met deze link." : "De link is klaar." });
    });
  const disable = () =>
    startTransition(async () => {
      const result = await disableFeedLink(organizationId);
      if (!result.ok) return setMessage({ ok: false, text: result.error });
      setToken(null);
      setMessage({ ok: true, text: "Het abonnement werkt niet meer. Haal de agenda ook weg in je agenda-app." });
    });

  return (
    <details className="mt-8 rounded-xl bg-paper p-5 print:hidden" data-feed-link={token ? "aan" : "uit"}>
      <summary className="cursor-pointer font-semibold">Mijn dag in mijn eigen agenda</summary>
      <p className="mt-2 max-w-prose text-sm text-ink-soft">
        Met een abonnement staat je dag altijd bijgewerkt in Outlook, Google Agenda of de agenda op je telefoon: je lessen, wat
        wegvalt of erbij komt door vervangingen, toezichten, klassenraden, examens en uitstappen, van vorige week tot acht weken
        vooruit. Je agenda haalt de wijzigingen zelf op, meestal om de paar uur. De link is geheim: deel ze met niemand.
      </p>
      {token ? (
        <div className="mt-3 flex flex-col gap-3">
          <input readOnly value={url} onFocus={(e) => e.target.select()} className={`${field} w-full font-mono`} aria-label="Link voor je agenda" />
          <ul className="list-disc space-y-1 pl-5 text-sm text-ink-soft">
            <li>Outlook: Agenda toevoegen, Abonneren vanaf internet, en plak de link.</li>
            <li>Google Agenda: naast Andere agenda&apos;s op +, Via URL, en plak de link.</li>
            <li>iPhone of Mac: tik op Abonneren hieronder.</li>
          </ul>
          <div className="flex flex-wrap gap-2">
            <a href={webcal} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]">
              Abonneren
            </a>
            <button type="button" onClick={create} disabled={pending} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-rule)]">
              Nieuwe link maken
            </button>
            <button type="button" onClick={disable} disabled={pending} className="rounded-lg px-4 py-2 text-sm font-medium text-alarm">
              Abonnement uitzetten
            </button>
          </div>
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
