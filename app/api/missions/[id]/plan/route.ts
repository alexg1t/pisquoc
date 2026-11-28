import { ApiError, route } from "@/lib/api/http";
import { droneById } from "@/lib/drones";
import { GridTooLarge, litchiCsv, mappingGrid } from "@/lib/geo/grid";
import { polygonToKml } from "@/lib/geo/kml";
import { loadMission } from "@/lib/missions/service";

/**
 * Plan de vuelo de una misión de mapeo según la app del dron:
 * - `kml` (por defecto): el polígono, para DJI Pilot 2, Dronelink o a mano.
 * - `litchi`: la cuadrícula calculada con la cámara del Air 2S, para Litchi Mission Hub.
 */
export const GET = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const m = await loadMission((await params).id);
  if (m.type !== "mapping") throw new ApiError(400, "NOT_MAPPING", "Solo las misiones de mapeo tienen plan de vuelo");
  const name = `pisquoc-${m.id.slice(0, 8)}`;

  if (new URL(req.url).searchParams.get("format") === "litchi") {
    const air2s = droneById("air2s")!;
    let csv: string;
    try {
      csv = litchiCsv(mappingGrid(m.area, air2s, m.altitude_m!, m.overlap_front_pct!, m.overlap_side_pct!), m.altitude_m!);
    } catch (e) {
      if (e instanceof GridTooLarge) throw new ApiError(422, "GRID_TOO_LARGE", e.message);
      throw e;
    }
    return new Response(csv, {
      headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}-litchi.csv"` },
    });
  }

  return new Response(polygonToKml(m.title, m.area, m.altitude_m), {
    headers: { "content-type": "application/vnd.google-earth.kml+xml", "content-disposition": `attachment; filename="${name}.kml"` },
  });
});
