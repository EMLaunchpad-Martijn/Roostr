"use client";

import { downloadBlob, fetchLogo, fileSlug } from "@/lib/export";
import { lessonLossSheets, type LessonLoss } from "@/lib/lesson-loss";
import { sheetLogo } from "@/lib/workbook";
import { writeWorkbook, xlsxMime } from "@/lib/xlsx-write";

/** Afdrukken en naar Excel voor het overzicht van de lesuitval. */
export function LessonLossActions({ loss, title, file }: { loss: LessonLoss; title: string; file: string }) {
  const exportExcel = async () => {
    const logo = await fetchLogo();
    const bytes = writeWorkbook(lessonLossSheets(loss, { title, logo: logo && sheetLogo(logo) }));
    downloadBlob(`${fileSlug(file)}.xlsx`, new Blob([bytes], { type: xlsxMime }));
  };
  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      <button type="button" onClick={() => window.print()} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]">
        Afdrukken
      </button>
      <button type="button" onClick={() => void exportExcel()} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]">
        Naar Excel
      </button>
    </div>
  );
}
