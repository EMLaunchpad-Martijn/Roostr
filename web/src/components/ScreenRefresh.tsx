"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { screenHealth } from "@/lib/screen-health";

/**
 * Haalt de pagina om de zoveel seconden opnieuw op, zodat een scherm aan de muur bij blijft.
 * `stamp` verandert bij elke weergave op de server: zo weet het scherm wanneer het voor het
 * laatst echt bijgewerkt werd. Lukt dat een tijd niet (geen internet, de server slaapt of
 * kreeg een nieuwe versie), dan staat er een duidelijke melding en probeert het scherm de
 * pagina helemaal opnieuw te laden.
 */
export function ScreenRefresh({ seconds, stamp }: { seconds: number; stamp: string }) {
  const router = useRouter();
  const seenAt = useRef<number | null>(null);
  const reloadedAt = useRef(0);
  const shown = useRef(stamp);
  // De melding hoort bij één weergave: komt er een nieuwe, dan verdwijnt ze meteen.
  const [stale, setStale] = useState<{ since: string; offline: boolean; stamp: string } | null>(null);

  useEffect(() => {
    seenAt.current = Date.now();
    shown.current = stamp;
  }, [stamp]);

  useEffect(() => {
    // Alleen verversen als Roostr antwoordt: een mislukte verversing zou Next laten terugvallen op
    // een gewone navigatie, en dan toont de browser zijn eigen foutpagina in plaats van het rooster.
    const reachable = async () => {
      if (!navigator.onLine) return false;
      try {
        const response = await fetch("/api/bereikbaar", { cache: "no-store", signal: AbortSignal.timeout(10_000) });
        return response.ok;
      } catch {
        return false;
      }
    };
    const refresh = async () => {
      if (await reachable()) router.refresh();
    };
    const timer = window.setInterval(() => void refresh(), seconds * 1000);
    const check = window.setInterval(() => {
      const now = Date.now();
      const health = screenHealth({ now, seenAt: seenAt.current ?? now, seconds, online: navigator.onLine, reloadedAt: reloadedAt.current });
      setStale(health.stale ? { since: health.since, offline: !navigator.onLine, stamp: shown.current } : null);
      if (health.reload) {
        reloadedAt.current = now;
        void reachable().then((ok) => ok && window.location.reload());
      }
    }, 10_000);
    const onOnline = () => void refresh();
    window.addEventListener("online", onOnline);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(check);
      window.removeEventListener("online", onOnline);
    };
  }, [router, seconds]);

  if (!stale || stale.stamp !== stamp) return null;
  return (
    <p role="status" data-screen-stale className="fixed inset-x-0 bottom-0 z-50 bg-alarm px-[4vw] py-[0.8vw] text-[clamp(1rem,1.3vw,1.8rem)] font-medium text-paper">
      Niet bijgewerkt sinds {stale.since}. {stale.offline ? "Er is geen internetverbinding." : "Roostr is niet bereikbaar."} Wat hier staat, kan
      verouderd zijn.
    </p>
  );
}
