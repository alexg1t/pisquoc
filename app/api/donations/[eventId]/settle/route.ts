import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApiError, json, parseBody, route, ser } from "@/lib/api/http";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/server";
import { distanceKm, loadMission, proportionalShare } from "@/lib/missions/service";
import { BONUS_OPEN } from "@/lib/missions/types";
import { createEvent, keys } from "@/lib/ledger/events";
import { processPending } from "@/lib/ledger/processor";

export const maxDuration = 60;

const Body = z.object({ choice: z.enum(["refund", "reassign"]), targetMissionId: z.string().uuid().optional() });

export const POST = route(async (req: Request, { params }: { params: Promise<{ eventId: string }> }) => {
  const user = await requireUser(req);
  const b = await parseBody(req, Body);
  const { data: donation } = await db().from("mission_events").select("*").eq("id", (await params).eventId).maybeSingle().throwOnError();
  if (!donation || donation.type !== "donation" || donation.status !== "confirmed") throw new ApiError(404, "NOT_FOUND", "Donación no encontrada");
  if (donation.actor_id !== user.id) throw new ApiError(403, "NOT_DONOR", "Solo el donante decide");
  const m = await loadMission(donation.mission_id);
  if (!["funding_failed", "partial"].includes(m.status)) throw new ApiError(409, "NOT_SETTLEABLE", "Esta misión no tiene fondos retenidos para devolver");
  const share = proportionalShare(BigInt(donation.amount_usdc), m);
  const donor = String(donation.payload.donor);

  let event;
  if (b.choice === "refund") {
    ({ event } = await createEvent({
      mission_id: m.id,
      type: "refund",
      instruction: "refund",
      actor_id: user.id,
      amount_usdc: share,
      related_event_id: donation.id,
      payload: { donation_event_id: donation.id, donor },
      idempotency_key: keys.settle(donation.id),
    }));
  } else {
    if (donation.actor_id === m.creator_id) throw new ApiError(403, "CREATOR_REFUND_ONLY", "Al creador se le devuelve su pago automáticamente");
    if (!b.targetMissionId) throw new ApiError(400, "TARGET_REQUIRED", "Elige la misión destino");
    const t = await loadMission(b.targetMissionId);
    if (!BONUS_OPEN.includes(t.status)) throw new ApiError(409, "TARGET_NOT_OPEN", "La misión destino no está recibiendo bonos");
    if (t.pilot_id === user.id) throw new ApiError(403, "PILOT_CANNOT_DONATE", "No puedes pasar tu aporte a la misión que estás volando");
    if (distanceKm(m.area, t.area) > 50) throw new ApiError(409, "TARGET_TOO_FAR", "La misión destino debe estar a 50 km o menos");
    const newDonationId = randomUUID();
    ({ event } = await createEvent({
      mission_id: m.id,
      type: "reassignment",
      instruction: "reassign",
      actor_id: user.id,
      amount_usdc: share,
      related_event_id: donation.id,
      payload: { donation_event_id: donation.id, target_mission_id: t.id, new_donation_id: newDonationId },
      idempotency_key: keys.settle(donation.id),
    }));
    // La donación nueva en el destino (su id es el donation_id de la PDA)
    await createEvent({
      id: newDonationId,
      mission_id: t.id,
      type: "donation",
      actor_id: user.id,
      amount_usdc: share,
      related_event_id: event.id,
      payload: { donor, source: "reassigned", from_mission_id: m.id },
      idempotency_key: `donation:reassign:${donation.id}`,
      status: "offchain", // la mueve la instrucción reassign; se marca confirmed al confirmarse
    });
  }
  await processPending([event.id]);
  const { data } = await db().from("mission_events").select("*").eq("id", event.id).single().throwOnError();
  if (b.choice === "reassign" && data?.status === "confirmed") {
    await db()
      .from("mission_events")
      .update({ status: "confirmed", confirmed_at: new Date().toISOString(), tx_signature: data.tx_signature })
      .eq("idempotency_key", `donation:reassign:${donation.id}`).throwOnError();
  }
  return json(ser({ event: data }));
});
