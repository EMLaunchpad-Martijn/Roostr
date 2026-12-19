"use client";

import Link from "next/link";
import { useState, useSyncExternalStore, useTransition } from "react";
import { makeMissingWishLinks, makeWishLink, removeWishLink } from "@/app/scholen/wish-link-actions";

const field = "rounded-lg border border-rule bg-paper px-3 py-2 text-sm outline-none focus:border-ink";

type Props = {
  organizationId: string;
  teachers: { id: string; name: string; hasAccount: boolean }[];
  initial: { teacherId: string; token: string }[];
};

/** Geheime links waarmee een leerkracht zonder account zelf wensen doorgeeft. */
export function WishLinks({ organizationId, teachers, initial }: Props) {
  const [links, setLinks] = useState(() => new Map(initial.map((l) => [l.teacherId, l.token])));
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "",
  );
  const urlOf = (token: string) => `${origin}/wensen/${token}`;
  const missing = teachers.filter((t) => !links.has(t.id) && !t.hasAccount).length;

  const change = (teacherId: string, token: string | null) =>
    setLinks((old) => {
      const next = new Map(old);
      if (token) next.set(teacherId, token);
      else next.delete(teacherId);
      return next;
    });
  const make = (teacherId: string, name: string) =>
    startTransition(async () => {
      const had = links.has(teacherId);
      const result = await makeWishLink(organizationId, teacherId);
      if (!result.ok) return setMessage({ ok: false, text: result.error });
      change(teacherId, result.token ?? null);
      setMessage({ ok: true, text: had ? `${name} heeft een nieuwe link. De vorige werkt niet meer.` : `De link voor ${name} is klaar.` });
    });
  const makeAll = () =>
    startTransition(async () => {
      const result = await makeMissingWishLinks(organizationId);
      if (!result.ok) return setMessage({ ok: false, text: result.error });
      for (const l of result.links ?? []) change(l.teacherId, l.token);
      const n = result.links?.length ?? 0;
      setMessage({ ok: true, text: n === 1 ? "Er is 1 link bijgekomen." : `Er zijn ${n} links bijgekomen.` });
    });
  const remove = (teacherId: string, name: string) =>
    startTransition(async () => {
      const result = await removeWishLink(organizationId, teacherId);
      if (!result.ok) return setMessage({ ok: false, text: result.error });
      change(teacherId, null);
      setMessage({ ok: true, text: `De link van ${name} werkt niet meer.` });
    });
  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setMessage({ ok: true, text: done });
    } catch {
      setMessage({ ok: false, text: "Kopiëren lukte niet. Selecteer de link en kopieer hem zelf." });
    }
  };
  const allText = teachers
    .filter((t) => links.has(t.id))
    .map((t) => `${t.name}: ${urlOf(links.get(t.id)!)}`)
    .join("\n");

  return (
    <section className="mt-8 rounded-xl bg-paper p-6" aria-labelledby="wish-links-title" data-wish-links={links.size}>
      <h2 id="wish-links-title" className="text-lg font-semibold">
        Wensen doorgeven zonder account
      </h2>
      <p className="mt-1 max-w-prose text-sm text-ink-soft">
        Heeft een collega (nog) geen account? Stuur een eigen geheime link, bv. in een bericht op het schoolplatform, of druk kaartjes met een QR-code af voor in het vakje. Daarmee duidt
        die collega zelf aan wanneer hij of zij niet kan of liever geen les heeft, zonder aan te melden. Zodra er een gepubliceerd rooster is, ziet die collega er ook de eigen week. Wat binnenkomt, zie je bij
        Wensen van leerkrachten, en je beslist zelf of het in de gegevens komt. Dezelfde periode geldt als voor wie een account heeft.
        Wie de link heeft, kan wensen doorgeven voor die collega: trek hem in als hij bij de verkeerde persoon terechtkwam.
      </p>
      {teachers.length === 0 ? (
        <p className="mt-4 text-sm">Er staan nog geen leerkrachten in de gegevens.</p>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap gap-2">
            {missing > 0 && (
              <button type="button" onClick={makeAll} disabled={pending} className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-paper disabled:opacity-60">
                Maak wenslinks voor iedereen zonder account ({missing})
              </button>
            )}
            {links.size > 0 && (
              <button
                type="button"
                onClick={() => copy(allText, links.size === 1 ? "De link is gekopieerd." : `${links.size} links zijn gekopieerd, met de naam ervoor.`)}
                className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]"
              >
                Kopieer alle wenslinks
              </button>
            )}
            {links.size > 0 && (
              <Link
                href={`/scholen/${organizationId}/team/wenslinks`}
                className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]"
              >
                Kaartjes met QR-code om af te drukken
              </Link>
            )}
          </div>
          <ul className="mt-4 flex flex-col divide-y divide-rule">
            {teachers.map((t) => {
              const token = links.get(t.id);
              return (
                <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5" data-wish-link={t.name}>
                  <span className="w-60 shrink-0 text-sm font-medium">
                    {t.name || "Naamloos"}
                    {t.hasAccount && <span className="ml-1 font-normal text-ink-soft">(heeft een account)</span>}
                  </span>
                  {token ? (
                    <>
                      <input
                        readOnly
                        value={urlOf(token)}
                        onFocus={(e) => e.target.select()}
                        aria-label={`Wenslink van ${t.name}`}
                        className={`${field} min-w-0 flex-1 font-mono text-xs`}
                      />
                      <button
                        type="button"
                        onClick={() => copy(urlOf(token), `De link van ${t.name} is gekopieerd.`)}
                        aria-label={`Kopiëren: de wenslink van ${t.name}`}
                        className="text-sm font-medium underline underline-offset-2"
                      >
                        Kopiëren
                      </button>
                      <button
                        type="button"
                        onClick={() => make(t.id, t.name)}
                        disabled={pending}
                        aria-label={`Vernieuwen: een nieuwe wenslink voor ${t.name}`}
                        className="text-sm font-medium underline underline-offset-2"
                      >
                        Vernieuwen
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(t.id, t.name)}
                        disabled={pending}
                        aria-label={`Intrekken: de wenslink van ${t.name}`}
                        className="text-sm font-medium text-alarm underline underline-offset-2"
                      >
                        Intrekken
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => make(t.id, t.name)}
                      disabled={pending}
                      aria-label={`Maak een wenslink voor ${t.name}`}
                      className="rounded-lg px-3 py-1.5 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-rule)]"
                    >
                      Maak een wenslink
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`mt-3 text-sm ${message.ok ? "text-ink-soft" : "text-alarm"}`}>
          {message.text}
        </p>
      )}
    </section>
  );
}
