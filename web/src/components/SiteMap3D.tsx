"use client";

// De school in 3D: het terrein, de gebouwen en per verdieping de lokalen, met three.js.
// Alleen tekenen; wat er gekozen is en wat er getoond wordt, komt van SitePlanView.
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CSS2DObject, CSS2DRenderer } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import {
  buildingsOn,
  FLOOR_HEIGHT,
  placeKindColors,
  placeLabel,
  siteBounds,
  treesIn,
  type GroundKind,
  type PlanPlace,
  type RoomUse,
  type SitePlan,
} from "@/lib/site-plan";
import type { Room } from "@/lib/types";

export type MapPick = { placeId: string | null; buildingId: string | null };

type Props = {
  plan: SitePlan;
  rooms: Map<string, Room>;
  campus: string | null;
  // null: de hele campus met alle verdiepingen dicht; anders die verdieping open, wat erboven ligt weg.
  level: number | null;
  selectedPlaceId: string | null;
  // Met een lesuur gekozen: wie zit waar. Lokalen kleuren dan bezet of vrij.
  use: Map<string, RoomUse[]> | null;
  // Telkens als dit verandert, vliegt de camera naar de gekozen plaats of het gebouw.
  focusKey: number;
  focusBuildingId: string | null;
  onPick: (pick: MapPick) => void;
};

const groundColors: Record<GroundKind, string> = {
  gras: "#cfe2bd",
  bos: "#b5d09f",
  pad: "#ebe4d6",
  speelplaats: "#dcdfe7",
  parking: "#c9ced8",
  moestuin: "#c8ad83",
  sportveld: "#97cf91",
  straat: "#8f97a6",
};
const groundHeights: Record<GroundKind, number> = {
  gras: 0.02,
  bos: 0.04,
  pad: 0.06,
  speelplaats: 0.07,
  parking: 0.07,
  moestuin: 0.09,
  sportveld: 0.07,
  straat: 0.05,
};

const SELECTED = "#f6c945";
const BUSY = "#4f74d6";
const FREE = "#b6e2c4";
const WALL_H = 1.7;
const WALL_T = 0.18;
const quiet = new Set(["gang", "trap", "sanitair"]);

export function SiteMap3D(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const pickRef = useRef(props.onPick);
  useEffect(() => {
    pickRef.current = props.onPick;
  });

  useEffect(() => {
    if (!host.current) return;
    const e = createEngine(host.current, (pick) => pickRef.current(pick));
    engine.current = e;
    return () => {
      e.dispose();
      engine.current = null;
    };
  }, []);

  const { plan, rooms, campus, level, selectedPlaceId, use, focusKey, focusBuildingId } = props;
  useEffect(() => {
    engine.current?.build({ plan, rooms, campus, level, selectedPlaceId, use });
  }, [plan, rooms, campus, level, selectedPlaceId, use]);

  useEffect(() => {
    engine.current?.focus(focusBuildingId);
    // Alleen vliegen als de vraag verandert, niet bij elke nieuwe tekening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey]);

  return <div ref={host} className="relative h-full w-full overflow-hidden" data-site-map />;
}

type BuildInput = Pick<Props, "plan" | "rooms" | "campus" | "level" | "selectedPlaceId" | "use">;

type Engine = {
  build: (input: BuildInput) => void;
  focus: (buildingId: string | null) => void;
  dispose: () => void;
};

/**
 * Tekent de browser zonder grafische kaart (oude schoolcomputers, servers)? Dan rekent de processor elk
 * beeld uit en kiezen we een lichtere weergave, zodat de rest van de pagina vlot blijft reageren.
 */
function softwareRendering(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    if (!gl) return true;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /swiftshader|llvmpipe|softpipe|software|microsoft basic render/i.test(name);
  } catch {
    return false;
  }
}

const FLIGHT_MS = 700;

function createEngine(el: HTMLDivElement, onPick: (pick: MapPick) => void): Engine {
  const light = softwareRendering();
  el.dataset.quality = light ? "licht" : "volledig";
  const renderer = new THREE.WebGLRenderer({ antialias: !light, preserveDrawingBuffer: !light });
  renderer.setPixelRatio(light ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = light ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor("#eef1f8");
  el.appendChild(renderer.domElement);
  renderer.domElement.style.display = "block";
  renderer.domElement.setAttribute("aria-label", "3D-plattegrond van de school. Sleep om te draaien, scroll om te zoomen.");
  renderer.domElement.setAttribute("role", "img");

  const labels = new CSS2DRenderer();
  labels.domElement.style.position = "absolute";
  labels.domElement.style.inset = "0";
  labels.domElement.style.pointerEvents = "none";
  el.appendChild(labels.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog("#eef1f8", 260, 520);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 2000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.maxPolarAngle = Math.PI * 0.46;
  controls.minDistance = 12;
  controls.maxDistance = 420;
  controls.screenSpacePanning = false;

  scene.add(new THREE.HemisphereLight("#ffffff", "#c9d2b8", 1.9));
  const sun = new THREE.DirectionalLight("#fff6e5", 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  scene.add(sun);
  scene.add(sun.target);

  let world = new THREE.Group();
  scene.add(world);
  let pickables: THREE.Object3D[] = [];
  let center = new THREE.Vector3();
  let size = 100;
  let placeCenters = new Map<string, THREE.Vector3>();
  let buildingCenters = new Map<string, { at: THREE.Vector3; size: number }>();
  let selectedId: string | null = null;
  let firstBuild = true;
  let dirty = true;
  let frame = 0;
  let flight: { from: THREE.Vector3; to: THREE.Vector3; camFrom: THREE.Vector3; camTo: THREE.Vector3; start: number } | null = null;
  let hovered: THREE.Mesh | null = null;

  controls.addEventListener("change", () => (dirty = true));

  function resize() {
    const w = el.clientWidth || 1;
    const h = el.clientHeight || 1;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    labels.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    dirty = true;
  }
  const observer = new ResizeObserver(resize);
  observer.observe(el);
  resize();

  function loop() {
    frame = requestAnimationFrame(loop);
    if (flight) {
      // Op tijd, niet per beeld: op een trage computer duurt de vlucht even lang, met minder beelden.
      const t = Math.min(1, (performance.now() - flight.start) / FLIGHT_MS);
      const k = 1 - Math.pow(1 - t, 3);
      controls.target.lerpVectors(flight.from, flight.to, k);
      camera.position.lerpVectors(flight.camFrom, flight.camTo, k);
      if (t >= 1) flight = null;
      dirty = true;
    }
    if (controls.update()) dirty = true;
    if (!dirty) return;
    dirty = false;
    renderer.render(scene, camera);
    labels.render(scene, camera);
    cullLabels();
    el.dataset.rendered = String(Number(el.dataset.rendered ?? 0) + 1);
  }
  frame = requestAnimationFrame(loop);

  // Opschriften die over elkaar vallen: het belangrijkste blijft staan.
  let labelEls: { el: HTMLElement; rank: number }[] = [];
  function cullLabels() {
    const kept: DOMRect[] = [];
    for (const { el } of labelEls) {
      if (el.style.display === "none") continue;
      el.style.visibility = "visible";
      const r = el.getBoundingClientRect();
      if (kept.some((k) => r.left < k.right + 2 && r.right > k.left - 2 && r.top < k.bottom && r.bottom > k.top)) el.style.visibility = "hidden";
      else kept.push(r);
    }
  }

  // ------------------------------------------------------------ kiezen met de muis

  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let down: { x: number; y: number } | null = null;

  function hit(ev: PointerEvent): THREE.Object3D | null {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(pointer, camera);
    const hits = ray.intersectObjects(pickables, false);
    return hits[0]?.object ?? null;
  }
  const onDown = (ev: PointerEvent) => (down = { x: ev.clientX, y: ev.clientY });
  const onUp = (ev: PointerEvent) => {
    if (!down || Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 5) return;
    down = null;
    const obj = hit(ev);
    onPick({ placeId: (obj?.userData.placeId as string) ?? null, buildingId: (obj?.userData.buildingId as string) ?? null });
  };
  const onMove = (ev: PointerEvent) => {
    if (ev.buttons) return;
    const obj = hit(ev) as THREE.Mesh | null;
    const next = obj && obj.userData.placeId && obj.userData.placeId !== selectedId ? obj : obj?.userData.buildingId ? obj : null;
    renderer.domElement.style.cursor = obj ? "pointer" : "grab";
    if (next === hovered) return;
    setGlow(hovered, false);
    hovered = next;
    setGlow(hovered, true);
    dirty = true;
  };
  function setGlow(mesh: THREE.Mesh | null, on: boolean) {
    const mat = mesh?.material as THREE.MeshStandardMaterial | undefined;
    if (mat?.emissive) mat.emissive.set(on ? "#2a3550" : "#000000");
  }
  renderer.domElement.addEventListener("pointerdown", onDown);
  renderer.domElement.addEventListener("pointerup", onUp);
  renderer.domElement.addEventListener("pointermove", onMove);

  // ------------------------------------------------------------ bouwen

  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
  const mat = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, ...extra });

  function addBox(group: THREE.Group, x: number, y: number, z: number, w: number, h: number, d: number, material: THREE.Material, shadows = true) {
    const mesh = new THREE.Mesh(box(w, h, d), material);
    mesh.position.set(x + w / 2, y + h / 2, z + d / 2);
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }

  function label(
    group: THREE.Group,
    text: string,
    sub: string | null,
    x: number,
    y: number,
    z: number,
    style: "room" | "building" | "ground" | "selected",
    rank = style === "selected" ? 0 : style === "building" ? 1 : style === "room" ? 2 : 4,
  ) {
    const div = document.createElement("div");
    const base = "pointer-events-none select-none whitespace-nowrap rounded-md text-center leading-tight";
    div.className =
      style === "building"
        ? `${base} bg-ink px-2 py-1 text-xs font-semibold text-paper shadow`
        : style === "selected"
          ? `${base} bg-marker px-2 py-1 text-xs font-semibold text-ink shadow-md`
          : style === "ground"
            ? `${base} px-1 text-[10px] font-medium text-ink-soft/80`
            : `${base} bg-paper/90 px-1.5 py-0.5 text-[10.5px] font-medium text-ink shadow-sm`;
    div.textContent = text;
    if (sub) {
      const s = document.createElement("div");
      s.className = "text-[9.5px] font-normal opacity-80";
      s.textContent = sub;
      div.appendChild(s);
    }
    const obj = new CSS2DObject(div);
    obj.position.set(x, y, z);
    group.add(obj);
    labelEls.push({ el: div, rank });
    labelEls.sort((a, b) => a.rank - b.rank);
  }

  function disposeGroup(g: THREE.Group) {
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mm = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mm)) mm.forEach((x) => x.dispose());
      else mm?.dispose();
      if (o instanceof CSS2DObject) o.element.remove();
    });
  }

  function build({ plan, rooms, campus, level, selectedPlaceId, use }: BuildInput) {
    disposeGroup(world);
    scene.remove(world);
    world = new THREE.Group();
    scene.add(world);
    pickables = [];
    labelEls = [];
    placeCenters = new Map();
    buildingCenters = new Map();
    hovered = null;
    selectedId = selectedPlaceId;

    const bounds = siteBounds(plan, campus);
    const ox = bounds.x + bounds.w / 2;
    const oz = bounds.z + bounds.d / 2;
    size = Math.max(bounds.w, bounds.d, 30);
    center = new THREE.Vector3(0, 0, 0);
    const X = (x: number) => x - ox;
    const Z = (z: number) => z - oz;

    // Ondergrond
    const base = addBox(world, -size * 1.5, -0.6, -size * 1.5, size * 3, 0.6, size * 3, mat("#dfe8d4"), false);
    base.castShadow = false;

    const ground = plan.ground.filter((g) => !campus || !g.campus || g.campus === campus);
    const treeTrunk = mat("#8a6b4f");
    const treeTops = ["#7fae6a", "#6f9f5d", "#8fbb73"].map((c) => mat(c, { flatShading: true }));
    for (const g of ground) {
      const h = groundHeights[g.kind];
      addBox(world, X(g.x), 0, Z(g.z), g.w, h, g.d, mat(groundColors[g.kind]), false);
      if (g.kind === "bos") {
        const trees = treesIn(g);
        const trunkGeo = new THREE.CylinderGeometry(0.25, 0.35, 2.4, 6);
        const topGeo = new THREE.IcosahedronGeometry(2.3, 0);
        const trunks = new THREE.InstancedMesh(trunkGeo, treeTrunk, trees.length);
        const tops = treeTops.map((m) => new THREE.InstancedMesh(topGeo, m, trees.length));
        const counts = [0, 0, 0];
        const m4 = new THREE.Matrix4();
        trees.forEach((t, i) => {
          m4.compose(new THREE.Vector3(X(t.x), 1.2 * t.s, Z(t.z)), new THREE.Quaternion(), new THREE.Vector3(t.s, t.s, t.s));
          trunks.setMatrixAt(i, m4);
          const k = i % 3;
          m4.compose(
            new THREE.Vector3(X(t.x), 3.4 * t.s, Z(t.z)),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0, i * 1.3, 0)),
            new THREE.Vector3(t.s, t.s * 1.15, t.s),
          );
          tops[k].setMatrixAt(counts[k]++, m4);
        });
        tops.forEach((m, k) => (m.count = counts[k]));
        for (const m of [trunks, ...tops]) {
          m.castShadow = true;
          world.add(m);
        }
      }
      if (g.kind === "straat") {
        const dash = mat("#f4f4f4");
        for (let x = g.x + 2; x < g.x + g.w - 3; x += 7) addBox(world, X(x), h, Z(g.z + g.d / 2 - 0.1), 3, 0.01, 0.2, dash, false);
      }
      if (g.kind === "parking") {
        const line = mat("#f4f4f4");
        for (let x = g.x + 1; x < g.x + g.w; x += 2.6) addBox(world, X(x), h, Z(g.z + 0.5), 0.12, 0.01, Math.min(5, g.d - 1), line, false);
      }
      if (g.kind === "moestuin") {
        const bed = mat("#8fae6b");
        for (let z = g.z + 1; z < g.z + g.d - 1; z += 2.5) addBox(world, X(g.x + 1), h, Z(z), g.w - 2, 0.25, 1.2, bed, false);
      }
      if (g.kind === "sportveld") {
        const line = mat("#f7f7f2");
        const t = 0.18;
        addBox(world, X(g.x + 1), h, Z(g.z + 1), g.w - 2, 0.01, t, line, false);
        addBox(world, X(g.x + 1), h, Z(g.z + g.d - 1 - t), g.w - 2, 0.01, t, line, false);
        addBox(world, X(g.x + 1), h, Z(g.z + 1), t, 0.01, g.d - 2, line, false);
        addBox(world, X(g.x + g.w - 1 - t), h, Z(g.z + 1), t, 0.01, g.d - 2, line, false);
        addBox(world, X(g.x + g.w / 2), h, Z(g.z + 1), t, 0.01, g.d - 2, line, false);
      }
      if (g.label) label(world, g.label, null, X(g.x + g.w / 2), h + (g.kind === "bos" ? 6 : 0.4), Z(g.z + g.d / 2), "ground");
    }

    for (const e of plan.entrances ?? []) {
      if (campus && e.campus && e.campus !== campus) continue;
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.8, 3), mat("#00195e"));
      arrow.rotation.x = Math.PI;
      arrow.position.set(X(e.x), 1.4, Z(e.z));
      world.add(arrow);
      label(world, e.label, null, X(e.x), 2.8, Z(e.z), "ground");
    }

    // Gebouwen
    const shellWall = mat("#f6f3ec");
    const shellFaded = mat("#f6f3ec", { transparent: true, opacity: 0.55 });
    const windows = mat("#5d6f8f", { roughness: 0.35, metalness: 0.1 });
    const roof = mat("#a9b1c2");
    const slab = mat("#e4e7ee");
    const wall = mat("#ffffff");
    const edges = new THREE.LineBasicMaterial({ color: "#8d96ab" });

    for (const b of buildingsOn(plan, campus)) {
      const floors = [...b.floors].sort((p, q) => p.level - q.level);
      const top = floors[floors.length - 1]?.level ?? 0;
      const bx = X(b.x);
      const bz = Z(b.z);
      const hasOpen = level !== null && floors.some((f) => f.level === level);
      let shown = 0;
      for (const f of floors) {
        if (f.level < 0 && level !== f.level) continue;
        const y0 = f.level * FLOOR_HEIGHT;
        if (hasOpen && f.level > level!) continue;
        if (hasOpen && f.level === level) {
          // Open verdieping: vloer, lokalen met muren en opschriften.
          addBox(world, bx - 0.3, y0, bz - 0.3, b.w + 0.6, 0.2, b.d + 0.6, slab);
          for (const p of f.places) drawPlace(p, bx, bz, y0 + 0.2, b.id, rooms, use, selectedPlaceId);
          shown++;
          continue;
        }
        const faded = level !== null && !hasOpen && f.level > level;
        const shell = addBox(world, bx, y0, bz, b.w, FLOOR_HEIGHT - 0.05, b.d, faded ? shellFaded : shellWall);
        shell.userData.buildingId = b.id;
        pickables.push(shell);
        const band = addBox(world, bx - 0.05, y0 + 1.1, bz - 0.05, b.w + 0.1, 1.2, b.d + 0.1, windows, false);
        band.userData.buildingId = b.id;
        pickables.push(band);
        const line = new THREE.LineSegments(new THREE.EdgesGeometry(shell.geometry), edges);
        line.position.copy(shell.position);
        world.add(line);
        if (f.level === top) addBox(world, bx - 0.4, y0 + FLOOR_HEIGHT - 0.05, bz - 0.4, b.w + 0.8, 0.35, b.d + 0.8, roof);
        shown++;
      }
      if (!shown) continue;
      const height = hasOpen ? (level! + 1) * FLOOR_HEIGHT : (top + 1) * FLOOR_HEIGHT;
      const at = new THREE.Vector3(bx + b.w / 2, hasOpen ? level! * FLOOR_HEIGHT : 0, bz + b.d / 2);
      buildingCenters.set(b.id, { at, size: Math.max(b.w, b.d) });
      if (!hasOpen) label(world, b.name, floors.length > 1 ? `${floors.length} verdiepingen` : null, at.x, height + 2.2, at.z, "building");
    }

    function drawPlace(p: PlanPlace, bx: number, bz: number, y: number, buildingId: string, rooms: Map<string, Room>, use: Map<string, RoomUse[]> | null, selected: string | null) {
      const x = bx + p.x;
      const z = bz + p.z;
      const isSelected = p.id === selected;
      const busy = p.room_id ? use?.get(p.room_id) : undefined;
      let color = placeKindColors[p.kind];
      if (use && p.room_id) color = busy ? BUSY : FREE;
      if (isSelected) color = SELECTED;
      const tile = addBox(world, x + 0.08, y, z + 0.08, p.w - 0.16, isSelected ? 0.35 : 0.12, p.d - 0.16, mat(color), false);
      tile.userData.placeId = p.id;
      tile.userData.buildingId = buildingId;
      pickables.push(tile);
      const c = new THREE.Vector3(x + p.w / 2, y, z + p.d / 2);
      placeCenters.set(p.id, c);
      if (p.kind !== "gang") {
        const h = p.kind === "sport" ? WALL_H * 1.4 : WALL_H;
        addBox(world, x, y, z, p.w, h, WALL_T, wall);
        addBox(world, x, y, z + p.d - WALL_T, p.w, h, WALL_T, wall);
        addBox(world, x, y, z, WALL_T, h, p.d, wall);
        addBox(world, x + p.w - WALL_T, y, z, WALL_T, h, p.d, wall);
        if (p.kind === "trap") {
          const step = mat("#9aa4b8");
          const n = 7;
          for (let i = 0; i < n; i++) addBox(world, x + 0.5, y, z + 0.5 + (i * (p.d - 1)) / n, p.w - 1, 0.25 * (i + 1), (p.d - 1) / n, step);
        }
      }
      const name = placeLabel(p, rooms);
      if (!name || (quiet.has(p.kind) && !p.room_id && !isSelected)) return;
      const sub = busy ? busy.map((u) => [u.classes.join(", "), u.subject].filter(Boolean).join(" · ")).join(" / ") : use && p.room_id ? "vrij" : null;
      // Lokalen uit de gegevens gaan voor op lege plaatsen en gangen.
      label(world, name, sub, c.x, y + (isSelected ? 4.2 : 2.9), c.z, isSelected ? "selected" : "room", isSelected ? 0 : p.room_id ? 2 : 3);
      if (isSelected) {
        const pin = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.8, 16), mat(SELECTED, { emissive: "#6b5200" }));
        pin.rotation.x = Math.PI;
        pin.position.set(c.x, y + 2.4, c.z);
        pin.castShadow = true;
        world.add(pin);
      }
    }

    // Zon en schaduw passend bij de grootte van het terrein.
    sun.position.set(size * 0.45, size * 1.2, size * 0.25);
    sun.target.position.set(0, 0, 0);
    const cam = sun.shadow.camera as THREE.OrthographicCamera;
    cam.left = cam.bottom = -size * 0.9;
    cam.right = cam.top = size * 0.9;
    cam.near = 1;
    cam.far = size * 4;
    cam.updateProjectionMatrix();
    controls.maxDistance = Math.max(160, size * 3);

    if (firstBuild) {
      firstBuild = false;
      controls.target.copy(center);
      camera.position.set(size * 0.35, size * 0.75, size * 0.95);
      controls.update();
    }
    dirty = true;
  }

  function flyTo(target: THREE.Vector3, distance: number) {
    const dir = camera.position.clone().sub(controls.target).normalize();
    // Niet te plat: altijd wat van boven kijken.
    if (dir.y < 0.55) {
      dir.y = 0.55;
      dir.normalize();
    }
    flight = { from: controls.target.clone(), to: target.clone(), camFrom: camera.position.clone(), camTo: target.clone().add(dir.multiplyScalar(distance)), start: performance.now() };
  }

  function focus(buildingId: string | null) {
    const place = selectedId ? placeCenters.get(selectedId) : undefined;
    if (place) return flyTo(place, 55);
    const b = buildingId ? buildingCenters.get(buildingId) : undefined;
    if (b) return flyTo(b.at, Math.max(40, b.size * 1.5));
    flyTo(center, size * 1.25);
  }

  return {
    build,
    focus,
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      renderer.domElement.removeEventListener("pointermove", onMove);
      controls.dispose();
      disposeGroup(world);
      renderer.dispose();
      // Geef de WebGL-context meteen vrij: wie vaak van tabblad wisselt, zou anders tegen de grens van de browser lopen.
      renderer.forceContextLoss();
      renderer.domElement.remove();
      labels.domElement.remove();
    },
  };
}
