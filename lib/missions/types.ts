import type { Key } from "@/lib/i18n/en";
// Tipos de lectura pública (cliente). Montos en string de unidades base.
export type TakeoffPoint = { lat: number; lng: number; note?: string };
export const MAX_TAKEOFF_POINTS = 3;
export const directionsUrl = (p: TakeoffPoint) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
export type Mission = {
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
  /** null = cualquier dron. Ids de lib/drones.ts. */
  allowed_drones: string[] | null;
  pilot_drone: string | null;
  /** Sugerencias del creador; el piloto decide desde dónde despega. */
  takeoff_points: TakeoffPoint[];
  demo: boolean;
  alert_id: string | null;
  status: string;
  pilot_id: string | null;
  current_part: "single" | "raw" | "ortho" | null;
  reject_count: number;
  funded_usdc: string;
  paid_usdc: string;
  refunded_usdc: string;
  funding_deadline: string | null;
  flight_deadline: string | null;
  ortho_deadline: string | null;
  review_deadline: string | null;
  take_deadline: string | null;
  failed_at: string | null;
  created_at: string;
};

/** Estados en que la misión acepta bonos (igual que `bonus_open` en el programa). */
export const BONUS_OPEN = ["available", "in_flight", "in_review", "processing_ortho", "in_review_ortho"];

/** goal_usdc es el pago base; lo que pase de ahí es bono para el piloto. */
export const baseOf = (m: Pick<Mission, "goal_usdc" | "funded_usdc">) =>
  BigInt(m.funded_usdc) < BigInt(m.goal_usdc) ? BigInt(m.funded_usdc) : BigInt(m.goal_usdc);
export const bonusOf = (m: Pick<Mission, "goal_usdc" | "funded_usdc">) => {
  const extra = BigInt(m.funded_usdc) - BigInt(m.goal_usdc);
  return extra > 0n ? extra : 0n;
};

/** La misión falló sin que el creador pagara: no se muestra en el mapa ni en las listas públicas. */
export const neverFunded = (m: Pick<Mission, "status" | "funded_usdc">) => m.status === "funding_failed" && BigInt(m.funded_usdc) === 0n;

export type MissionEvent = {
  id: string;
  mission_id: string;
  type: string;
  actor_id: string | null;
  amount_usdc: string | null;
  payload: Record<string, unknown>;
  status: string;
  tx_signature: string | null;
  created_at: string;
  last_error: string | null;
};

export type Delivery = {
  id: string;
  mission_id: string;
  pilot_id: string;
  part: "single" | "raw" | "ortho";
  attempt: number;
  note: string;
  manifest_sha256: string;
  ortho_bounds: { north: number; south: number; east: number; west: number } | null;
  ortho_captured_on: string | null;
  review_status: string;
  reject_reason: string | null;
  submitted_at: string;
  delivery_files?: { id: string; kind: string; storage_path: string; mime: string; size_bytes: number; sha256: string }[];
};

export type Alert = {
  id: string;
  source: string;
  hazard: string;
  timing: "forecast" | "occurred";
  department: string | null;
  province: string | null;
  lat: number | null;
  lng: number | null;
  issued_at: string | null;
  fetched_at: string;
  url: string;
};

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
export const explorerAddress = (a: string) => `https://explorer.solana.com/address/${a}?cluster=devnet`;

export function activeDeadline(m: Mission): { label: Key; at: string } | null {
  switch (m.status) {
    case "funding":
      return m.funding_deadline ? { label: "Plazo para el pago del creador", at: m.funding_deadline } : null;
    case "available":
      return m.take_deadline ? { label: "Plazo para tomarla", at: m.take_deadline } : null;
    case "in_flight":
      return m.flight_deadline ? { label: "Plazo de entrega", at: m.flight_deadline } : null;
    case "processing_ortho":
      return m.ortho_deadline ? { label: "Plazo del ortomosaico", at: m.ortho_deadline } : null;
    case "in_review":
    case "in_review_ortho":
      return m.review_deadline ? { label: "Aprobación automática", at: m.review_deadline } : null;
    default:
      return null;
  }
}

export const publicFileUrl = (path: string) =>
  `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/deliveries/${path}`;
