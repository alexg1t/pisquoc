import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/supabase/server";

export type EventType =
  | "donation" | "take" | "delivery" | "approval" | "auto_approval" | "rejection" | "expiry"
  | "refund" | "reassignment" | "excess_refund" | "withdrawal_simulated";

export type Instruction =
  | "deposit" | "take" | "submit_delivery" | "approve" | "crank_auto_approve" | "reject"
  | "crank_expire" | "refund" | "reassign" | "excess_transfer";

export type MissionEvent = {
  id: string;
  mission_id: string;
  type: EventType;
  instruction: Instruction | null;
  actor_id: string | null;
  amount_usdc: string | null;
  related_event_id: string | null;
  payload: Record<string, unknown>;
  idempotency_key: string;
  status: "pending" | "sending" | "confirmed" | "failed" | "offchain";
  tx_signature: string | null;
  attempts: number;
  last_error: string | null;
  sending_at: string | null;
  created_at: string;
};

// Claves de idempotencia (data-model.md, mission_events.idempotency_key)
export const keys = {
  donation: (paymentSig: string) => `donation:${paymentSig}`,
  donationSim: (intentId: string) => `donation:sim:${intentId}`,
  take: (missionId: string, n: number) => `take:${missionId}:${n}`,
  delivery: (deliveryId: string) => `delivery:${deliveryId}`,
  approval: (deliveryId: string) => `approval:${deliveryId}`,
  rejection: (deliveryId: string) => `rejection:${deliveryId}`,
  expiry: (missionId: string, from: string, deadline: string) => `expiry:${missionId}:${from}:${deadline}`,
  settle: (donationEventId: string) => `settle:${donationEventId}`,
  excess: (ref: string) => `excess:${ref}`,
  withdrawal: () => `withdrawal:${randomUUID()}`,
};

export type NewEvent = {
  mission_id: string;
  type: EventType;
  instruction?: Instruction | null;
  actor_id?: string | null;
  amount_usdc?: bigint | string | null;
  related_event_id?: string | null;
  payload?: Record<string, unknown>;
  idempotency_key: string;
  status?: MissionEvent["status"];
  tx_signature?: string | null;
  id?: string;
};

/**
 * Inserta el evento si su clave no existe (ON CONFLICT DO NOTHING) y devuelve el que quedó:
 * `created = false` significa que ya existía (otra petición ganó, o es un reintento).
 */
export async function createEvent(e: NewEvent): Promise<{ event: MissionEvent; created: boolean }> {
  const row = {
    ...e,
    amount_usdc: e.amount_usdc == null ? null : e.amount_usdc.toString(),
    payload: e.payload ?? {},
    status: e.status ?? (e.instruction ? "pending" : "offchain"),
  };
  const { data, error } = await db()
    .from("mission_events")
    .upsert(row, { onConflict: "idempotency_key", ignoreDuplicates: true })
    .select("*");
  if (error) throw error;
  if (data && data.length) return { event: data[0] as MissionEvent, created: true };
  const { data: existing, error: e2 } = await db()
    .from("mission_events")
    .select("*")
    .eq("idempotency_key", e.idempotency_key)
    .single();
  if (e2) throw e2;
  return { event: existing as MissionEvent, created: false };
}
