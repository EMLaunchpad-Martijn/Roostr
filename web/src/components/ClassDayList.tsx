import type { ClassDayItem, ClassDayLesson } from "@/lib/class-day";
import { PictoIcon } from "./Picto";

/** Wat er vandaag anders is aan een les, in woorden voor de leerlingen. */
function lessonLine(l: ClassDayLesson): { text: string; changed: boolean } {
  const where = l.room ? `, ${l.room}` : "";
  switch (l.status) {
    case "vervanger":
      return { text: `Vandaag bij ${l.teacher || "een andere leerkracht"}${where}`, changed: true };
    case "opvang":
      return { text: `Studie${l.teacher ? ` bij ${l.teacher}` : ""}${where}`, changed: true };
    case "vervalt":
      return { text: "Deze les valt vandaag weg", changed: true };
    case "open":
      return { text: `Vandaag een andere leerkracht${where}`, changed: true };
    case "lokaal":
      return { text: `${l.teacher}, vandaag in ${l.room || "een ander lokaal"}`, changed: true };
    case "verschoven":
      return { text: `Vandaag op dit uur, bij ${l.teacher}${where}`, changed: true };
    default:
      return { text: `${l.teacher}${where}`, changed: false };
  }
}

/**
 * De dagplanning van een klas als lijst van boven naar onder. `big` is voor het digibord: groter, met
 * het pictogram als hoofdzaak. Het onderdeel van nu krijgt `data-now` (zie NowMarker).
 */
export function ClassDayList({ items, big = false }: { items: ClassDayItem[]; big?: boolean }) {
  const tile = big ? 5.5 : 3.5;
  return (
    <ol className={`flex flex-col ${big ? "gap-3" : "gap-2"}`} data-class-day>
      {items.map((item) => {
        const small = item.kind === "speeltijd" || item.kind === "middag" || item.kind === "einde" || item.kind === "tussenuur";
        const lines = item.lessons.map(lessonLine);
        const changed = lines.some((l) => l.changed) || item.kind === "activiteit" || item.kind === "examen" || item.kind === "vrij";
        const gone = item.lessons.length > 0 && item.lessons.every((l) => l.status === "vervalt");
        return (
          <li
            key={item.key}
            data-item={item.kind}
            data-start={item.start ?? undefined}
            data-end={item.end ?? undefined}
            data-changed={changed || undefined}
            className={`group relative flex items-center rounded-2xl transition-opacity data-[past]:opacity-80 data-[now]:shadow-[0_0_0_3px_var(--color-ink)] print:break-inside-avoid print:data-[past]:opacity-100 ${
              small ? (big ? "gap-5 px-5 py-2" : "gap-4 px-4 py-1.5") : big ? "gap-6 bg-paper px-5 py-4" : "gap-4 bg-paper px-4 py-3"
            } ${changed ? "shadow-[inset_6px_0_0_var(--color-marker)] data-[now]:shadow-[inset_6px_0_0_var(--color-marker),0_0_0_3px_var(--color-ink)]" : ""}`}
          >
            <span className={`w-[4.5em] shrink-0 tabular-nums ${small ? "text-ink-soft" : "font-semibold"}`}>
              {item.start}
              {!small && item.end && <span className="block text-[0.8em] font-normal text-ink-soft">tot {item.end}</span>}
            </span>
            <PictoIcon picto={item.picto} text={item.text} size={small ? tile * 0.62 : tile} muted={gone} />
            <span className="flex min-w-0 flex-col">
              <span className={`${small ? "" : big ? "text-[1.5em] font-semibold" : "text-lg font-semibold"} ${gone ? "line-through decoration-2" : ""}`}>
                {item.kind === "examen" || item.kind === "activiteit" || item.kind === "vrij" ? item.title : item.lessons.length > 1 ? item.lessons.map((l) => l.subject).join(" of ") : item.title}
              </span>
              {item.lessons.length === 1 && (
                <span className={lines[0].changed ? "font-medium" : "text-ink-soft"} data-status={item.lessons[0].status}>
                  {lines[0].text}
                </span>
              )}
              {item.lessons.length > 1 &&
                item.lessons.map((l, i) => (
                  <span key={l.lessonId} className={lines[i].changed ? "font-medium" : "text-ink-soft"} data-status={l.status}>
                    {l.subject}: {lines[i].text}
                  </span>
                ))}
              {item.detail && item.kind !== "les" && <span className="text-ink-soft">{item.kind === "examen" ? `In ${item.detail}` : item.detail}</span>}
              {item.kind === "activiteit" && <span className="font-medium">Vandaag anders: geen gewone les</span>}
            </span>
            <span className="ml-auto hidden shrink-0 rounded-full bg-ink px-3 py-1 text-sm font-semibold text-paper group-data-[now]:inline print:hidden">Nu</span>
          </li>
        );
      })}
    </ol>
  );
}
