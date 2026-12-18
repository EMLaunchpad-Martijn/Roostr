"use client";

import { useEffect } from "react";
import { markNotificationsRead } from "@/app/scholen/notification-actions";

/** Wie de meldingen opent, heeft ze gezien: het aantal in de bovenbalk gaat terug naar nul. */
export function MarkNotificationsRead({ organizationId }: { organizationId: string }) {
  useEffect(() => {
    // Daarna toont het belletje in de bovenbalk meteen nul.
    void markNotificationsRead(organizationId).then((r) => r.ok && window.dispatchEvent(new Event("roostr:meldingen-gelezen")));
  }, [organizationId]);
  return null;
}
