import type { Polygon } from "geojson";
import type { Drone } from "@/lib/drones";

// Cuadrícula de mapeo (líneas en zigzag) y su CSV para Litchi Mission Hub.
// ponytail: proyección equirectangular local; alcanza para áreas de pocos km, no para regiones.

const R = 6371008.8;
const LITCHI_MAX_WAYPOINTS = 99;
const MIN_SECONDS_BETWEEN_PHOTOS = 2.5;
const MAX_SPEED = 10;

export class GridTooLarge extends Error {}

type Pt = { x: number; y: number };
export type Waypoint = { lat: number; lng: number; heading: number };
export type Grid = { waypoints: Waypoint[]; lines: number; lineSpacing: number; photoDistance: number; speed: number };

export function mappingGrid(poly: Polygon, d: Drone, altitudeM: number, frontPct: number, sidePct: number): Grid {
  const ring = poly.coordinates[0].slice(0, -1);
  const lat0 = ring.reduce((s, c) => s + c[1], 0) / ring.length;
  const lng0 = ring.reduce((s, c) => s + c[0], 0) / ring.length;
  const k = (Math.PI / 180) * R;
  const cos0 = Math.cos((lat0 * Math.PI) / 180);
  const pts: Pt[] = ring.map(([lng, lat]) => ({ x: (lng - lng0) * k * cos0, y: (lat - lat0) * k }));

  // Huella de una foto en el suelo y separaciones según los traslapes.
  const across = (altitudeM * d.sensorW) / d.focal;
  const along = (altitudeM * d.sensorH) / d.focal;
  const lineSpacing = across * (1 - sidePct / 100);
  const photoDistance = along * (1 - frontPct / 100);

  // Orientación: el rectángulo de menor área alineado con algún lado; las líneas van por su lado largo.
  let best = { theta: 0, area: Infinity };
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const theta = Math.atan2(b.y - a.y, b.x - a.x);
    const r = pts.map((p) => rot(p, -theta));
    const area = span(r, "x") * span(r, "y");
    if (area < best.area) best = { theta, area };
  }
  let theta = best.theta;
  if (span(pts.map((p) => rot(p, -theta)), "x") < span(pts.map((p) => rot(p, -theta)), "y")) theta += Math.PI / 2;
  const r = pts.map((p) => rot(p, -theta)); // u = x (a lo largo de las líneas), v = y

  // Líneas centradas que cubren todo el ancho: en la duda, una línea de más.
  const vmin = Math.min(...r.map((p) => p.y)), vmax = Math.max(...r.map((p) => p.y));
  const n = Math.ceil((vmax - vmin) / lineSpacing) + 1;
  const offset = (vmax - vmin - (n - 1) * lineSpacing) / 2;

  const out: Pt[][] = [];
  for (let i = 0; i < n; i++) {
    const v = vmin + offset + i * lineSpacing;
    const xs: number[] = [];
    for (let j = 0; j < r.length; j++) {
      const a = r[j], b = r[(j + 1) % r.length];
      if ((a.y <= v && b.y > v) || (b.y <= v && a.y > v)) xs.push(a.x + ((v - a.y) / (b.y - a.y)) * (b.x - a.x));
    }
    xs.sort((p, q) => p - q);
    const segs: [number, number][] = [];
    for (let j = 0; j + 1 < xs.length; j += 2) segs.push([xs[j] - along / 2, xs[j + 1] + along / 2]);
    if (!segs.length) {
      // Línea fuera del polígono (las de los bordes): se vuela sobre el tramo más cercano para mantener el traslape.
      const near = r.reduce((m, p) => (Math.abs(p.y - v) < Math.abs(m.y - v) ? p : m));
      segs.push([near.x - along / 2, near.x + along / 2]);
    }
    const forward = out.length % 2 === 0;
    const ordered = forward ? segs : segs.map(([s, e]) => [e, s] as [number, number]).reverse();
    out.push(ordered.flatMap(([s, e]) => [{ x: s, y: v }, { x: e, y: v }]));
  }

  const flat = out.flat();
  if (flat.length > LITCHI_MAX_WAYPOINTS) {
    throw new GridTooLarge("El área es muy grande para una misión de Litchi: usa el KML con Dronelink o divide el área");
  }
  const waypoints = flat.map((p, i) => {
    const next = flat[i + 1] ?? p;
    const prev = flat[i - 1] ?? p;
    const dir = next === p ? { x: p.x - prev.x, y: p.y - prev.y } : { x: next.x - p.x, y: next.y - p.y };
    const g = rot(p, theta);
    const gd = rot(dir, theta);
    const heading = ((Math.atan2(gd.x, gd.y) * 180) / Math.PI + 360) % 360; // 0 = norte, horario
    return { lat: lat0 + g.y / k, lng: lng0 + g.x / (k * cos0), heading };
  });
  const speed = Math.max(1, Math.min(MAX_SPEED, Math.round((photoDistance / MIN_SECONDS_BETWEEN_PHOTOS) * 10) / 10));
  return { waypoints, lines: n, lineSpacing, photoDistance, speed };
}

const ACTIONS = Array.from({ length: 15 }, (_, i) => `actiontype${i + 1},actionparam${i + 1}`).join(",");
const HEADER = `latitude,longitude,altitude(m),heading(deg),curvesize(m),rotationdir,gimbalmode,gimbalpitchangle,${ACTIONS},altitudemode,speed(m/s),poi_latitude,poi_longitude,poi_altitude(m),poi_altitudemode,photo_timeinterval,photo_distinterval`;
const NO_ACTIONS = Array.from({ length: 15 }, () => "-1,0").join(",");

/** CSV de Litchi Mission Hub: altura relativa al despegue, cámara al nadir, foto cada `photoDistance` metros. */
export function litchiCsv(g: Grid, altitudeM: number): string {
  const rows = g.waypoints.map(
    (w) =>
      `${w.lat.toFixed(8)},${w.lng.toFixed(8)},${altitudeM},${w.heading.toFixed(1)},0,0,2,-90,${NO_ACTIONS},0,${g.speed},0,0,0,0,-1,${g.photoDistance.toFixed(1)}`,
  );
  return [HEADER, ...rows].join("\n") + "\n";
}

const rot = (p: Pt, a: number): Pt => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) });
const span = (ps: Pt[], c: "x" | "y") => Math.max(...ps.map((p) => p[c])) - Math.min(...ps.map((p) => p[c]));
