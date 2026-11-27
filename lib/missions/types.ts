// Tipos de lectura pública (cliente). Montos en string de unidades base.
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
  created_at: string;
};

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

export function activeDeadline(m: Mission): { label: string; at: string } | null {
  switch (m.status) {
    case "funding":
      return m.funding_deadline ? { label: "Cierre de la recaudación", at: m.funding_deadline } : null;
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
