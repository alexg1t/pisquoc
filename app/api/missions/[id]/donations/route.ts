import { createHash } from "node:crypto";
import { z } from "zod";
import { ApiError, json, parseBody, route, ser } from "@/lib/api/http";
import { requireUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { db } from "@/lib/supabase/server";
import { verifyIntent } from "@/lib/donations/intent";
import { verifyPayment } from "@/lib/solana/verify-payment";
import { operatorSigner } from "@/lib/solana/client";
import { syncMissions } from "@/lib/solana/sync";
import { createEvent, keys } from "@/lib/ledger/events";
import { processPending } from "@/lib/ledger/processor";

export const maxDuration = 60;

// Errores del programa por los que el depósito no puede entrar nunca: se devuelve el pago.
const NOT_DEPOSITED = ["DEADLINE_PASSED", "INVALID_STATE", "WRONG_BASE_AMOUNT", "PILOT_CANNOT_DONATE"];

const Body = z.object({
  intentId: z.string().min(10),
  method: z.enum(["pollar", "fiat_simulado"]),
  paymentSignature: z.string().optional(),
});

export const POST = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(req);
  const missionId = (await params).id;
  const b = await parseBody(req, Body);
  let intent;
  try {
    intent = verifyIntent(b.intentId, env("APP_SIGNING_SECRET"));
  } catch (e) {
    throw new ApiError(400, "BAD_INTENT", (e as Error).message);
  }
  if (intent.missionId !== missionId || intent.profileId !== user.id || intent.method !== b.method) {
    throw new ApiError(403, "BAD_INTENT", "La intención no corresponde");
  }
  const amount = BigInt(intent.amountUsdc);
  const simulated = b.method === "fiat_simulado";

  let key: string;
  let donor: string;
  if (simulated) {
    key = keys.donationSim(createHash("sha256").update(b.intentId).digest("hex").slice(0, 32));
    donor = (await operatorSigner()).address; // los reembolsos simulados vuelven al fondo de demo
  } else {
    if (!b.paymentSignature) throw new ApiError(400, "NO_PAYMENT", "Falta la firma del pago");
    await verifyPayment(b.paymentSignature, user.solana_address, amount);
    key = keys.donation(b.paymentSignature);
    donor = user.solana_address;
  }

  const { event } = await createEvent({
    mission_id: missionId,
    type: "donation",
    instruction: "deposit",
    actor_id: user.id,
    amount_usdc: amount,
    payload: { donor, source: simulated ? "simulated" : "pollar", payment_signature: b.paymentSignature ?? null },
    idempotency_key: key,
  });

  try {
    await processPending([event.id]);
  } catch (e) {
    const code = (e as ApiError).code;
    if (!(e instanceof ApiError) || !NOT_DEPOSITED.includes(code)) throw e;
    // El depósito no entró (la misión cambió de estado entre la intención y el depósito, o venció
    // la ventana del pago base): se devuelve todo lo transferido al operador.
    await syncMissions([missionId]);
    if (!simulated) {
      const { event: refund } = await createEvent({
        mission_id: missionId,
        type: "excess_refund",
        instruction: "excess_transfer",
        actor_id: user.id,
        amount_usdc: amount,
        related_event_id: event.id,
        payload: { donor },
        idempotency_key: keys.excess(b.paymentSignature!),
      });
      await processPending([refund.id]).catch(() => undefined); // el tick reintenta si falla
    }
    throw new ApiError(409, code, simulated ? e.message : e.message + ". Te devolvimos el pago.");
  }

  const { data } = await db().from("mission_events").select("*").eq("id", event.id).single().throwOnError();
  return json(ser({ event: data }));
});
