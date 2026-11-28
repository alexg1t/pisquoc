import "server-only";
import Firecrawl from "@mendable/firecrawl-js";
import { z } from "zod";
import { env } from "@/lib/env";

// Fuentes oficiales de Perú (research R6). Verificar las URLs vigentes antes de la demo.
export const SOURCES = [
  { source: "senamhi", url: "https://www.senamhi.gob.pe/?p=aviso-meteorologico" },
  { source: "indeci", url: "https://portal.indeci.gob.pe/emergencias/" },
  { source: "cenepred", url: "https://sigrid.cenepred.gob.pe/sigridv3/" },
] as const;

export const AlertSchema = z.object({
  alerts: z
    .array(
      z.object({
        hazard: z.string().describe("Tipo de peligro, por ejemplo 'lluvias intensas', 'huaico', 'helada'"),
        timing: z.enum(["forecast", "occurred"]).describe("forecast si es un aviso a futuro; occurred si ya ocurrió"),
        department: z.string().nullable().describe("Departamento de Perú (por ejemplo 'Áncash'), no el nombre de la entidad"),
        province: z.string().nullable(),
        district: z.string().nullable(),
        issued_at: z.string().nullable().describe("Fecha del aviso en ISO 8601 si aparece"),
        url: z.string().nullable().describe("Enlace al aviso específico, si existe"),
      }),
    ),
});

export type ExtractedAlert = z.infer<typeof AlertSchema>["alerts"][number];

export async function fetchAlerts(url: string): Promise<ExtractedAlert[]> {
  const fc = new Firecrawl({ apiKey: env("FIRECRAWL_API_KEY") });
  const doc = await fc.scrape(url, {
    formats: [
      {
        type: "json",
        schema: AlertSchema,
        prompt:
          "Extrae los avisos o emergencias vigentes en Perú publicados en esta página (máximo 20, los más recientes). department es el departamento de Perú afectado y province su provincia. Usa solo lo que aparece en la página; no inventes zonas ni fechas.",
      },
    ],
  });
  const parsed = AlertSchema.safeParse(doc.json);
  if (!parsed.success) return [];
  const cutoff = Date.now() - 90 * 86_400_000; // solo avisos vigentes
  return parsed.data.alerts.filter((a) => !a.issued_at || Number.isNaN(Date.parse(a.issued_at)) || Date.parse(a.issued_at) >= cutoff).slice(0, 20);
}
