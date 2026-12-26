"use client";

import Link from "next/link";
import { useState } from "react";
import { availabilityOf, cycleAvailability, sameSlot } from "@/lib/school-edit";
import { sameAvailability, summarizeAvailability } from "@/lib/wishes";
import type { Slot, Teacher, TimeGrid, Wish } from "@/lib/types";
import { SlotGrid, SlotLegend } from "./SlotGrid";
import { Modal } from "./Modal";

type Availability = { unavailable: Slot[]; wishes: Wish[] };

/** Wat een leerkracht het laatst doorgaf, en wat ermee gebeurd is. */
export type MyWishRequest = Availability & {
  status: "nieuw" | "overgenomen" | "geweigerd";
  createdAt: string;
  note: string;
};

/** Doorgegeven wensen die nog op de roostermaker wachten. */
export type OpenWishRequest = Availability & {
  id: string;
  teacherId: string;
  note: string;
  createdAt: string;
  sentBy: string | null;
  /** Zonder account doorgegeven terwijl deze leerkracht een wenslink heeft. */
  viaLink?: boolean;
};

const day = (iso: string) => new Date(iso).toLocaleDateString("nl-BE", { day: "numeric", month: "long" });


function stateIn(grid: TimeGrid, value: Availability) {
  const asTeacher = { ...value } as Teacher;
  return (slot: Slot) => (grid.closed.some((s) => sameSlot(s, slot)) ? ("gesloten" as const) : availabilityOf(asTeacher, slot));
}

const statusText: Record<MyWishRequest["status"], string> = {
  nieuw: "De roostermaker heeft ze nog niet bekeken.",
  overgenomen: "De roostermaker heeft ze overgenomen.",
  geweigerd: "De roostermaker heeft ze niet overgenomen. Spreek hem of haar aan als je wil weten waarom.",
};

type MyProps = {
  grid: TimeGrid;
  teacher: Teacher;
  request: MyWishRequest | null;
  // Wat de leerkracht leest over de periode om wensen door te geven, en of het nu niet kan.
  period: string | null;
  closed: boolean;
  busy: boolean;
  error: string | null;
  onSubmit: (value: Availability & { note: string }) => void;
  onClose: () => void;
};

/** Een leerkracht duidt zelf aan wanneer hij of zij niet kan of liever geen les heeft. */
export function MyWishesDialog(props: MyProps) {
  return (
    <Modal labelledBy="mijn-wensen-title" onClose={props.onClose} className="overflow-y-auto">
      <div className="flex w-full max-w-lg flex-col gap-4 rounded-xl bg-paper p-6 text-ink">
        <h3 id="mijn-wensen-title" className="text-xl font-semibold">
          Mijn wensen doorgeven
        </h3>
        <WishesForm {...props} />
      </div>
    </Modal>
  );
}

/**
 * Het raster en de uitleg om wensen door te geven, in het venster voor wie een account heeft of op de pagina van
 * een wenslink (dan zonder Sluiten).
 */
export function WishesForm({ grid, teacher, request, period, closed, busy, error, onSubmit, onClose }: Omit<MyProps, "onClose"> & { onClose?: () => void }) {
  // Verder werken op wat nog wacht; anders vertrekken van wat nu in het rooster geldt.
  const start: Availability = request?.status === "nieuw" ? request : teacher;
  const [value, setValue] = useState<Availability>({ unavailable: start.unavailable, wishes: start.wishes });
  const [note, setNote] = useState(request?.status === "nieuw" ? request.note : "");
  const unchanged = sameAvailability(value, teacher) && !(request?.status === "nieuw");

  return (
    <>
      {closed ? (
        <p className="text-sm leading-relaxed text-ink-soft">Hieronder zie je wat nu voor jou in de gegevens staat.</p>
      ) : (
        <p className="text-sm leading-relaxed text-ink-soft">
          Klik op een lesuur om te wisselen tussen vrij, niet beschikbaar en liever niet, of op een dag of lesuurnummer
          voor de hele rij. De roostermaker bekijkt wat
          je doorgeeft en beslist of het in het rooster komt.
        </p>
      )}
      {period && (
        <p className={`rounded-lg px-4 py-2.5 text-sm ${closed ? "bg-mist" : "bg-marker/40"}`} data-wish-period={closed ? "dicht" : "open"}>
          {period}
        </p>
      )}
      {request && (
        <p className="rounded-lg bg-mist px-4 py-2.5 text-sm" data-wish-status={request.status}>
          Je gaf op {day(request.createdAt)} wensen door. {statusText[request.status]}
        </p>
      )}
      <SlotGrid
        days={grid.days}
        periods={grid.periods}
        stateOf={stateIn(grid, value)}
        locked={(slot) => closed || grid.closed.some((s) => sameSlot(s, slot))}
        onToggle={(slot) => {
          const next = cycleAvailability(value as Teacher, slot);
          setValue({ unavailable: next.unavailable, wishes: next.wishes });
        }}
        cycle={["vrij", "niet", "liever_niet"]}
        onToggleMany={(presses) => {
          const next = presses.reduce(cycleAvailability, value as Teacher);
          setValue({ unavailable: next.unavailable, wishes: next.wishes });
        }}
      />
      <SlotLegend states={["vrij", "niet", "liever_niet", "gesloten"]} />
      {!closed && (
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Uitleg voor de roostermaker (mag leeg blijven)
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            rows={2}
            placeholder="Bijvoorbeeld: op vrijdag geef ik les in een andere school."
            className="rounded-lg border border-rule px-3 py-2 font-normal outline-none focus:border-ink"
          />
        </label>
      )}
      {error && (
        <p role="alert" className="rounded-md bg-alarm-bg px-4 py-2 text-sm text-alarm">
          {error}
        </p>
      )}
      <div className="flex items-center justify-end gap-3">
        {onClose && (
          <button type="button" onClick={onClose} className="px-3 py-2 text-sm font-medium underline underline-offset-2">
            Sluiten
          </button>
        )}
        {!closed && (
          <button
            type="button"
            disabled={busy || unchanged}
            title={unchanged ? "Je hebt nog niets veranderd." : undefined}
            onClick={() => onSubmit({ ...value, note })}
            className="rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper disabled:opacity-60"
          >
            {busy ? "Bezig…" : "Doorgeven aan de roostermaker"}
          </button>
        )}
      </div>
    </>
  );
}

type RequestsProps = {
  grid: TimeGrid;
  teachers: Teacher[];
  requests: OpenWishRequest[];
  // De stand van de periode om wensen door te geven, en waar de roostermaker ze instelt.
  period: string;
  settingsHref: string;
  busy: boolean;
  error: string | null;
  // Staan er wijzigingen open die nog niet bewaard zijn? Dan eerst bewaren.
  dirty: boolean;
  onHandle: (request: OpenWishRequest, accept: boolean) => void;
  onClose: () => void;
};

/** De roostermaker bekijkt wat leerkrachten doorgaven en neemt het over of niet. */
export function WishRequestsDialog({ grid, teachers, requests, period, settingsHref, busy, error, dirty, onHandle, onClose }: RequestsProps) {
  return (
    <Modal labelledBy="wensen-title" onClose={onClose} className="overflow-y-auto">
      <div className="my-auto flex w-full max-w-2xl flex-col gap-5 rounded-xl bg-paper p-6 text-ink">
        <div>
          <h3 id="wensen-title" className="text-xl font-semibold">
            Wensen van leerkrachten
          </h3>
          <p className="mt-1 text-sm leading-relaxed text-ink-soft">
            Neem je wensen over, dan vervangen ze de beschikbaarheid van die leerkracht in de gegevens. Bereken daarna het
            rooster opnieuw.
          </p>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft" data-wish-period-planner>
            {period}{" "}
            <Link href={settingsHref} className="font-medium text-ink underline underline-offset-2">
              Periode instellen
            </Link>
          </p>
        </div>
        {dirty && (
          <p className="rounded-lg bg-mist px-4 py-2.5 text-sm">Bewaar eerst je eigen wijzigingen aan de gegevens. Daarna kan je wensen overnemen.</p>
        )}
        {error && (
          <p role="alert" className="rounded-md bg-alarm-bg px-4 py-2 text-sm text-alarm">
            {error}
          </p>
        )}
        {requests.length === 0 && <p className="text-sm">Alle wensen zijn behandeld.</p>}
        <ul className="flex flex-col gap-4">
          {requests.map((r) => {
            const teacher = teachers.find((t) => t.id === r.teacherId);
            return (
              <li key={r.id} className="rounded-lg p-4 shadow-[inset_0_0_0_1px_var(--color-rule)]" data-wish-request={teacher?.name ?? ""}>
                <p className="font-semibold">{teacher?.name ?? "Een leerkracht die niet meer in de gegevens staat"}</p>
                <p className="text-sm text-ink-soft">
                  Doorgegeven op {day(r.createdAt)}
                  {r.sentBy ? ` door ${r.sentBy}` : r.viaLink ? ", zonder account (via een wenslink)" : ""}
                </p>
                {r.note && <p className="mt-2 text-sm leading-relaxed">“{r.note}”</p>}
                {teacher && (
                  <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <figure>
                      <figcaption className="mb-1.5 min-h-8 text-xs text-ink-soft">Nu: {summarizeAvailability(teacher)}</figcaption>
                      <SlotGrid compact days={grid.days} periods={grid.periods} stateOf={stateIn(grid, teacher)} />
                    </figure>
                    <figure>
                      <figcaption className="mb-1.5 min-h-8 text-xs font-medium">Gevraagd: {summarizeAvailability(r)}</figcaption>
                      <SlotGrid compact days={grid.days} periods={grid.periods} stateOf={stateIn(grid, r)} />
                    </figure>
                  </div>
                )}
                <div className="mt-4 flex justify-end gap-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onHandle(r, false)}
                    className="px-3 py-2 text-sm font-medium underline underline-offset-2 disabled:opacity-60"
                  >
                    Niet overnemen
                  </button>
                  <button
                    type="button"
                    disabled={busy || dirty || !teacher}
                    onClick={() => onHandle(r, true)}
                    className="rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper disabled:opacity-60"
                  >
                    Overnemen
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        <SlotLegend states={["vrij", "niet", "liever_niet", "gesloten"]} />
        <button type="button" onClick={onClose} className="self-end rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper">
          Sluiten
        </button>
      </div>
    </Modal>
  );
}
