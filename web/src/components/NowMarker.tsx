"use client";

import { useEffect } from "react";

const minutes = (value: string | undefined) => {
  const m = value ? /^(\d{1,2})\.(\d{2})$/.exec(value) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** Het uur in België, in minuten sinds middernacht. */
function brusselsNow(): number {
  const parts = new Intl.DateTimeFormat("nl-BE", { timeZone: "Europe/Brussels", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return get("hour") * 60 + get("minute");
}

/**
 * Markeert in de dagplanning wat nu bezig is (`data-now`) en wat voorbij is (`data-past`), elke halve
 * minuut opnieuw. Alleen voor vandaag. `?uur=10.30` in de adresbalk doet alsof het dat uur is (om te testen).
 */
export function NowMarker({ today }: { today: boolean }) {
  useEffect(() => {
    if (!today) return;
    const forced = minutes(new URLSearchParams(window.location.search).get("uur") ?? undefined);
    const mark = () => {
      const now = forced ?? brusselsNow();
      for (const el of document.querySelectorAll<HTMLElement>("[data-class-day] > li, [data-room-day] > li")) {
        const start = minutes(el.dataset.start);
        const end = minutes(el.dataset.end);
        const isNow = start !== null && start <= now && (end === null || now < end);
        const past = end !== null && end <= now;
        el.toggleAttribute("data-now", isNow);
        el.toggleAttribute("data-past", past);
      }
    };
    mark();
    const timer = window.setInterval(mark, 30_000);
    return () => window.clearInterval(timer);
  }, [today]);
  return null;
}
