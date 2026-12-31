"use client";

import { useState } from "react";
import { setNotificationPreference } from "@/app/scholen/notification-actions";
import {
  notificationHints,
  notificationKinds,
  notificationLabels,
  QUIET_FROM,
  QUIET_UNTIL,
  type NotificationKind,
  type NotificationPreference,
} from "@/lib/notifications";

/**
 * Welke meldingen als pushbericht komen, voor alle toestellen van deze collega in deze school.
 * De meldingen zelf blijven altijd in Roostr staan. Elke wijziging wordt meteen bewaard.
 */
export function PushPreferences({ organizationId, initial }: { organizationId: string; initial: NotificationPreference }) {
  const [pref, setPref] = useState(initial);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async (next: NotificationPreference) => {
    const before = pref;
    setPref(next);
    setStatus(null);
    const res = await setNotificationPreference(organizationId, next);
    if (res.ok) setStatus({ ok: true, text: "Bewaard." });
    else {
      setPref(before);
      setStatus({ ok: false, text: res.error });
    }
  };

  const toggleKind = (kind: NotificationKind, on: boolean) =>
    save({ ...pref, pushOff: on ? pref.pushOff.filter((k) => k !== kind) : [...pref.pushOff, kind] });

  return (
    <section className="mt-4 rounded-xl bg-paper p-5" aria-labelledby="push-kinds-title" data-push-kinds>
      <h2 id="push-kinds-title" className="font-semibold">
        Welke pushberichten?
      </h2>
      <p className="mt-1 text-sm text-ink-soft">Geldt voor al je toestellen in deze school. Wat je uitzet, blijft gewoon hieronder bij je meldingen staan.</p>
      <fieldset className="mt-3">
        <legend className="sr-only">Pushberichten voor</legend>
        <ul className="flex flex-col gap-2">
          {notificationKinds.map((kind) => (
            <li key={kind}>
              <label className="flex items-start gap-3">
                <input
                  type="checkbox"
                  className="mt-1 size-4 accent-ink"
                  checked={!pref.pushOff.includes(kind)}
                  onChange={(e) => toggleKind(kind, e.target.checked)}
                  data-push-kind={kind}
                />
                <span>
                  <span className="font-medium">{notificationLabels[kind]}</span>
                  <span className="block text-sm text-ink-soft">{notificationHints[kind]}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <label className="mt-4 flex items-start gap-3 border-t border-rule pt-4">
        <input type="checkbox" className="mt-1 size-4 accent-ink" checked={pref.quiet} onChange={(e) => save({ ...pref, quiet: e.target.checked })} data-push-quiet />
        <span>
          <span className="font-medium">
            Geen pushberichten tussen {QUIET_FROM} en {QUIET_UNTIL} uur
          </span>
          <span className="block text-sm text-ink-soft">Wat &apos;s avonds of &apos;s nachts binnenkomt, zie je &apos;s morgens hier bij je meldingen.</span>
        </span>
      </label>
      <p role="status" className={`mt-3 text-sm ${status && !status.ok ? "text-alarm" : "text-ink-soft"}`}>
        {status?.text}
      </p>
    </section>
  );
}
