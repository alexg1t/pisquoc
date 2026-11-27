import { ApiError, json, route, ser } from "@/lib/api/http";
import { kycOk, requireRole, requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/server";
import { loadMission } from "@/lib/missions/service";
import { createEvent, keys } from "@/lib/ledger/events";
import { processPending } from "@/lib/ledger/processor";

export const maxDuration = 60;

export const POST = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(req);
  requireRole(user, "member");
  const m = await loadMission((await params).id);
  if (!kycOk(user)) throw new ApiError(403, "KYC_REQUIRED", "Completa la verificación de identidad para volar");
  if (m.requires_license && user.license_status !== "verified") {
    throw new ApiError(403, "LICENSE_REQUIRED", "Esta misión exige licencia verificada");
  }
  if (m.creator_id === user.id) throw new ApiError(403, "CREATOR_CANNOT_TAKE", "No puedes volar tu propia misión");
  if (m.status !== "available") throw new ApiError(409, "MISSION_TAKEN", "La misión ya no está disponible");

  const { count } = await db().from("mission_events").select("id", { count: "exact", head: true }).eq("mission_id", m.id).eq("type", "take");
  const { event, created } = await createEvent({
    mission_id: m.id,
    type: "take",
    instruction: "take",
    actor_id: user.id,
    payload: { pilot: user.solana_address },
    idempotency_key: keys.take(m.id, (count ?? 0) + 1),
  });
  // U5: dos pilotos a la vez calculan la misma clave; el segundo recibe el evento del primero.
  if (!created && event.actor_id !== user.id) throw new ApiError(409, "MISSION_TAKEN", "Otro piloto tomó la misión");

  try {
    await processPending([event.id]);
  } catch (e) {
    if (e instanceof ApiError && e.code === "INVALID_STATE") throw new ApiError(409, "MISSION_TAKEN", "Otro piloto tomó la misión");
    throw e;
  }
  const { data } = await db().from("mission_events").select("*").eq("id", event.id).single().throwOnError();
  return json(ser({ event: data }));
});
