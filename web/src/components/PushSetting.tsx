"use client";

import { useEffect, useState } from "react";

type State = "laden" | "niet" | "geblokkeerd" | "uit" | "aan";

/** De publieke sleutel van de server (base64url) als bytes, zoals pushManager.subscribe ze wil. */
function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const supported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function currentState(): Promise<State> {
  if (!supported()) return "niet";
  if (Notification.permission === "denied") return "geblokkeerd";
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return "uit";
  const res = await fetch(`/api/push?endpoint=${encodeURIComponent(sub.endpoint)}`, { cache: "no-store" });
  const body = (await res.json().catch(() => null)) as { on?: boolean } | null;
  return body?.on ? "aan" : "uit";
}

/**
 * Meldingen als pushbericht op dit toestel (telefoon of computer), ook als Roostr niet open staat.
 * Per toestel: aanzetten op de telefoon zet het niet aan op de laptop.
 */
export function PushSetting({ organizationId }: { organizationId: string }) {
  const [state, setState] = useState<State>("laden");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    let live = true;
    currentState()
      .then((s) => live && setState(s))
      .catch(() => live && setState("uit"));
    return () => {
      live = false;
    };
  }, []);

  const turnOn = async () => {
    setBusy(true);
    setError(null);
    try {
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "geblokkeerd" : "uit");
        return;
      }
      const { publicKey } = (await (await fetch("/api/push", { cache: "no-store" })).json()) as { publicKey: string };
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
      const res = await fetch("/api/push", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!body?.ok) {
        await sub.unsubscribe().catch(() => {});
        setError(body?.error ?? "Aanzetten lukte niet.");
        return;
      }
      setState("aan");
    } catch {
      setError("Aanzetten lukte niet op dit toestel. Probeer het later opnieuw, of in een andere browser.");
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    setBusy(true);
    setError(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
        await sub.unsubscribe();
      }
      setState("uit");
    } catch {
      setError("Uitzetten lukte niet. Probeer het opnieuw.");
    } finally {
      setBusy(false);
    }
  };

  const sendTest = async () => {
    setBusy(true);
    setError(null);
    setSent(false);
    try {
      const res = await fetch("/api/push/test", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ school: organizationId }) });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (body?.ok) setSent(true);
      else setError(body?.error ?? "Het testbericht versturen lukte niet.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-6 rounded-xl bg-paper p-5" aria-labelledby="push-title" data-push={state}>
      <h2 id="push-title" className="font-semibold">
        Op dit toestel
      </h2>
      {state === "laden" && <p className="mt-1 text-sm text-ink-soft">Even kijken…</p>}
      {state === "niet" && (
        <p className="mt-1 text-sm text-ink-soft">
          Deze browser kan geen pushberichten krijgen. Op een iPhone of iPad zet je Roostr eerst op je beginscherm (Deel, Zet op
          beginscherm) en open je het van daar.
        </p>
      )}
      {state === "geblokkeerd" && (
        <p className="mt-1 text-sm text-ink-soft">Je browser blokkeert meldingen van Roostr. Zet ze aan in de instellingen van je browser voor deze site.</p>
      )}
      {(state === "uit" || state === "aan") && (
        <div className="mt-1 flex flex-wrap items-center gap-3 text-sm">
          <p className="text-ink-soft">
            {state === "aan"
              ? "Nieuwe meldingen verschijnen ook als bericht op dit toestel, ook als Roostr niet open staat."
              : "Krijg nieuwe meldingen ook als bericht op dit toestel, ook als Roostr niet open staat."}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={state === "aan" ? turnOff : turnOn}
            className={`rounded-lg px-3 py-1.5 font-medium disabled:opacity-60 ${state === "aan" ? "shadow-[inset_0_0_0_1px_var(--color-ink)]" : "bg-ink text-paper"}`}
          >
            {busy ? "Bezig…" : state === "aan" ? "Uitzetten op dit toestel" : "Aanzetten op dit toestel"}
          </button>
          {state === "aan" && (
            <button type="button" disabled={busy} onClick={sendTest} className="font-medium underline underline-offset-2 disabled:opacity-60">
              Testbericht sturen
            </button>
          )}
        </div>
      )}
      {sent && (
        <p role="status" className="mt-2 text-sm text-ink-soft">
          Verstuurd. Zie je binnen een minuut geen bericht, kijk dan of meldingen van je browser aan staan.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 rounded-md bg-alarm-bg px-3 py-2 text-sm text-alarm">
          {error}
        </p>
      )}
    </section>
  );
}
