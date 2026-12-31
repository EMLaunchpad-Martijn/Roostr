"use client";

import { downloadBlob, fetchLogo, fileSlug } from "@/lib/export";
import { lessonCountSheet, type LessonCount } from "@/lib/lesson-count";
import { sheetLogo } from "@/lib/workbook";
import { writeWorkbook, xlsxMime } from "@/lib/xlsx-write";

/** Afdrukken en naar Excel voor de pagina Lessen tellen. */
export function LessonCountActions({ count, title, file }: { count: LessonCount; title: string; file: string }) {
  const exportExcel = async () => {
    const logo = await fetchLogo();
    const bytes = writeWorkbook([lessonCountSheet(count, { title, logo: logo && sheetLogo(logo) })]);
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
