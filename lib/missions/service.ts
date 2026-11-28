import "server-only";
import { db } from "@/lib/supabase/server";
import { ApiError } from "@/lib/api/http";

export type MissionRow = {
  id: string;
  onchain_address: string;
  vault_address: string;
  creator_id: string;
  type: "quick_report" | "mapping";
  title: string;
  description: string;
  area: GeoJSON.Polygon;
  hectares: number;
  altitude_m: number | null;
  overlap_front_pct: number | null;
  overlap_side_pct: number | null;
  goal_usdc: string;
  requires_license: boolean;
  allowed_drones: string[] | null;
  pilot_drone: string | null;
  demo: boolean;
  status: string;
  pilot_id: string | null;
  current_part: "single" | "raw" | "ortho" | null;
  funded_usdc: string;
  paid_usdc: string;
  refunded_usdc: string;
  flight_deadline: string | null;
  ortho_deadline: string | null;
  review_deadline: string | null;
  funding_deadline: string | null;
  take_deadline: string | null;
  failed_at: string | null;
};

export async function loadMission(id: string): Promise<MissionRow> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ApiError(400, "BAD_ID", "Id inválido");
  const { data } = await db().from("missions").select("*").eq("id", id).maybeSingle().throwOnError();
  if (!data) throw new ApiError(404, "NOT_FOUND", "Misión no encontrada");
  return data as MissionRow;
}


/** Haversine en km (para reasignar a misiones de la misma zona). */
export function distanceKm(a: GeoJSON.Polygon, b: GeoJSON.Polygon): number {
  const c = (p: GeoJSON.Polygon) => {
    const r = p.coordinates[0];
    return [r.reduce((s, x) => s + x[0], 0) / r.length, r.reduce((s, x) => s + x[1], 0) / r.length];
  };
  const [lng1, lat1] = c(a);
  const [lng2, lat2] = c(b);
  const rad = Math.PI / 180;
  const h =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Monto del pago según la parte (igual que pay_pilot en el programa). */
export function payoutFor(m: MissionRow): bigint {
  const funded = BigInt(m.funded_usdc);
  return m.current_part === "raw" ? funded / 2n : funded - BigInt(m.paid_usdc);
}

/** share = amount × (funded − paid) / funded (igual que proportional_share en el programa). */
export function proportionalShare(amount: bigint, m: Pick<MissionRow, "funded_usdc" | "paid_usdc">): bigint {
  const funded = BigInt(m.funded_usdc);
  return funded === 0n ? 0n : (amount * (funded - BigInt(m.paid_usdc))) / funded;
}
