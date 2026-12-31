"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { signOutDevice, signOutOtherDevices } from "./actions";

type Device = { id: string; label: string; since: string; current: boolean };

const secondary = "rounded-lg border border-rule px-3 py-1.5 text-sm font-medium hover:bg-mist disabled:opacity-80";

/** Waar je aangemeld bent, met afmelden per toestel of overal anders. */
export function DevicesList({ devices }: { devices: Device[] }) {
  const router = useRouter();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const others = devices.filter((d) => !d.current).length;

  const run = (call: () => Promise<{ ok: true; message?: string } | { ok: false; error: string }>) =>
    start(async () => {
      const res = await call();
      setResult(res.ok ? { ok: true, text: res.message ?? "Gedaan." } : { ok: false, text: res.error });
      router.refresh();
    });

  return (
    <div className="mt-4 flex max-w-prose flex-col gap-4 text-sm">
      <p className="leading-relaxed text-ink-soft">
        Vergat je af te melden op een computer op school, of ben je een telefoon kwijt? Meld dat toestel hier af.
      </p>
      <ul className="flex flex-col divide-y divide-rule rounded-lg border border-rule" data-devices>
        {devices.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3" data-device={d.current ? "dit" : "ander"}>
            <div>
              <p className="font-medium">
                {d.label}
                {d.current && <span className="ml-2 rounded bg-good-bg px-1.5 py-0.5 text-xs font-medium text-good">Dit toestel</span>}
              </p>
              <p className="text-ink-soft">Aangemeld {d.since}</p>
            </div>
            {!d.current && (
              <button type="button" className={secondary} disabled={pending} onClick={() => run(() => signOutDevice(d.id))} aria-label={`Afmelden: ${d.label}, aangemeld ${d.since}`}>
                Afmelden
              </button>
            )}
          </li>
        ))}
      </ul>
      {others > 1 && (
        <button type="button" className={`${secondary} self-start`} disabled={pending} onClick={() => run(() => signOutOtherDevices())}>
          Overal anders afmelden
        </button>
      )}
      {result && (
        <p role={result.ok ? "status" : "alert"} className={result.ok ? "text-good" : "rounded-md bg-alarm-bg px-3 py-2 text-alarm"}>
          {result.text}
        </p>
      )}
    </div>
  );
}
