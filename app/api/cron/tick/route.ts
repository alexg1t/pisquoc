import { db } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import { json, route, ApiError } from "@/lib/api/http";
import { syncMissions } from "@/lib/solana/sync";
import { processPending } from "@/lib/ledger/processor";
import { createEvent, keys } from "@/lib/ledger/events";

export const maxDuration = 60;

const ACTIVE = ["funding", "available", "in_flight", "in_review", "processing_ortho", "in_review_ortho"];

/** pg_cron → cada minuto: sincroniza, encola los cranks vencidos y procesa el outbox. */
export const POST = route(async (req: Request) => {
  if (req.headers.get("x-cron-secret") !== env("CRON_SECRET")) throw new ApiError(401, "UNAUTHORIZED", "No autorizado");

  const { data: active, error: e1 } = await db().from("missions").select("id").in("status", ACTIVE).limit(200);
  if (e1) throw e1;
  await syncMissions((active ?? []).map((m) => m.id));

  const now = new Date().toISOString();
  const { data: due, error: e2 } = await db()
    .from("missions")
    .select("id,status,funding_deadline,flight_deadline,ortho_deadline,review_deadline,funded_usdc,goal_usdc,pilot_id,profiles:pilot_id(solana_address)")
    .in("status", ACTIVE);
  if (e2) throw e2;

  let queued = 0;
  for (const m of due ?? []) {
    const pilot = (m.profiles as unknown as { solana_address?: string } | null)?.solana_address;
    const expire =
      (m.status === "funding" && m.funding_deadline && m.funding_deadline <= now && BigInt(m.funded_usdc) < BigInt(m.goal_usdc)) ||
      (m.status === "in_flight" && m.flight_deadline && m.flight_deadline <= now) ||
      (m.status === "processing_ortho" && m.ortho_deadline && m.ortho_deadline <= now);
    if (expire) {
      const deadline = m.status === "funding" ? m.funding_deadline : m.status === "in_flight" ? m.flight_deadline : m.ortho_deadline;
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

  const processed = await processPending();
  return json({ synced: active?.length ?? 0, queued, processed });
});
