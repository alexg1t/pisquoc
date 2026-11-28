import { ApiError, route } from "@/lib/api/http";
import { requireUser } from "@/lib/auth";
import { loadMission } from "@/lib/missions/service";
import { db } from "@/lib/supabase/server";

/**
 * El creador borra una misión que nunca pagó: sin fondos y sin eventos (ni siquiera un pago en curso).
 * ponytail: la cuenta onchain queda en Funding, vacía; cerrarla exige una instrucción nueva en el programa.
 */
export const DELETE = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(req);
  const m = await loadMission((await params).id);
  if (m.creator_id !== user.id) throw new ApiError(403, "NOT_CREATOR", "Solo quien creó la misión puede borrarla");
  if (m.status !== "funding" || BigInt(m.funded_usdc) > 0n) {
    throw new ApiError(409, "NOT_DELETABLE", "Solo se borran misiones que todavía no pagaste");
  }
  const { count } = await db().from("mission_events").select("id", { count: "exact", head: true }).eq("mission_id", m.id).throwOnError();
  if (count) throw new ApiError(409, "NOT_DELETABLE", "La misión ya tiene un pago en curso: no se puede borrar");
  await db().from("missions").delete().eq("id", m.id).throwOnError();
  return new Response(null, { status: 204 });
});
