"use client";

// De plattegrond tekenen: gebouwen en terrein schikken, en per verdieping de lokalen plaatsen.
// Alles in meters, van bovenaf gezien (noord boven). Wijzigingen gaan naar de schoolgegevens en
// worden bewaard met "Wijzigingen bewaren", net als de andere gegevens.
import { useMemo, useRef, useState } from "react";
import {
  autoPlan,
  floorName,
  groundKinds,
  placeKindColors,
  placeKindLabels,
  placeKinds,
  placeLabel,
  roomsNotOnPlan,
  kindForRoom,
  linkByName,
  siteBounds,
  type GroundArea,
  type GroundKind,
  type PlaceKind,
  type PlanBuilding,
  type PlanPlace,
  type SitePlan,
} from "@/lib/site-plan";
import { siteTemplates } from "@/lib/site-templates";
import type { School } from "@/lib/types";
import type { Update } from "./DataEditor";

type Props = { school: School; plan: SitePlan; update: Update; onClose: () => void };

const groundLabels: Record<GroundKind, string> = {
  gras: "Gras",
  bos: "Bos",
  pad: "Pad",
  speelplaats: "Speelplaats",
  parking: "Parking",
  moestuin: "Moestuin",
  sportveld: "Sportveld",
  straat: "Straat",
};
const groundFill: Record<GroundKind, string> = {
  gras: "#e3eed8",
  bos: "#c4dcb0",
  pad: "#efe8da",
  speelplaats: "#dfe2ea",
  parking: "#d0d5de",
  moestuin: "#d6c09b",
  sportveld: "#b3dcae",
  straat: "#a3aab6",
};

const snap = (v: number) => Math.round(v * 2) / 2;
const uid = (p: string) => `${p}-${crypto.randomUUID().slice(0, 8)}`;

type Sel = { type: "building" | "ground" | "place"; id: string } | null;
type Drag = { id: string; type: "building" | "ground" | "place"; mode: "move" | "size"; startX: number; startZ: number; dx: number; dz: number };

export function SitePlanEditor({ school, plan, update, onClose }: Props) {
  const [buildingId, setBuildingId] = useState<string | null>(null);
  const [level, setLevel] = useState(0);
  const [sel, setSel] = useState<Sel>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const svg = useRef<SVGSVGElement>(null);

  const building = plan.buildings.find((b) => b.id === buildingId) ?? null;
  const floor = building?.floors.find((f) => f.level === level) ?? building?.floors[0] ?? null;
  const rooms = useMemo(() => new Map(school.rooms.map((r) => [r.id, r])), [school.rooms]);
  const missing = roomsNotOnPlan(plan, school.rooms);

  /** Elke wijziging komt hier langs; een eerste wijziging maakt van de schets een eigen plattegrond. */
  function change(fn: (p: SitePlan) => SitePlan) {
    update((d) => ({ ...d, site: fn(d.site ?? plan) }));
  }
  const changeBuilding = (id: string, fn: (b: PlanBuilding) => PlanBuilding) =>
    change((p) => ({ ...p, buildings: p.buildings.map((b) => (b.id === id ? fn(b) : b)) }));
  const changePlaces = (fn: (places: PlanPlace[]) => PlanPlace[]) => {
    if (!building || !floor) return;
    changeBuilding(building.id, (b) => ({ ...b, floors: b.floors.map((f) => (f.level === floor.level ? { ...f, places: fn(f.places) } : f)) }));
  };

  // ------------------------------------------------------------ tekenvlak

  const area = building ? { x: 0, z: 0, w: building.w, d: building.d } : siteBounds(plan);
  const pad = building ? 3 : 6;
  const view = { x: area.x - pad, z: area.z - pad, w: area.w + pad * 2, d: area.d + pad * 2 };

  function toMetres(ev: React.PointerEvent): { x: number; z: number } {
    const el = svg.current!;
    const pt = el.createSVGPoint();
    pt.x = ev.clientX;
    pt.y = ev.clientY;
    const p = pt.matrixTransform(el.getScreenCTM()!.inverse());
    return { x: p.x, z: p.y };
  }
  function startDrag(ev: React.PointerEvent, type: Drag["type"], id: string, mode: Drag["mode"]) {
    ev.stopPropagation();
    (ev.target as Element).setPointerCapture(ev.pointerId);
    const m = toMetres(ev);
    setSel({ type, id });
    setDrag({ id, type, mode, startX: m.x, startZ: m.z, dx: 0, dz: 0 });
  }
  function moveDrag(ev: React.PointerEvent) {
    if (!drag) return;
    const m = toMetres(ev);
    setDrag({ ...drag, dx: snap(m.x - drag.startX), dz: snap(m.z - drag.startZ) });
  }
  function endDrag() {
    if (!drag) return;
    const { dx, dz, mode, id, type } = drag;
    setDrag(null);
    if (!dx && !dz) return;
    const apply = <T extends { x: number; z: number; w: number; d: number }>(r: T): T =>
      mode === "move" ? { ...r, x: Math.max(0, r.x + dx), z: Math.max(0, r.z + dz) } : { ...r, w: Math.max(1, r.w + dx), d: Math.max(1, r.d + dz) };
    if (type === "building") changeBuilding(id, (b) => apply(b));
    else if (type === "ground") change((p) => ({ ...p, ground: p.ground.map((g) => (g.id === id ? apply(g) : g)) }));
    else changePlaces((places) => places.map((pl) => (pl.id === id ? apply(pl) : pl)));
  }
  const live = <T extends { id: string; x: number; z: number; w: number; d: number }>(r: T): T => {
    if (!drag || drag.id !== r.id) return r;
    return drag.mode === "move" ? { ...r, x: r.x + drag.dx, z: r.z + drag.dz } : { ...r, w: Math.max(1, r.w + drag.dx), d: Math.max(1, r.d + drag.dz) };
  };

  // ------------------------------------------------------------ toevoegen

  function addPlace(roomId?: string) {
    if (!building || !floor) return;
    const room = roomId ? rooms.get(roomId) : undefined;
    const place: PlanPlace = {
      id: uid("p"),
      label: room?.name ?? "Nieuwe ruimte",
      kind: room ? kindForRoom(room) : "klas",
      room_id: room?.id ?? null,
      x: 0,
      z: 0,
      w: 8,
      d: 7,
    };
    // Een vrij plekje zoeken, anders het gebouw groter maken.
    const taken = floor.places;
    let spot: { x: number; z: number } | null = null;
    for (let z = 0; z + place.d <= building.d && !spot; z += 1)
      for (let x = 0; x + place.w <= building.w && !spot; x += 1)
        if (!taken.some((t) => x < t.x + t.w && x + place.w > t.x && z < t.z + t.d && z + place.d > t.z)) spot = { x, z };
    if (spot) changePlaces((ps) => [...ps, { ...place, ...spot }]);
    else
      changeBuilding(building.id, (b) => ({
        ...b,
        w: b.w + place.w,
        floors: b.floors.map((f) => (f.level === floor.level ? { ...f, places: [...f.places, { ...place, x: b.w, z: 0 }] } : f)),
      }));
    setSel({ type: "place", id: place.id });
  }

  function addBuilding() {
    const b = siteBounds(plan);
    const nb: PlanBuilding = {
      id: uid("geb"),
      name: `Gebouw ${plan.buildings.length + 1}`,
      x: snap(b.x + b.w / 2 - 10),
      z: snap(b.z + b.d / 2 - 6),
      w: 20,
      d: 12,
      floors: [{ level: 0, name: floorName(0), places: [] }],
    };
    change((p) => ({ ...p, buildings: [...p.buildings, nb] }));
    setSel({ type: "building", id: nb.id });
  }

  function addGround(kind: GroundKind) {
    const b = siteBounds(plan);
    const g: GroundArea = { id: uid("g"), kind, label: kind === "gras" || kind === "bos" ? null : groundLabels[kind], x: snap(b.x + 4), z: snap(b.z + 4), w: 20, d: 12 };
    change((p) => ({ ...p, ground: [...p.ground, g] }));
    setSel({ type: "ground", id: g.id });
  }

  function addFloor() {
    if (!building) return;
    const top = Math.max(...building.floors.map((f) => f.level));
    const next = top + 1;
    changeBuilding(building.id, (b) => ({ ...b, floors: [...b.floors, { level: next, name: floorName(next), places: [] }] }));
    setLevel(next);
  }

  function removeFloor() {
    if (!building || !floor || building.floors.length < 2) return;
    if (!confirm(`${floor.name} van ${building.name} met alles erop verwijderen?`)) return;
    changeBuilding(building.id, (b) => ({ ...b, floors: b.floors.filter((f) => f.level !== floor.level) }));
    setLevel(building.floors.find((f) => f.level !== floor.level)!.level);
  }

  function removeSelected() {
    if (!sel) return;
    if (sel.type === "building") {
      const b = plan.buildings.find((x) => x.id === sel.id);
      if (!b || !confirm(`${b.name} met alle verdiepingen verwijderen?`)) return;
      change((p) => ({ ...p, buildings: p.buildings.filter((x) => x.id !== sel.id) }));
    } else if (sel.type === "ground") change((p) => ({ ...p, ground: p.ground.filter((g) => g.id !== sel.id) }));
    else changePlaces((ps) => ps.filter((p) => p.id !== sel.id));
    setSel(null);
  }

  function startOver(next: SitePlan) {
    if (school.site && !confirm("De huidige plattegrond vervangen? Wat je tekende, gaat verloren (tot je op Ongedaan maken klikt).")) return;
    update((d) => ({ ...d, site: next }));
    setBuildingId(null);
    setSel(null);
  }

  // ------------------------------------------------------------ geselecteerd

  const selBuilding = sel?.type === "building" ? plan.buildings.find((b) => b.id === sel.id) : undefined;
  const selGround = sel?.type === "ground" ? plan.ground.find((g) => g.id === sel.id) : undefined;
  const selPlace = sel?.type === "place" ? floor?.places.find((p) => p.id === sel.id) : undefined;
  const linkable = selPlace ? school.rooms.filter((r) => r.id === selPlace.room_id || missing.includes(r)) : [];

  const input = "w-full rounded-md bg-mist px-2 py-1 text-sm";
  const num = (value: number, onChange: (v: number) => void, label: string) => (
    <label className="flex flex-col text-xs text-ink-soft">
      {label}
      <input
        type="number"
        min={1}
        step={0.5}
        value={value}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v) && v > 0) onChange(v);
        }}
        className={input}
      />
    </label>
  );

  return (
    <div className="flex flex-1 flex-col gap-4 px-6 py-5" data-site-editor>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={onClose} className="rounded-lg bg-ink px-4 py-1.5 text-sm font-medium text-paper">
          Bekijk in 3D
        </button>
        <nav className="flex flex-wrap gap-1 rounded-lg bg-paper p-1" aria-label="Wat teken je">
          <button
            type="button"
            onClick={() => {
              setBuildingId(null);
              setSel(null);
            }}
            aria-pressed={!building}
            className={`rounded-md px-3 py-1 text-sm font-medium ${!building ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"}`}
          >
            Terrein
          </button>
          {plan.buildings.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => {
                setBuildingId(b.id);
                setLevel(Math.min(...b.floors.map((f) => Math.max(0, f.level))));
                setSel(null);
              }}
              aria-pressed={building?.id === b.id}
              className={`rounded-md px-3 py-1 text-sm font-medium ${building?.id === b.id ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"}`}
            >
              {b.name}
            </button>
          ))}
        </nav>
        {building && (
          <div className="flex items-center gap-1 text-sm">
            {[...building.floors]
              .sort((a, b) => a.level - b.level)
              .map((f) => (
                <button
                  key={f.level}
                  type="button"
                  onClick={() => {
                    setLevel(f.level);
                    setSel(null);
                  }}
                  aria-pressed={floor?.level === f.level}
                  className={`rounded-md px-2.5 py-1 ${floor?.level === f.level ? "bg-marker font-medium" : "hover:bg-paper"}`}
                >
                  {f.name}
                </button>
              ))}
            <button type="button" onClick={addFloor} className="rounded-md px-2.5 py-1 underline underline-offset-2">
              + verdieping
            </button>
          </div>
        )}
      </div>

      <div className="grid flex-1 gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="min-h-[28rem] overflow-hidden rounded-xl bg-paper shadow-[inset_0_0_0_1px_var(--color-rule)]">
          <svg
            ref={svg}
            viewBox={`${view.x} ${view.z} ${view.w} ${view.d}`}
            className="h-full max-h-[70vh] w-full touch-none select-none"
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerDown={() => setSel(null)}
            data-site-canvas
          >
            <defs>
              <pattern id="grid1" width="1" height="1" patternUnits="userSpaceOnUse">
                <path d="M 1 0 L 0 0 0 1" fill="none" stroke="#eef1f8" strokeWidth="0.05" />
              </pattern>
            </defs>
            <rect x={view.x} y={view.z} width={view.w} height={view.d} fill={building ? "url(#grid1)" : "#f4f6f1"} />
            {!building && (
              <>
                {plan.ground.map((g0) => {
                  const g = live(g0);
                  const on = sel?.id === g.id;
                  return (
                    <g key={g.id}>
                      <rect
                        x={g.x}
                        y={g.z}
                        width={g.w}
                        height={g.d}
                        fill={groundFill[g.kind]}
                        stroke={on ? "#00195e" : "none"}
                        strokeWidth={0.4}
                        onPointerDown={(e) => startDrag(e, "ground", g.id, "move")}
                        className="cursor-move"
                      />
                      {g.label && (
                        <text x={g.x + 1} y={g.z + 2.6} fontSize={2.2} fill="#3a4a85" pointerEvents="none">
                          {g.label}
                        </text>
                      )}
                      {on && <Handle x={g.x + g.w} z={g.z + g.d} size={1.6} onDown={(e) => startDrag(e, "ground", g.id, "size")} />}
                    </g>
                  );
                })}
                {plan.buildings.map((b0) => {
                  const b = live(b0);
                  const on = sel?.id === b.id;
                  return (
                    <g key={b.id} data-site-building={b0.name}>
                      <rect
                        x={b.x}
                        y={b.z}
                        width={b.w}
                        height={b.d}
                        fill="#f6f3ec"
                        stroke={on ? "#f6c945" : "#5d6f8f"}
                        strokeWidth={on ? 0.8 : 0.35}
                        onPointerDown={(e) => startDrag(e, "building", b.id, "move")}
                        onDoubleClick={() => setBuildingId(b.id)}
                        className="cursor-move"
                      />
                      <text x={b.x + b.w / 2} y={b.z + b.d / 2} fontSize={2.6} textAnchor="middle" dominantBaseline="middle" fill="#00195e" fontWeight={600} pointerEvents="none">
                        {b.name}
                      </text>
                      {on && <Handle x={b.x + b.w} z={b.z + b.d} size={1.6} onDown={(e) => startDrag(e, "building", b.id, "size")} />}
                    </g>
                  );
                })}
                {(plan.entrances ?? []).map((e, i) => (
                  <path key={i} d={`M ${e.x - 1.2} ${e.z + 2} L ${e.x + 1.2} ${e.z + 2} L ${e.x} ${e.z} Z`} fill="#00195e" pointerEvents="none" />
                ))}
              </>
            )}
            {building && floor && (
              <>
                <rect x={0} y={0} width={building.w} height={building.d} fill="#f6f3ec" stroke="#5d6f8f" strokeWidth={0.25} />
                {floor.places.map((p0) => {
                  const p = live(p0);
                  const on = sel?.id === p.id;
                  const name = placeLabel(p, rooms);
                  return (
                    <g key={p.id} data-site-place={name}>
                      <rect
                        x={p.x + 0.1}
                        y={p.z + 0.1}
                        width={p.w - 0.2}
                        height={p.d - 0.2}
                        fill={placeKindColors[p.kind]}
                        fillOpacity={p.room_id || ["gang", "trap", "sanitair", "kantoor", "refter", "overig"].includes(p.kind) ? 1 : 0.5}
                        stroke={on ? "#00195e" : "#ffffff"}
                        strokeWidth={on ? 0.35 : 0.2}
                        onPointerDown={(e) => startDrag(e, "place", p.id, "move")}
                        className="cursor-move"
                      />
                      <text
                        x={p.x + p.w / 2}
                        y={p.z + p.d / 2}
                        fontSize={Math.min(view.w / 75, (p.w / Math.max(4, name.length)) * 1.6)}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill="#00195e"
                        fontWeight={p.room_id ? 600 : 400}
                        pointerEvents="none"
                      >
                        {name}
                      </text>
                      {on && <Handle x={p.x + p.w} z={p.z + p.d} size={0.9} onDown={(e) => startDrag(e, "place", p.id, "size")} />}
                    </g>
                  );
                })}
              </>
            )}
          </svg>
        </div>

        <aside className="flex flex-col gap-4 text-sm">
          <section className="rounded-xl bg-paper p-4 shadow-[inset_0_0_0_1px_var(--color-rule)]">
            {selPlace ? (
              <div className="flex flex-col gap-2" data-site-place-form>
                <h2 className="font-semibold">Ruimte</h2>
                <label className="flex flex-col text-xs text-ink-soft">
                  Lokaal uit je gegevens
                  <select
                    value={selPlace.room_id ?? ""}
                    onChange={(e) => {
                      const room = rooms.get(e.target.value);
                      changePlaces((ps) =>
                        ps.map((p) => (p.id === selPlace.id ? { ...p, room_id: room?.id ?? null, label: room?.name ?? p.label, kind: room ? kindForRoom(room) : p.kind } : p)),
                      );
                    }}
                    className={input}
                  >
                    <option value="">geen (gang, secretariaat, …)</option>
                    {linkable.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </label>
                {!selPlace.room_id && (
                  <label className="flex flex-col text-xs text-ink-soft">
                    Opschrift
                    <input
                      value={selPlace.label}
                      maxLength={60}
                      onChange={(e) => changePlaces((ps) => ps.map((p) => (p.id === selPlace.id ? { ...p, label: e.target.value } : p)))}
                      className={input}
                    />
                  </label>
                )}
                <label className="flex flex-col text-xs text-ink-soft">
                  Soort
                  <select
                    value={selPlace.kind}
                    onChange={(e) => changePlaces((ps) => ps.map((p) => (p.id === selPlace.id ? { ...p, kind: e.target.value as PlaceKind } : p)))}
                    className={input}
                  >
                    {placeKinds.map((k) => (
                      <option key={k} value={k}>
                        {placeKindLabels[k]}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {num(selPlace.w, (w) => changePlaces((ps) => ps.map((p) => (p.id === selPlace.id ? { ...p, w } : p))), "Breedte (m)")}
                  {num(selPlace.d, (d) => changePlaces((ps) => ps.map((p) => (p.id === selPlace.id ? { ...p, d } : p))), "Diepte (m)")}
                </div>
                <button type="button" onClick={removeSelected} className="self-start text-alarm underline underline-offset-2">
                  Weghalen van de plattegrond
                </button>
              </div>
            ) : selBuilding ? (
              <div className="flex flex-col gap-2" data-site-building-form>
                <h2 className="font-semibold">Gebouw</h2>
                <label className="flex flex-col text-xs text-ink-soft">
                  Naam
                  <input
                    value={selBuilding.name}
                    maxLength={60}
                    onChange={(e) => changeBuilding(selBuilding.id, (b) => ({ ...b, name: e.target.value }))}
                    className={input}
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {num(selBuilding.w, (w) => changeBuilding(selBuilding.id, (b) => ({ ...b, w })), "Breedte (m)")}
                  {num(selBuilding.d, (d) => changeBuilding(selBuilding.id, (b) => ({ ...b, d })), "Diepte (m)")}
                </div>
                <div className="flex gap-3">
                  <button type="button" onClick={() => setBuildingId(selBuilding.id)} className="font-medium underline underline-offset-2">
                    Lokalen schikken
                  </button>
                  <button type="button" onClick={removeSelected} className="text-alarm underline underline-offset-2">
                    Verwijderen
                  </button>
                </div>
              </div>
            ) : selGround ? (
              <div className="flex flex-col gap-2">
                <h2 className="font-semibold">Terrein</h2>
                <label className="flex flex-col text-xs text-ink-soft">
                  Soort
                  <select
                    value={selGround.kind}
                    onChange={(e) => change((p) => ({ ...p, ground: p.ground.map((g) => (g.id === selGround.id ? { ...g, kind: e.target.value as GroundKind } : g)) }))}
                    className={input}
                  >
                    {groundKinds.map((k) => (
                      <option key={k} value={k}>
                        {groundLabels[k]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col text-xs text-ink-soft">
                  Opschrift
                  <input
                    value={selGround.label ?? ""}
                    maxLength={60}
                    onChange={(e) => change((p) => ({ ...p, ground: p.ground.map((g) => (g.id === selGround.id ? { ...g, label: e.target.value || null } : g)) }))}
                    className={input}
                  />
                </label>
                <button type="button" onClick={removeSelected} className="self-start text-alarm underline underline-offset-2">
                  Verwijderen
                </button>
              </div>
            ) : building ? (
              <p className="text-ink-soft">
                Sleep een ruimte om ze te verplaatsen, sleep het hoekje om ze groter of kleiner te maken. Klik op een ruimte om ze aan een lokaal te koppelen.
              </p>
            ) : (
              <p className="text-ink-soft">
                Sleep gebouwen en terrein naar hun plaats. Dubbelklik op een gebouw om de lokalen erin te schikken. Noord is boven; één hokje is een meter.
              </p>
            )}
          </section>

          <section className="rounded-xl bg-paper p-4 shadow-[inset_0_0_0_1px_var(--color-rule)]">
            {building ? (
              <div className="flex flex-col gap-2">
                <button type="button" onClick={() => addPlace()} className="self-start font-medium underline underline-offset-2">
                  + Ruimte toevoegen (gang, trap, secretariaat…)
                </button>
                {floor && building.floors.length > 1 && (
                  <button type="button" onClick={removeFloor} className="self-start text-alarm underline underline-offset-2">
                    Deze verdieping verwijderen
                  </button>
                )}
                {missing.length > 0 && (
                  <>
                    <h3 className="mt-2 font-semibold">Nog niet op de plattegrond</h3>
                    <p className="text-xs text-ink-soft">Klik om op {floor?.name.toLocaleLowerCase("nl")} te zetten.</p>
                    <ul className="flex flex-wrap gap-1.5" data-site-unplaced>
                      {missing.map((r) => (
                        <li key={r.id}>
                          <button type="button" onClick={() => addPlace(r.id)} className="rounded-md bg-mist px-2 py-1 hover:bg-marker/50">
                            {r.name}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <button type="button" onClick={addBuilding} className="self-start font-medium underline underline-offset-2">
                  + Gebouw toevoegen
                </button>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-ink-soft">+ Terrein:</span>
                  {groundKinds.map((k) => (
                    <button key={k} type="button" onClick={() => addGround(k)} className="rounded-md bg-mist px-2 py-0.5 hover:bg-marker/50">
                      {groundLabels[k]}
                    </button>
                  ))}
                </div>
                {missing.length > 0 && (
                  <p className="mt-2 text-xs text-ink-soft">
                    {missing.length} {missing.length === 1 ? "lokaal staat" : "lokalen staan"} nog niet op de plattegrond.{" "}
                    <button type="button" onClick={() => change((p) => linkByName(p, school.rooms))} className="underline underline-offset-2">
                      Koppel op naam
                    </button>
                  </p>
                )}
              </div>
            )}
          </section>

          <section className="rounded-xl bg-paper p-4 shadow-[inset_0_0_0_1px_var(--color-rule)]">
            <h3 className="font-semibold">Opnieuw beginnen</h3>
            <div className="mt-2 flex flex-col items-start gap-1.5">
              <button type="button" onClick={() => startOver(autoPlan(school.rooms))} className="underline underline-offset-2">
                Schets uit mijn lokalen
              </button>
              {siteTemplates.map((t) => (
                <button key={t.key} type="button" onClick={() => startOver(t.build(school.rooms))} className="text-left underline underline-offset-2" title={t.source}>
                  Model van {t.name}
                </button>
              ))}
            </div>
            {school.site?.draft && (
              <label className="mt-3 flex items-center gap-2">
                <input type="checkbox" className="h-4 w-4 accent-ink" onChange={(e) => change((p) => ({ ...p, draft: !e.target.checked }))} />
                De plattegrond klopt met de school
              </label>
            )}
          </section>
          <p className="text-xs text-ink-soft">Klaar? Klik bovenaan op Wijzigingen bewaren.</p>
        </aside>
      </div>
    </div>
  );
}

function Handle({ x, z, size, onDown }: { x: number; z: number; size: number; onDown: (e: React.PointerEvent) => void }) {
  return <rect x={x - size} y={z - size} width={size} height={size} fill="#00195e" className="cursor-nwse-resize" onPointerDown={onDown} />;
}
