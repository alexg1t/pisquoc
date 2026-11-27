import { ApiError, route } from "@/lib/api/http";
import { loadMission } from "@/lib/missions/service";
import { polygonToKml } from "@/lib/geo/kml";

export const GET = route(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const m = await loadMission((await params).id);
  if (m.type !== "mapping") throw new ApiError(400, "NOT_MAPPING", "Solo las misiones de mapeo tienen KML");
  return new Response(polygonToKml(m.title, m.area, m.altitude_m), {
    headers: {
      "content-type": "application/vnd.google-earth.kml+xml",
      "content-disposition": `attachment; filename="pisquoc-${m.id.slice(0, 8)}.kml"`,
    },
  });
});
