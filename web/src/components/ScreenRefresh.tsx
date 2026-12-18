"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Haalt de pagina om de zoveel seconden opnieuw op, zodat een scherm aan de muur bij blijft. */
export function ScreenRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setInterval(() => router.refresh(), seconds * 1000);
    return () => window.clearInterval(timer);
  }, [router, seconds]);
  return null;
}
