import "server-only";
import Firecrawl from "@mendable/firecrawl-js";
import { z } from "zod";
import { env } from "@/lib/env";
import { db } from "@/lib/supabase/server";

// Estado oficial de El Niño según el último comunicado del ENFEN (docs/superpowers/specs/2026-11-28-landing-el-nino-design.md).
// enfen.imarpe.gob.pe responde 403 a clientes HTTP comunes; Firecrawl sí la lee.

const LIST_URL = "https://enfen.imarpe.gob.pe/comunicados/";
const EVERY_MS = 6 * 3600_000; // los comunicados salen cada dos semanas: no hace falta más seguido

const CommuniqueSchema = z.object({
  number: z.string().describe("Número del comunicado, por ejemplo '20-2026'"),
  issued_on: z.string().describe("Fecha de emisión en ISO 8601 (YYYY-MM-DD)"),
  status: z.string().describe("Estado del sistema de alerta tal cual aparece, por ejemplo 'Alerta de El Niño Costero'"),
  summary_es: z.string().describe("Resumen de 1 o 2 frases en español: magnitud, hasta cuándo y qué lluvias se esperan"),
  summary_en: z.string().describe("The same summary in English"),
  next_on: z.string().nullable().describe("Fecha del próximo comunicado en ISO 8601, si aparece"),
});

const isoDate = (s: string | null | undefined) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) && !Number.isNaN(Date.parse(s)) ? s.slice(0, 10) : null);

/**
 * Revisa el ENFEN como máximo cada 6 h. Lee la lista (barato) y solo abre el PDF si el comunicado es nuevo.
 * Devuelve qué hizo, para el informe del cron. Si algo falla, el último comunicado guardado sigue vigente.
 */
export async function refreshClimateStatus(): Promise<string> {
  const { data: last } = await db().from("climate_status").select("number,checked_at").order("issued_on", { ascending: false }).limit(1).maybeSingle().throwOnError();
  if (last && Date.now() - Date.parse(last.checked_at) < EVERY_MS) return "skipped (checked < 6 h ago)";

  const fc = new Firecrawl({ apiKey: env("FIRECRAWL_API_KEY") });
  const list = await fc.scrape(LIST_URL, { formats: ["links"] });
  const pdf = (list.links ?? []).find((l) => /\/download\/comunicado-oficial-enfen-n-(\d+-\d{4})/i.test(l));
  const number = pdf?.match(/comunicado-oficial-enfen-n-(\d+-\d{4})/i)?.[1];
  if (!pdf || !number) throw new Error("No se encontró el último comunicado en la lista del ENFEN");

  const now = new Date().toISOString();
  const { data: known } = await db().from("climate_status").select("number").eq("number", number).maybeSingle().throwOnError();
  if (known) {
    await db().from("climate_status").update({ checked_at: now }).eq("number", number).throwOnError();
    return `unchanged (${number})`;
  }

  const doc = await fc.scrape(pdf, {
    formats: [{ type: "json", schema: CommuniqueSchema, prompt: "Extrae el estado del sistema de alerta del ENFEN de este comunicado oficial. Usa solo lo que dice el documento." }],
  });
  const c = CommuniqueSchema.safeParse(doc.json);
  const issued = c.success ? isoDate(c.data.issued_on) : null;
  if (!c.success || !issued || !c.data.status.trim()) throw new Error(`No se pudo leer el comunicado ${number}`);

  await db()
    .from("climate_status")
    .upsert({
      number,
      issued_on: issued,
      status: c.data.status.trim().slice(0, 120),
      summary_es: c.data.summary_es.trim().slice(0, 600),
      summary_en: c.data.summary_en.trim().slice(0, 600),
      next_on: isoDate(c.data.next_on),
      url: LIST_URL, // el enlace de descarga lleva un parámetro que caduca: se enlaza la lista oficial
      checked_at: now,
    })
    .throwOnError();
  return `new (${number})`;
}
