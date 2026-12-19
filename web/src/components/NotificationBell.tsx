"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

/** De link naar de meldingen met het aantal ongelezen. Kijkt bij elke pagina en elke twee minuten opnieuw. */
export function NotificationBell({ schoolId, current }: { schoolId: string; current: boolean }) {
  const [unread, setUnread] = useState(0);
  const pathname = usePathname();
  useEffect(() => {
    let stop = false;
    // Een antwoord dat vertrok voor alles op gelezen ging, telt niet meer (anders komt het oude getal terug).
    let generation = 0;
    const load = () => {
      const asked = generation;
      fetch(`/api/meldingen?school=${encodeURIComponent(schoolId)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { unread: 0 }))
        .then((d: { unread?: number }) => !stop && asked === generation && setUnread(typeof d.unread === "number" ? d.unread : 0))
        .catch(() => {});
    };
    load();
    const timer = window.setInterval(load, 120_000);
    const read = () => {
      generation++;
      setUnread(0);
    };
    window.addEventListener("roostr:meldingen-gelezen", read);
    return () => {
      stop = true;
      window.clearInterval(timer);
      window.removeEventListener("roostr:meldingen-gelezen", read);
    };
  }, [schoolId, pathname]);
  return (
    <Link
      href={`/scholen/${schoolId}/meldingen`}
      aria-current={current ? "page" : undefined}
      className={`flex items-center gap-1.5 rounded-md px-1 py-1.5 text-sm font-medium whitespace-nowrap 2xl:px-3 ${current ? "bg-mist" : "text-ink-soft hover:text-ink"}`}
      data-notifications={unread}
    >
      Meldingen
      {unread > 0 && (
        <span className="min-w-5 rounded-full bg-marker px-1.5 text-center text-xs font-semibold text-ink tabular-nums" aria-label={`${unread} ongelezen`}>
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}
