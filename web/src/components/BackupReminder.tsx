"use client";

import Link from "next/link";
import { useState } from "react";

/**
 * Voor een beheerder op een server zonder reservekopieën (ROOSTR_BACKUP_REMINDER_DAYS): een herinnering om een
 * back-up te downloaden. Verdwijnt zodra je ze downloadt.
 */
export function BackupReminder({ organizationId, last }: { organizationId: string; last: string }) {
  const [done, setDone] = useState(false);
  if (done) return null;
  return (
    <aside aria-label="Back-up" className="border-b border-rule bg-warn-bg px-6 py-2.5 text-sm" data-backup-reminder>
      <p className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1">
        <span>
          {last} Deze server bewaart zelf geen reservekopieën: download af en toe alles van de school in één bestand.
        </span>
        <a href={`/api/back-up?school=${organizationId}`} download onClick={() => setDone(true)} className="font-medium underline underline-offset-2">
          Back-up downloaden
        </a>
        <Link href={`/scholen/${organizationId}/team#back-up`} className="underline underline-offset-2">
          Meer uitleg
        </Link>
      </p>
    </aside>
  );
}
