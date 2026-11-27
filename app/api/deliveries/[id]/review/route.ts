import { z } from "zod";
import { ApiError, json, parseBody, route, ser } from "@/lib/api/http";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/server";
import { loadMission, payoutFor } from "@/lib/missions/service";
import { createEvent, keys } from "@/lib/ledger/events";
import { processPending } from "@/lib/ledger/processor";

export const maxDuration = 60;

const Body = z.object({ decision: z.enum(["approve", "reject"]), reason: z.string().trim().max(1000).optional() });

export const POST = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(req);
  const deliveryId = (await params).id;
  const b = await parseBody(req, Body);
  const { data: d } = await db().from("deliveries").select("*").eq("id", deliveryId).maybeSingle().throwOnError();
  if (!d) throw new ApiError(404, "NOT_FOUND", "Entrega no encontrada");
  const m = await loadMission(d.mission_id);
  if (m.creator_id !== user.id) throw new ApiError(403, "NOT_CREATOR", "Solo quien creó la misión revisa la entrega");
  if (d.review_status !== "pending" || !["in_review", "in_review_ortho"].includes(m.status)) {
    throw new ApiError(409, "NOT_REVIEWABLE", "Esta entrega ya no está en revisión");
  }
  const { data: pilot } = await db().from("profiles").select("solana_address").eq("id", m.pilot_id).single().throwOnError();

  let eventId: string;
  if (b.decision === "approve") {
    const { data: delivEvent } = await db().from("mission_events").select("id").eq("idempotency_key", keys.delivery(d.id)).maybeSingle().throwOnError();
    const { event } = await createEvent({
      mission_id: m.id,
      type: "approval",
      instruction: "approve",
      actor_id: user.id,
      amount_usdc: payoutFor(m),
      related_event_id: delivEvent?.id ?? null,
      payload: { pilot: pilot!.solana_address, delivery_id: d.id, part: m.current_part },
      idempotency_key: keys.approval(d.id),
    });
    eventId = event.id;
  } else {
    if (!b.reason) throw new ApiError(400, "REASON_REQUIRED", "Indica el motivo del rechazo");
    const { event } = await createEvent({
      mission_id: m.id,
      type: "rejection",
      instruction: "reject",
      actor_id: user.id,
      payload: { reason: b.reason, delivery_id: d.id, part: m.current_part },
      idempotency_key: keys.rejection(d.id),
    });
    eventId = event.id;
  }
  await processPending([eventId]);
  const { data } = await db().from("mission_events").select("*").eq("id", eventId).single().throwOnError();
  return json(ser({ event: data }));
});
