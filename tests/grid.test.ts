import { describe, expect, it } from "vitest";
import { droneById, gsdCm } from "@/lib/drones";
import { GridTooLarge, litchiCsv, mappingGrid } from "@/lib/geo/grid";

// Rectángulo de unos 600 m (este-oeste) por 300 m (norte-sur) cerca de Lima.
const lat0 = -12, lng0 = -77;
const mLat = 1 / 111195;
const mLng = mLat / Math.cos((lat0 * Math.PI) / 180);
const rect = (wM: number, hM: number) => ({
  type: "Polygon" as const,
  coordinates: [[
    [lng0, lat0], [lng0 + wM * mLng, lat0], [lng0 + wM * mLng, lat0 + hM * mLat], [lng0, lat0 + hM * mLat], [lng0, lat0],
  ]],
});
const air2s = droneById("air2s")!;

describe("mappingGrid", () => {
  const g = mappingGrid(rect(600, 300), air2s, 80, 75, 65);

  it("separa las líneas según la cámara y el traslape lateral", () => {
    const across = (80 * 13.2) / 8.4;
    expect(g.lineSpacing).toBeCloseTo(across * 0.35, 5);
    expect(g.lines).toBe(Math.ceil(300 / g.lineSpacing) + 1);
    expect(g.waypoints).toHaveLength(g.lines * 2);
  });

  it("vuela por el lado largo y en zigzag", () => {
    const h = g.waypoints.map((w) => Math.round(w.heading));
    expect([90, 270]).toContain(h[0]);
    expect(h[2]).toBe((h[0] + 180) % 360); // la segunda línea va al revés
  });

  it("no se aleja más de media huella del área", () => {
    const along = (80 * 8.8) / 8.4, across = (80 * 13.2) / 8.4;
    for (const w of g.waypoints) {
      expect((w.lng - lng0) / mLng).toBeGreaterThanOrEqual(-along / 2 - 1);
      expect((w.lng - lng0) / mLng).toBeLessThanOrEqual(600 + along / 2 + 1);
      expect((w.lat - lat0) / mLat).toBeGreaterThanOrEqual(-across / 2);
      expect((w.lat - lat0) / mLat).toBeLessThanOrEqual(300 + across / 2);
    }
  });

  it("arma el CSV de Litchi con foto por distancia y cámara al nadir", () => {
    const csv = litchiCsv(g, 80).trim().split("\n");
    expect(csv[0].startsWith("latitude,longitude,altitude(m),heading(deg)")).toBe(true);
    expect(csv[0].endsWith("photo_timeinterval,photo_distinterval")).toBe(true);
    expect(csv).toHaveLength(g.waypoints.length + 1);
    const row = csv[1].split(",");
    expect(row).toHaveLength(csv[0].split(",").length);
    expect(row[2]).toBe("80");
    expect(row[7]).toBe("-90");
    expect(Number(row.at(-1))).toBeCloseTo(g.photoDistance, 1);
  });

  it("rechaza áreas que pasan los 99 waypoints de Litchi", () => {
    expect(() => mappingGrid(rect(3000, 3000), air2s, 40, 80, 80)).toThrow(GridTooLarge);
  });
});

describe("gsdCm", () => {
  it("da unos 2,3 cm/px para el Air 2S a 80 m", () => {
    expect(gsdCm(air2s, 80)).toBeCloseTo(2.3, 1);
  });
});
