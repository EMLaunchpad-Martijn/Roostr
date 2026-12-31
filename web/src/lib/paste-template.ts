// Een leeg Excel-blad om een lijst in te vullen en daarna te plakken (stages, begeleiding): één blad met
// alleen de kopregel, en een blad "Uitleg" met per kolom wat erin hoort. Geen voorbeeldrij: die zou
// mee geplakt worden.
import { kop } from "./workbook";
import type { SheetSpec } from "./xlsx-write";

export function pasteTemplate(name: string, columns: { name: string; help: string }[]): SheetSpec[] {
  return [
    { name, frozenRows: 1, widths: columns.map((c) => Math.max(14, c.name.length + 4)), rows: [kop(columns.map((c) => c.name))] },
    {
      name: "Uitleg",
      widths: [22, 80],
      rows: [
        kop(["Kolom", "Wat erin hoort"]),
        ...columns.map((c) => [c.name, c.help]),
        [],
        ["Daarna", "Selecteer de rijen met de kopregel erbij, kopieer ze en plak ze in Roostr."],
      ],
    },
  ];
}
