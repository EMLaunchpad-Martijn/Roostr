"use client";

import { useEffect, useState } from "react";
import { saveForOffline } from "@/lib/offline";

/**
 * Op Mijn dag en Mijn week: zet de service worker klaar die de pagina op dit toestel bewaart, en zegt het
 * duidelijk als er geen verbinding is en je dus een bewaarde versie ziet.
 */
export function OfflineReady({ renderedAt, what }: { renderedAt: string; what: string }) {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    // Een gewone paginalading met een actieve service worker heeft die zelf al bewaard. Bij de allereerste
    // keer (nog geen service worker) en na een klik binnen Roostr (geen paginalading) bewaart de pagina zichzelf.
    const loaded = performance.getEntriesByType("navigation")[0]?.name;
    const savedByWorker = Boolean(navigator.serviceWorker.controller) && loaded === location.href;
    const href = location.href;
    void navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then(() => (!savedByWorker && navigator.onLine ? saveForOffline() : undefined))
      // Voor de browsertests: deze pagina staat nu op het toestel.
      .then(() => document.documentElement.setAttribute("data-offline-saved", href))
      .catch(() => undefined);
  }, [renderedAt]);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  if (!offline) return null;
  const when = new Intl.DateTimeFormat("nl-BE", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Brussels" }).format(new Date(renderedAt));
  return (
    <p role="status" className="mb-4 rounded-lg bg-alarm-bg px-4 py-3 text-sm leading-relaxed text-alarm" data-offline>
      Geen verbinding. Je ziet {what} zoals het er stond op {when}. Wat intussen veranderde, zie je zodra je weer online bent.
    </p>
  );
}
