import { z } from "zod";
import { ApiError, json, parseBody, route } from "@/lib/api/http";
import { requireUser } from "@/lib/auth";
import { env, flag } from "@/lib/env";
import { loadMission, remaining } from "@/lib/missions/service";
import { signIntent } from "@/lib/donations/intent";
import { operatorSigner, usdcMint } from "@/lib/solana/client";

const Body = z.object({ method: z.enum(["pollar", "fiat_simulado"]), amountUsdc: z.string().regex(/^\d+$/) });

export const POST = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(req);
  const m = await loadMission((await params).id);
  const b = await parseBody(req, Body);
  if (m.status !== "funding") throw new ApiError(409, "NOT_FUNDING", "Esta misión ya no recibe donaciones");
  if (b.method === "fiat_simulado" && !flag("DEMO_FIAT_SIMULATED")) throw new ApiError(403, "DISABLED", "Pago simulado deshabilitado");
  const max = remaining(m);
  const requested = BigInt(b.amountUsdc);
  if (requested <= 0n) throw new ApiError(400, "ZERO_AMOUNT", "El monto debe ser mayor que cero");
  const amount = requested > max ? max : requested; // FR-014
  const intentId = signIntent(
    { missionId: m.id, profileId: user.id, method: b.method, amountUsdc: amount.toString() },
    env("APP_SIGNING_SECRET"),
  );
  return json({
    intentId,
    maxUsdc: max.toString(),
    amountUsdc: amount.toString(),
    capped: amount !== requested,
    destination: (await operatorSigner()).address,
    mint: usdcMint(),
  });
});
