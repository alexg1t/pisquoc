import area from "@turf/area";
import type { Polygon } from "geojson";

// bbox aproximado de Perú (lng/lat)
const PERU = { west: -81.5, east: -68.5, south: -18.5, north: 0.2 };
export const inPeru = (lng: number, lat: number) => lng >= PERU.west && lng <= PERU.east && lat >= PERU.south && lat <= PERU.north;

export function validatePolygon(p: unknown): Polygon {
  const poly = p as Polygon;
  if (poly?.type !== "Polygon" || !Array.isArray(poly.coordinates?.[0])) {
    throw new Error("El área debe ser un polígono");
  }
  const ring = poly.coordinates[0];
  if (ring.length < 4 || ring.length > 200) throw new Error("El polígono debe tener entre 3 y 199 vértices");
  const [f, l] = [ring[0], ring[ring.length - 1]];
  if (f[0] !== l[0] || f[1] !== l[1]) throw new Error("El polígono debe estar cerrado");
  for (const [lng, lat] of ring) {
    if (!inPeru(lng, lat)) {
      throw new Error("El área debe estar dentro de Perú");
    }
  }
  return poly;
}

export function hectares(poly: Polygon): number {
  return Math.round((area(poly) / 10_000) * 100) / 100;
}

export function bbox(poly: Polygon) {
  const ring = poly.coordinates[0];
  const lngs = ring.map((c) => c[0]);
  const lats = ring.map((c) => c[1]);
  return { west: Math.min(...lngs), east: Math.max(...lngs), south: Math.min(...lats), north: Math.max(...lats) };
}

/** Cuadrado de ~`ha` hectáreas centrado en un punto (para "Crear misión aquí"). */
export function squareAround(lat: number, lng: number, ha = 50): Polygon {
  const side = Math.sqrt(ha * 10_000); // metros
  const dLat = side / 2 / 111_320;
  const dLng = side / 2 / (111_320 * Math.cos((lat * Math.PI) / 180));
  const r = (n: number) => Math.round(n * 1e6) / 1e6;
  const ring = [
    [r(lng - dLng), r(lat - dLat)],
    [r(lng + dLng), r(lat - dLat)],
    [r(lng + dLng), r(lat + dLat)],
    [r(lng - dLng), r(lat + dLat)],
    [r(lng - dLng), r(lat - dLat)],
  ];
  return { type: "Polygon", coordinates: [ring] };
}
