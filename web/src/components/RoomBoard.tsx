"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { bookRoom, cancelBooking } from "@/app/scholen/booking-actions";
import { freeCounts, MAX_BOOKING_NOTE, roomUse, type Booking } from "@/lib/bookings";
import type { CareRoomSlot } from "@/lib/care";
import { longDate, shortDate } from "@/lib/holidays";
import { ordinal } from "@/lib/lesson-table";
import type { SchoolData } from "@/lib/school-schema";
import type { Placement } from "@/lib/types";

type Props = {
  organizationId: string;
  school: SchoolData & { name: string };
  placements: Placement[];
  published: boolean;
  date: string;
  today: string;
  isSchoolDay: boolean;
  prev: string;
  next: string;
  bookings: Booking[];
  // Lokalen die elke week bezet zijn door begeleiding (zonder leerling).
  care: CareRoomSlot[];
  mine: Booking[];
  userId: string;
  // Beheerder, roostermaker en directie kunnen elke reservatie weghalen.
  canManage: boolean;
};

const field = "rounded-md border border-rule bg-paper px-2.5 py-1.5 text-sm";
const navLink = "rounded-lg px-3 py-1.5 font-medium shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-mist";

export function RoomBoard(props: Props) {
  const { organizationId, school, placements, date, today } = props;
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [picking, setPicking] = useState<{ roomId: string; period: number } | null>(null);
  const [note, setNote] = useState("");
  const [type, setType] = useState("");

  const use = useMemo(() => roomUse(school, placements, date, props.bookings, props.care), [school, placements, date, props.bookings, props.care]);
  const types = [...new Set(school.rooms.map((r) => r.type))].sort((a, b) => a.localeCompare(b, "nl"));
  const rooms = school.rooms.filter((r) => !type || r.type === type).sort((a, b) => a.name.localeCompare(b.name, "nl", { numeric: true }));
  const free = freeCounts(use, { rooms, grid: school.grid });
  const roomName = (id: string) => school.rooms.find((r) => r.id === id)?.name ?? "?";
  const periodName = (p: number) => `${ordinal(String(p + 1))} lesuur (${school.grid.periods[p] ?? ""})`;
  const past = date < today;

  const book = () =>
    startTransition(async () => {
      if (!picking) return;
      const result = await bookRoom(organizationId, date, picking.roomId, picking.period, note);
      if (!result.ok) {
        setMessage({ ok: false, text: result.error });
        return;
      }
      setMessage({ ok: true, text: `${roomName(picking.roomId)} is gereserveerd voor het ${periodName(picking.period)}.` });
      setPicking(null);
      setNote("");
      router.refresh();
    });
  const cancel = (b: Booking) =>
    startTransition(async () => {
      const result = await cancelBooking(organizationId, b.id);
      setMessage(result.ok ? { ok: true, text: `De reservatie van ${roomName(b.roomId)} is weggehaald.` } : { ok: false, text: result.error });
      router.refresh();
    });

  return (
    <div data-rooms data-date={date}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Lokalen</h1>
          <p className="mt-1 text-lg first-letter:uppercase">
            {longDate(date)}
            {date === today && <span className="ml-2 text-base text-ink-soft">(vandaag)</span>}
          </p>
        </div>
        <nav className="flex flex-wrap items-center gap-2 text-sm" aria-label="Dag kiezen">
          <Link href={`?datum=${props.prev}`} className={navLink}>
            Vorige lesdag
          </Link>
          {date !== today && (
            <Link href={`?datum=${today}`} className={navLink}>
              Vandaag
            </Link>
          )}
          <Link href={`?datum=${props.next}`} className={navLink}>
            Volgende lesdag
          </Link>
          <input type="date" value={date} onChange={(e) => e.target.value && router.push(`?datum=${e.target.value}`)} className={field} aria-label="Datum" />
        </nav>
      </div>
      <p className="mt-3 max-w-prose text-ink-soft">
        Welk lokaal is vrij? Volgens het gepubliceerde rooster, met de vrije dagen erbij: een klas op uitstap maakt haar lokaal vrij. Klik op
        een vrij lesuur om het lokaal te reserveren.
      </p>

      {props.mine.length > 0 && (
        <section className="mt-6 rounded-xl bg-paper p-6" aria-labelledby="my-bookings" data-my-bookings={props.mine.length}>
          <h2 id="my-bookings" className="text-lg font-semibold">
            Jouw reservaties
          </h2>
          <ul className="mt-2 flex flex-col gap-1 text-sm">
            {props.mine.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-2">
                <Link href={`?datum=${b.date}`} className="font-medium underline underline-offset-2">
                  {shortDate(b.date)}
                </Link>
                <span>
                  , {periodName(b.period)}: {roomName(b.roomId)}
                  {b.note && <span className="text-ink-soft"> ({b.note})</span>}
                </span>
                <button type="button" onClick={() => cancel(b)} disabled={pending} className="underline underline-offset-2">
                  Weghalen
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!props.published ? (
        <p className="mt-6 max-w-prose rounded-xl bg-paper p-6" data-no-published>
          Er is nog geen gepubliceerd rooster. Zodra het rooster gepubliceerd is, zie je hier welke lokalen vrij zijn.
        </p>
      ) : !props.isSchoolDay ? (
        <p className="mt-6 rounded-xl bg-paper p-6">Op deze dag is er geen les.</p>
      ) : (
        <section className="mt-6 rounded-xl bg-paper p-6" aria-labelledby="rooms-title">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="rooms-title" className="text-lg font-semibold">
              Bezetting
            </h2>
            {types.length > 1 && (
              <label className="flex items-center gap-2 text-sm">
                Soort lokaal
                <select value={type} onChange={(e) => setType(e.target.value)} className={field} aria-label="Soort lokaal">
                  <option value="">Alle</option>
                  {types.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          {picking && (
            <form
              className="mt-4 flex flex-wrap items-end gap-3 rounded-lg bg-mist p-4"
              onSubmit={(e) => {
                e.preventDefault();
                book();
              }}
              data-booking-form
            >
              <p className="w-full font-medium">
                {roomName(picking.roomId)} reserveren, {periodName(picking.period)}
              </p>
              <label className="flex flex-1 flex-col gap-1 text-sm">
                Waarvoor (niet verplicht)
                <input value={note} maxLength={MAX_BOOKING_NOTE} onChange={(e) => setNote(e.target.value)} placeholder="bv. toets 2A" className={field} aria-label="Waarvoor" />
              </label>
              <button type="submit" disabled={pending} className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-paper disabled:opacity-60">
                Reserveren
              </button>
              <button type="button" onClick={() => setPicking(null)} className="px-1 text-sm font-medium underline underline-offset-2">
                Annuleren
              </button>
            </form>
          )}

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[48rem] table-fixed border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-rule text-ink-soft">
                  <th className="w-32 py-2 pr-3 font-medium">Lokaal</th>
                  {school.grid.periods.map((time, p) => (
                    <th key={p} className="px-1 py-2 font-medium">
                      {p + 1} <span className="font-normal">({time})</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rooms.map((room) => (
                  <tr key={room.id} className="border-b border-rule align-top" data-room={room.name}>
                    <th scope="row" className="py-1.5 pr-3 font-medium">
                      {room.name}
                      <span className="block text-xs font-normal text-ink-soft">{room.type}</span>
                    </th>
                    {school.grid.periods.map((_, p) => {
                      const u = use.get(`${room.id}@${p}`) ?? { kind: "dicht" as const };
                      const label = `${room.name}, ${ordinal(String(p + 1))} lesuur`;
                      return (
                        <td key={p} className="px-1 py-1.5" data-use={u.kind} data-cell={`${room.name}@${p}`}>
                          {u.kind === "les" ? (
                            <span className="block truncate text-xs text-ink-soft" title={u.text}>
                              {u.text}
                            </span>
                          ) : u.kind === "dicht" ? (
                            <span className="block text-center text-ink-soft">-</span>
                          ) : u.kind === "niet_beschikbaar" ? (
                            <span className="block text-center text-xs text-ink-soft">niet beschikbaar</span>
                          ) : u.kind === "vrij" ? (
                            past ? (
                              <span className="block text-center text-xs text-good">vrij</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setPicking({ roomId: room.id, period: p });
                                  setMessage(null);
                                }}
                                aria-label={`vrij, reserveer ${label}`}
                                aria-pressed={picking?.roomId === room.id && picking.period === p}
                                className="w-full rounded-md bg-good/10 px-1 py-1 text-xs font-medium text-good hover:bg-good/20 aria-pressed:bg-good aria-pressed:text-paper"
                              >
                                vrij
                              </button>
                            )
                          ) : (
                            <span className="flex flex-col rounded-md bg-marker/40 px-1.5 py-1 text-xs" data-booked={u.booking.userName}>
                              <span className="truncate font-medium" title={u.booking.userName}>
                                {u.booking.userName}
                              </span>
                              {u.booking.note && (
                                <span className="truncate" title={u.booking.note}>
                                  {u.booking.note}
                                </span>
                              )}
                              {(u.booking.userId === props.userId || props.canManage) && !past && (
                                <button
                                  type="button"
                                  onClick={() => cancel(u.booking)}
                                  disabled={pending}
                                  aria-label={`Reservatie weghalen: ${label}`}
                                  className="self-start underline underline-offset-2"
                                >
                                  weghalen
                                </button>
                              )}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="text-ink-soft">
                  <th scope="row" className="py-2 pr-3 font-medium">
                    Vrij
                  </th>
                  {free.map((n, p) => (
                    <td key={p} className="px-1 py-2 text-center" data-free={p}>
                      {n}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      {message && (
        <p role={message.ok ? "status" : "alert"} className={`mt-3 rounded-md px-3 py-2 text-sm ${message.ok ? "bg-mist" : "bg-alarm-bg text-alarm"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}
