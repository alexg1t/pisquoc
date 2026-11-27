import { db } from "@/lib/supabase/server";
import { demoDurations, env } from "@/lib/env";
import { json, route, ApiError } from "@/lib/api/http";
import { syncMissions } from "@/lib/solana/sync";
import { processPending } from "@/lib/ledger/processor";
import { createEvent, keys } from "@/lib/ledger/events";
import { CLAIM_SECS, dueRefunds } from "@/lib/ledger/refunds";
import { proportionalShare } from "@/lib/missions/service";

export const maxDuration = 60;

const ACTIVE = ["funding", "available", "in_flight", "in_review", "processing_ortho", "in_review_ortho"];

/** pg_cron → cada minuto: sincroniza, encola los cranks vencidos y las devoluciones, y procesa el outbox. */
export const POST = route(async (req: Request) => {
  if (req.headers.get("x-cron-secret") !== env("CRON_SECRET")) throw new ApiError(401, "UNAUTHORIZED", "No autorizado");

  const { data: active, error: e1 } = await db().from("missions").select("id").in("status", ACTIVE).limit(200);
  if (e1) throw e1;
  await syncMissions((active ?? []).map((m) => m.id));

  const now = new Date().toISOString();
  const { data: due, error: e2 } = await db()
    .from("missions")
    .select("id,status,funding_deadline,take_deadline,flight_deadline,ortho_deadline,review_deadline,funded_usdc,goal_usdc,pilot_id,profiles:pilot_id(solana_address)")
    .in("status", ACTIVE);
  if (e2) throw e2;

  let queued = 0;
  for (const m of due ?? []) {
    const pilot = (m.profiles as unknown as { solana_address?: string } | null)?.solana_address;
    const expire =
      (m.status === "funding" && m.funding_deadline && m.funding_deadline <= now && BigInt(m.funded_usdc) < BigInt(m.goal_usdc)) ||
      (m.status === "available" && m.take_deadline && m.take_deadline <= now) ||
      (m.status === "in_flight" && m.flight_deadline && m.flight_deadline <= now) ||
      (m.status === "processing_ortho" && m.ortho_deadline && m.ortho_deadline <= now);
    if (expire) {
      const deadline = { funding: m.funding_deadline, available: m.take_deadline, in_flight: m.flight_deadline }[
        m.status as "funding" | "available" | "in_flight"
      ] ?? m.ortho_deadline;
      await createEvent({
        mission_id: m.id,
        type: "expiry",
        instruction: "crank_expire",
        idempotency_key: keys.expiry(m.id, m.status, deadline!),
        payload: { expired_from: m.status, pilot_id: m.status === "in_flight" ? m.pilot_id : null },
      });
      queued++;
    }
    if ((m.status === "in_review" || m.status === "in_review_ortho") && m.review_deadline && m.review_deadline <= now && pilot) {
      const { data: d } = await db()
        .from("deliveries")
        .select("id")
        .eq("mission_id", m.id)
        .eq("review_status", "pending")
        .order("submitted_at", { ascending: false })
        .limit(1)
        .maybeSingle().throwOnError();
      if (d) {
        await createEvent({
          mission_id: m.id,
          type: "auto_approval",
          instruction: "crank_auto_approve",
          idempotency_key: keys.approval(d.id),
          payload: { pilot, delivery_id: d.id },
        });
        queued++;
      }
    }
  }

  queued += await queueAutoRefunds();

  const processed = await processPending();
  return json({ synced: active?.length ?? 0, queued, processed });
});

/**
 * Nada queda en la bóveda de una misión fallida: al creador se le devuelve de inmediato y a cada
 * donante cuando termina su ventana para reasignar (lib/ledger/refunds.ts).
 * ponytail: recorre todas las misiones fallidas en cada tick; marcar las ya liquidadas si crecen.
 */
async function queueAutoRefunds(): Promise<number> {
  const { data: failed } = await db()
    .from("missions")
    .select("id,creator_id,failed_at,demo,funded_usdc,paid_usdc,refunded_usdc")
    .in("status", ["funding_failed", "partial"])
    .not("failed_at", "is", null)
    .throwOnError();
  let queued = 0;
  for (const m of failed ?? []) {
    if (BigInt(m.funded_usdc) - BigInt(m.paid_usdc) - BigInt(m.refunded_usdc) <= 0n) continue;
    const [{ data: donations }, { data: settles }] = await Promise.all([
      db().from("mission_events").select("id,actor_id,amount_usdc,payload").eq("mission_id", m.id).eq("type", "donation").eq("status", "confirmed").throwOnError(),
      db().from("mission_events").select("related_event_id").eq("mission_id", m.id).in("type", ["refund", "reassignment"]).throwOnError(),
    ]);
    const settled = new Set((settles ?? []).map((s) => s.related_event_id as string));
    const claimMs = (m.demo ? demoDurations().claim : CLAIM_SECS) * 1000;
    for (const id of dueRefunds(m, donations ?? [], settled, Date.now(), claimMs)) {
      const d = donations!.find((x) => x.id === id)!;
      await createEvent({
        mission_id: m.id,
        type: "refund",
        instruction: "refund",
        amount_usdc: proportionalShare(BigInt(d.amount_usdc), m),
        related_event_id: d.id,
        payload: { donation_event_id: d.id, donor: String(d.payload.donor), auto: true },
        idempotency_key: keys.settle(d.id), // misma clave que la elección del donante: nunca dos reembolsos
      });
      queued++;
    }
  }
  return queued;
}
