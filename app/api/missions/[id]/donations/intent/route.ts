import { z } from "zod";
import { ApiError, json, parseBody, route } from "@/lib/api/http";
import { requireRole, requireUser } from "@/lib/auth";
import { env, flag } from "@/lib/env";
import { loadMission } from "@/lib/missions/service";
import { BONUS_OPEN } from "@/lib/missions/types";
import { signIntent } from "@/lib/donations/intent";
import { operatorSigner, usdcMint } from "@/lib/solana/client";

const Body = z.object({ method: z.enum(["pollar", "fiat_simulado"]), amountUsdc: z.string().regex(/^\d+$/) });

export const POST = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(req);
  const m = await loadMission((await params).id);
  const b = await parseBody(req, Body);
  if (b.method === "fiat_simulado" && !flag("DEMO_FIAT_SIMULATED")) throw new ApiError(403, "DISABLED", "Pago simulado deshabilitado");
  const requested = BigInt(b.amountUsdc);
  if (requested <= 0n) throw new ApiError(400, "ZERO_AMOUNT", "El monto debe ser mayor que cero");
  let max: bigint;
  if (m.status === "funding") {
    // Pago base: solo el creador, y siempre el monto exacto (el programa no acepta otro).
    if (m.creator_id !== user.id) throw new ApiError(409, "AWAITING_CREATOR", "Esta misión espera el pago de su creador");
    max = BigInt(m.goal_usdc);
  } else if (BONUS_OPEN.includes(m.status)) {
    requireRole(user, "member");
    if (m.pilot_id === user.id) throw new ApiError(403, "PILOT_CANNOT_DONATE", "No puedes sumar un bono a la misión que estás volando");
    max = BigInt(process.env.MAX_GOAL_USDC ?? "5000000000"); // tope por bono, solo de seguridad
  } else {
    throw new ApiError(409, "NOT_OPEN", "Esta misión ya no recibe bonos");
  }
  const amount = m.status === "funding" ? max : requested > max ? max : requested;
  const intentId = signIntent(
    { missionId: m.id, profileId: user.id, method: b.method, amountUsdc: amount.toString() },
    env("APP_SIGNING_SECRET"),
  );
  return json({
    intentId,
    maxUsdc: max.toString(),
    amountUsdc: amount.toString(),
    capped: amount < requested,
    destination: (await operatorSigner()).address,
    mint: usdcMint(),
  });
});
