"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Na het wisselen van pagina binnen Roostr (zonder de pagina helemaal te herladen) raakt de focus vaak kwijt:
 * de knop of link waarop iemand drukte, bestaat niet meer. Dan zet dit onderdeel de focus bovenaan de pagina,
 * zodat de volgende Tab bij "Naar de inhoud" begint, zoals bij een gewone nieuwe pagina.
 */
export function RouteFocus() {
  const pathname = usePathname();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const active = document.activeElement;
    if (!active || active === document.body || !active.isConnected) document.querySelector<HTMLElement>("[data-route-focus]")?.focus({ preventScroll: true });
  }, [pathname]);
  return null;
}

/** Het punt bovenaan de pagina waar RouteFocus de focus zet. */
export function RouteFocusTarget() {
  return <span tabIndex={-1} className="sr-only" data-route-focus />;
}
