import { env } from "@/lib/env";
import { ApiError, json, route } from "@/lib/api/http";
import { db } from "@/lib/supabase/server";
import { fetchAlerts, SOURCES } from "@/lib/firecrawl/alerts";
import { refreshClimateStatus } from "@/lib/firecrawl/enfen";
import { locate } from "@/lib/geo/ubigeo";

export const maxDuration = 120;

/** pg_cron → cada hora. Si una fuente falla se conservan las alertas anteriores (FR-032). */
export const POST = route(async (req: Request) => {
  if (req.headers.get("x-cron-secret") !== env("CRON_SECRET")) throw new ApiError(401, "UNAUTHORIZED", "No autorizado");
  const report: Record<string, number | string> = {};
  for (const s of SOURCES) {
    try {
      const alerts = await fetchAlerts(s.url);
      const rows = alerts.map((a) => {
        const place = locate(a.department, a.province);
        return {
          source: s.source,
          hazard: a.hazard.slice(0, 200),
          timing: a.timing,
          department: a.department,
          province: a.province,
          district: a.district,
          ubigeo: place?.ubigeo ?? null,
          lat: place?.lat ?? null,
          lng: place?.lng ?? null,
          issued_at: a.issued_at && !Number.isNaN(Date.parse(a.issued_at)) ? a.issued_at : null,
          fetched_at: new Date().toISOString(),
          url: a.url?.startsWith("http") ? a.url : s.url,
          raw: a,
        };
      });
      if (rows.length) {
        const { error } = await db().from("alerts").upsert(rows, { onConflict: "source,url,hazard,ubigeo" });
        if (error) throw error;
      }
      report[s.source] = rows.length;
    } catch (e) {
      report[s.source] = `error: ${(e as Error).message}`.slice(0, 200);
    }
  }
  // Estado de El Niño (ENFEN) para la franja de la portada; como máximo cada 6 h.
  try {
    report.enfen = await refreshClimateStatus();
  } catch (e) {
    report.enfen = `error: ${(e as Error).message}`.slice(0, 200);
  }
  return json({ report });
});
