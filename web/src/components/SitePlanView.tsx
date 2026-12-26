"use client";

// Het tabblad Plattegrond: de school in 3D, zoeken naar een lokaal, zien wie waar zit op een
// lesuur, en (voor wie de gegevens bewerkt) de plattegrond tekenen.
import { useMemo, useState } from "react";
import { periodTimes } from "@/lib/ical";
import { todayIndex } from "@/lib/day-view";
import {
  autoPlan,
  campusesOfPlan,
  levelsOf,
  floorName,
  placeKindColors,
  placeKindLabels,
  roomSpots,
  roomsNotOnPlan,
  roomUse,
  spotText,
  type PlaceKind,
  type SitePlan,
} from "@/lib/site-plan";
import { templateFor } from "@/lib/site-templates";
import type { Placement, School } from "@/lib/types";
import type { Update } from "./DataEditor";
import { SiteMap3D, type MapPick } from "./SiteMap3D";
import { SitePlanEditor } from "./SitePlanEditor";

type Props = {
  school: School;
  placements: Placement[] | null;
  canEdit: boolean;
  update: Update;
  onOpenRoom: (roomId: string) => void;
};

const legendKinds: PlaceKind[] = ["klas", "vaklokaal", "atelier", "keuken", "sport", "refter", "kantoor"];

/** Welke dag en welk lesuur is het nu op school (Brussel)? */
function slotNow(school: School): { day: number; period: number } | null {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Brussels", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  const local = new Date(2026, 0, 4 + weekday); // 4 januari 2026 is een zondag
  const day = todayIndex(school.grid.days, local);
  if (day === null) return null;
  const minutes = Number(get("hour")) * 60 + Number(get("minute"));
  const period = periodTimes(school.grid.periods).findIndex((t) => t && minutes >= t.start && minutes < t.end);
  return period >= 0 ? { day, period } : null;
}

export function SitePlanView({ school, placements, canEdit, update, onOpenRoom }: Props) {
  const fallback = useMemo(() => autoPlan(school.rooms), [school.rooms]);
  const plan: SitePlan = school.site ?? fallback;
  const template = templateFor(school.name);
  const [editing, setEditing] = useState(false);

  const campuses = campusesOfPlan(plan);
  const [campusChoice, setCampus] = useState<string | null>(null);
  const campus = campuses.length > 1 ? (campusChoice && campuses.includes(campusChoice) ? campusChoice : campuses[0]) : null;
  const levels = levelsOf(plan, campus);
  const [levelChoice, setLevel] = useState<number | null>(null);
  const level = levelChoice !== null && levels.includes(levelChoice) ? levelChoice : null;

  const [selectedPlaceId, setSelected] = useState<string | null>(null);
  const [focusBuilding, setFocusBuilding] = useState<string | null>(null);
  const [focusKey, setFocusKey] = useState(0);
  const [query, setQuery] = useState("");
  const [slot, setSlot] = useState<{ day: number; period: number } | null>(null);

  const roomsById = useMemo(() => new Map(school.rooms.map((r) => [r.id, r])), [school.rooms]);
  const spots = useMemo(() => roomSpots(plan), [plan]);
  const missing = useMemo(() => roomsNotOnPlan(plan, school.rooms), [plan, school.rooms]);
  const use = useMemo(() => (slot && placements ? roomUse(school, placements, slot.day, slot.period) : null), [slot, placements, school]);

  const selected = findPlace(plan, selectedPlaceId);
  const selectedRoom = selected?.place.room_id ? roomsById.get(selected.place.room_id) : undefined;

  function pick({ placeId, buildingId }: MapPick) {
    if (placeId) {
      setSelected(placeId);
      return;
    }
    setSelected(null);
    if (buildingId) {
      // Een gesloten gebouw aanklikken: open zijn laagste verdieping en vlieg erheen.
      const b = plan.buildings.find((x) => x.id === buildingId);
      if (b && level === null) setLevel(Math.max(0, Math.min(...b.floors.map((f) => f.level))));
      setFocusBuilding(buildingId);
      setFocusKey((k) => k + 1);
    }
  }

  function findRoom(roomId: string) {
    const spot = spots.get(roomId);
    if (!spot) return;
    if (spot.building.campus && campuses.length > 1) setCampus(spot.building.campus);
    setLevel(spot.floor.level);
    setSelected(spot.place.id);
    setFocusBuilding(spot.building.id);
    setFocusKey((k) => k + 1);
  }

  function chooseLevel(l: number | null) {
    setLevel(l);
    setSelected(null);
    setFocusBuilding(null);
    setFocusKey((k) => k + 1);
  }

  const q = query.trim().toLocaleLowerCase("nl");
  const listed = school.rooms
    .filter((r) => spots.has(r.id) && (!q || r.name.toLocaleLowerCase("nl").includes(q) || r.type.toLocaleLowerCase("nl").includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name, "nl", { numeric: true }));

  // Wat er vandaag in het gekozen lokaal staat.
  const daySchedule = useMemo(() => {
    if (!selectedRoom || !placements) return [];
    const day = slot?.day ?? slotNow(school)?.day ?? 0;
    const lessons = new Map(school.lessons.map((l) => [l.id, l]));
    const classNames = new Map(school.classes.map((c) => [c.id, c.name]));
    return placements
      .filter((p) => p.room_id === selectedRoom.id && p.day === day)
      .sort((a, b) => a.period - b.period)
      .map((p) => {
        const l = lessons.get(p.lesson_id);
        return { period: p.period, text: l ? `${l.class_ids.map((c) => classNames.get(c) ?? "?").join(", ")} · ${l.subject}` : "?" };
      });
  }, [selectedRoom, placements, slot, school]);
  const scheduleDay = slot?.day ?? slotNow(school)?.day ?? 0;

  if (editing && canEdit) {
    return <SitePlanEditor school={school} plan={plan} update={update} onClose={() => setEditing(false)} />;
  }

  const empty = school.rooms.length === 0 && !school.site;

  return (
    <div className="flex flex-1 flex-col gap-4 px-6 py-5" data-site-plan>
      {plan.draft && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-warn-bg px-4 py-3 text-sm">
          <span className="flex-1">
            {school.site
              ? "Deze plattegrond is een schets. Kijk na of de gebouwen en lokalen op de juiste plaats staan."
              : "Roostr tekende deze schets zelf uit je lokalen. Teken je school na, dan vindt iedereen meteen het juiste lokaal."}
          </span>
          {canEdit && (
            <button type="button" onClick={() => setEditing(true)} className="rounded-lg bg-ink px-4 py-1.5 font-medium text-paper">
              Plattegrond tekenen
            </button>
          )}
        </div>
      )}
      {!school.site && canEdit && template && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-paper px-4 py-3 text-sm shadow-[inset_0_0_0_1px_var(--color-rule)]">
          <span className="flex-1">
            Roostr heeft een 3D-model van <strong>{template.name}</strong>. Je lokalen krijgen er meteen een plaats in.
          </span>
          <button
            type="button"
            onClick={() => update((d) => ({ ...d, site: template.build(d.rooms) }))}
            className="rounded-lg bg-good px-4 py-1.5 font-medium text-paper"
          >
            Gebruik het model van {template.name.split(" (")[0]}
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {campuses.length > 1 && (
          <select
            value={campus ?? ""}
            onChange={(e) => {
              setCampus(e.target.value);
              chooseLevel(null);
            }}
            aria-label="Campus"
            className="rounded-md bg-paper px-2 py-1.5 text-sm shadow-[inset_0_0_0_1px_var(--color-rule)]"
          >
            {campuses.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        )}
        <nav className="flex flex-wrap gap-1 rounded-lg bg-paper p-1" aria-label="Verdieping">
          {[null, ...levels].map((l) => (
            <button
              key={String(l)}
              type="button"
              onClick={() => chooseLevel(l)}
              aria-pressed={level === l}
              className={`rounded-md px-3 py-1 text-sm font-medium ${level === l ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"}`}
            >
              {l === null ? "Hele campus" : floorName(l)}
            </button>
          ))}
        </nav>
        {placements && (
          <div className="flex flex-wrap items-center gap-2 text-sm" data-site-slot>
            <span className="text-ink-soft">Wie zit waar:</span>
            <select
              aria-label="Dag"
              value={slot?.day ?? ""}
              onChange={(e) => setSlot(e.target.value === "" ? null : { day: Number(e.target.value), period: slot?.period ?? 0 })}
              className="rounded-md bg-paper px-2 py-1 shadow-[inset_0_0_0_1px_var(--color-rule)]"
            >
              <option value="">uit</option>
              {school.grid.days.map((d, i) => (
                <option key={d} value={i}>
                  {d}
                </option>
              ))}
            </select>
            {slot && (
              <select
                aria-label="Lesuur"
                value={slot.period}
                onChange={(e) => setSlot({ day: slot.day, period: Number(e.target.value) })}
                className="rounded-md bg-paper px-2 py-1 shadow-[inset_0_0_0_1px_var(--color-rule)]"
              >
                {school.grid.periods.map((p, i) => (
                  <option key={i} value={i}>
                    {i + 1}e lesuur ({p})
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => {
                const now = slotNow(school);
                setSlot(now ?? { day: 0, period: 0 });
                if (level === null && levels.length) chooseLevel(levels.includes(0) ? 0 : levels[0]);
              }}
              className="rounded-md px-2 py-1 font-medium underline underline-offset-2"
            >
              Nu
            </button>
          </div>
        )}
        {canEdit && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="ml-auto rounded-lg bg-paper px-4 py-1.5 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-mist"
          >
            Plattegrond bewerken
          </button>
        )}
      </div>

      <div className="grid flex-1 gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="relative min-h-[28rem] overflow-hidden rounded-xl bg-paper shadow-[inset_0_0_0_1px_var(--color-rule)] lg:min-h-[36rem]">
          {empty ? (
            <p className="p-6 text-sm text-ink-soft">Er zijn nog geen lokalen. Voeg ze toe bij Gegevens, dan tekent Roostr een eerste plattegrond.</p>
          ) : (
            <SiteMap3D
              plan={plan}
              rooms={roomsById}
              campus={campus}
              level={level}
              selectedPlaceId={selectedPlaceId}
              use={use}
              focusKey={focusKey}
              focusBuildingId={focusBuilding}
              onPick={pick}
            />
          )}
          <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap gap-x-3 gap-y-1 rounded-md bg-paper/90 px-3 py-2 text-xs shadow-sm">
            {use ? (
              <>
                <Swatch color="#4f74d6" label="Bezet" />
                <Swatch color="#b6e2c4" label="Vrij" />
              </>
            ) : (
              legendKinds.map((k) => <Swatch key={k} color={placeKindColors[k]} label={placeKindLabels[k]} />)
            )}
          </div>
          <p className="pointer-events-none absolute right-3 top-3 rounded-md bg-paper/85 px-2 py-1 text-[11px] text-ink-soft">
            Slepen om te draaien · scrollen om te zoomen · klik op een gebouw of lokaal
          </p>
        </div>

        <aside className="flex flex-col gap-4">
          {selected && (
            <section className="rounded-xl bg-paper p-4 shadow-[inset_0_0_0_1px_var(--color-rule)]" data-site-selected>
              <div className="flex items-start gap-2">
                <span className="mt-1 h-3 w-3 shrink-0 rounded-sm" style={{ background: placeKindColors[selected.place.kind] }} />
                <div className="flex-1">
                  <h2 className="font-semibold">{selectedRoom?.name ?? selected.place.label}</h2>
                  <p className="text-sm text-ink-soft">
                    {spotText(selected)} · {placeKindLabels[selected.place.kind]}
                    {selectedRoom ? ` · ${selectedRoom.capacity} plaatsen` : ""}
                  </p>
                </div>
                <button type="button" onClick={() => setSelected(null)} aria-label="Sluiten" className="text-ink-soft hover:text-ink">
                  ×
                </button>
              </div>
              {selectedRoom && use && (
                <p className="mt-3 text-sm">
                  <span className="text-ink-soft">
                    {school.grid.days[slot!.day]}, {slot!.period + 1}e lesuur:{" "}
                  </span>
                  {use.get(selectedRoom.id)?.map((u) => `${u.classes.join(", ")} · ${u.subject}${u.teachers.length ? ` (${u.teachers.join(", ")})` : ""}`).join("; ") ?? "vrij"}
                </p>
              )}
              {selectedRoom && placements && (
                <div className="mt-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-ink-soft">{school.grid.days[scheduleDay]}</p>
                  {daySchedule.length ? (
                    <ul className="mt-1 space-y-0.5 text-sm">
                      {daySchedule.map((s, i) => (
                        <li key={i} className={slot && slot.period === s.period ? "font-semibold" : ""}>
                          <span className="inline-block w-8 text-ink-soft">{s.period + 1}e</span>
                          {s.text}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-1 text-sm text-ink-soft">Geen lessen in dit lokaal.</p>
                  )}
                </div>
              )}
              {selectedRoom && placements && (
                <button type="button" onClick={() => onOpenRoom(selectedRoom.id)} className="mt-3 text-sm font-medium underline underline-offset-2">
                  Rooster van dit lokaal
                </button>
              )}
            </section>
          )}

          <section className="flex min-h-0 flex-1 flex-col rounded-xl bg-paper p-4 shadow-[inset_0_0_0_1px_var(--color-rule)]">
            <label className="text-sm font-medium" htmlFor="site-search">
              Waar is lokaal…
            </label>
            <input
              id="site-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Zoek op naam of soort"
              className="mt-1 rounded-md bg-mist px-3 py-1.5 text-sm"
            />
            <ul className="mt-2 max-h-[26rem] flex-1 overflow-y-auto text-sm" data-site-rooms>
              {listed.map((r) => {
                const spot = spots.get(r.id)!;
                const active = selected?.place.id === spot.place.id;
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => findRoom(r.id)}
                      className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left ${active ? "bg-marker/40" : "hover:bg-mist"}`}
                    >
                      <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: placeKindColors[spot.place.kind] }} />
                      <span className="flex-1 font-medium">{r.name}</span>
                      <span className="text-xs text-ink-soft">{spotText(spot)}</span>
                    </button>
                  </li>
                );
              })}
              {listed.length === 0 && <li className="px-2 py-1.5 text-ink-soft">Geen lokaal gevonden.</li>}
            </ul>
            {missing.length > 0 && (
              <p className="mt-3 border-t border-rule pt-3 text-xs text-ink-soft" data-site-missing>
                Nog niet op de plattegrond: {missing.map((r) => r.name).join(", ")}.
                {canEdit ? " Zet ze erop met Plattegrond bewerken." : ""}
              </p>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

function findPlace(plan: SitePlan, placeId: string | null) {
  for (const building of plan.buildings)
    for (const floor of building.floors) for (const place of floor.places) if (place.id === placeId) return { building, floor, place };
  return null;
}

function Swatch({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: color }} />
      {label}
    </span>
  );
}
