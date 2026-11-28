import { z } from "zod";
import { json, parseBody, route, ser, ApiError } from "@/lib/api/http";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/server";
import { createEvent, keys } from "@/lib/ledger/events";
import { flag } from "@/lib/env";

const Body = z.object({ amountUsdc: z.string().regex(/^\d+$/), destination: z.enum(["yape", "bcp"]), missionId: z.string().uuid() });

/** Retiro a soles SIMULADO (Pollar no tiene corredor PEN; research R1). Evento offchain. */
export const POST = route(async (req: Request) => {
  if (!flag("DEMO_FIAT_SIMULATED")) throw new ApiError(403, "DISABLED", "Retiro simulado deshabilitado");
  const user = await requireUser(req);
  const b = await parseBody(req, Body);
  const { data: m } = await db().from("missions").select("id").eq("id", b.missionId).eq("pilot_id", user.id).maybeSingle().throwOnError();
  if (!m) throw new ApiError(403, "NOT_PILOT", "Solo puedes retirar pagos de tus misiones");
  const { event } = await createEvent({
    mission_id: b.missionId,
    type: "withdrawal_simulated",
    actor_id: user.id,
    amount_usdc: b.amountUsdc,
    payload: { destination: b.destination, simulated: true },
    idempotency_key: keys.withdrawal(),
  });
  return json(ser({ event }));
});
