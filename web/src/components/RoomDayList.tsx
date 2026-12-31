import { occupied, type RoomDayItem } from "@/lib/room-day";
import { PictoIcon } from "./Picto";

/** Wie er in het lokaal is en wat er vandaag anders is, in één regel. */
export function roomLine(item: RoomDayItem): { text: string; changed: boolean } {
  const who = [item.classes, item.teacher].filter(Boolean).join(" bij ");
  if (item.kind === "reservatie") return { text: `Gereserveerd door ${item.teacher}`, changed: true };
  if (item.kind === "examen") return { text: item.teacher ? `${item.classes}, toezicht ${item.teacher}` : item.classes, changed: true };
  if (item.kind !== "les") return { text: "", changed: false };
  switch (item.status) {
    case "vervanger":
      return { text: `${item.classes} bij ${item.teacher || "een vervanger"} (vervanging)`, changed: true };
    case "opvang":
      return { text: `${item.classes}: studie${item.teacher ? ` bij ${item.teacher}` : ""}`, changed: true };
    case "vervalt":
      return { text: `${item.classes}: les valt weg, lokaal vrij`, changed: true };
    case "open":
      return { text: `${item.classes}, vandaag een andere leerkracht`, changed: true };
    default:
      return { text: who, changed: false };
  }
}

/**
 * Het deurbordje als lijst van boven naar onder, voor een scherm of tablet aan de deur van een lokaal.
 * Het onderdeel van nu krijgt `data-now` (zie NowMarker).
 */
export function RoomDayList({ items }: { items: RoomDayItem[] }) {
  return (
    <ol className="flex flex-col gap-3" data-room-day>
      {items.map((item) => {
        const pause = item.kind === "speeltijd" || item.kind === "middag";
        const free = item.kind === "vrij";
        const line = roomLine(item);
        const gone = item.kind === "les" && item.status === "vervalt";
        return (
          <li
            key={item.key}
            data-item={item.kind}
            data-start={item.start ?? undefined}
            data-end={item.end ?? undefined}
            data-changed={line.changed || undefined}
            data-busy={occupied(item) || undefined}
            className={`group relative flex items-center rounded-2xl transition-opacity data-[past]:opacity-80 data-[now]:shadow-[0_0_0_3px_var(--color-ink)] print:break-inside-avoid ${
              pause ? "gap-5 px-5 py-1.5 text-ink-soft" : free ? "gap-6 border-2 border-dashed border-rule px-5 py-3" : "gap-6 bg-paper px-5 py-4"
            } ${line.changed ? "shadow-[inset_6px_0_0_var(--color-marker)] data-[now]:shadow-[inset_6px_0_0_var(--color-marker),0_0_0_3px_var(--color-ink)]" : ""}`}
          >
            <span className={`w-[4.5em] shrink-0 tabular-nums ${pause || free ? "" : "font-semibold"}`}>
              {item.start}
              {!pause && item.end && <span className="block text-[0.8em] font-normal text-ink-soft">tot {item.end}</span>}
            </span>
            {!pause && !free && <PictoIcon picto={item.picto} text={item.text} size={4.5} muted={gone} />}
            <span className="flex min-w-0 flex-col">
              <span className={`${pause ? "" : free ? "text-[1.3em] text-good" : "text-[1.5em] font-semibold"} ${gone ? "line-through decoration-2" : ""}`}>
                {free ? `Vrij${item.first !== item.last ? ` (${item.periods})` : ""}` : item.title}
              </span>
              {line.text && (
                <span className={line.changed ? "font-medium" : "text-ink-soft"} data-status={item.kind === "les" ? item.status : undefined}>
                  {line.text}
                </span>
              )}
            </span>
            <span className="ml-auto hidden shrink-0 rounded-full bg-ink px-3 py-1 text-sm font-semibold text-paper group-data-[now]:inline print:hidden">Nu</span>
          </li>
        );
      })}
    </ol>
  );
}
