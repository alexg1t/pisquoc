import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApiError, json, parseBody, route } from "@/lib/api/http";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/server";
import { demoDurations } from "@/lib/env";
import { hectares, validatePolygon } from "@/lib/geo/area";
import { missionPda, vaultPda } from "@/lib/solana/pda";
import { STANDARD_DURATIONS } from "@/lib/solana/instructions";
import { createMissionIx } from "@/lib/solana/instructions";
import { sendIxs } from "@/lib/solana/client";
import { syncMissions } from "@/lib/solana/sync";

const Body = z
  .object({
    type: z.enum(["quick_report", "mapping"]),
    title: z.string().trim().min(3, "Título muy corto").max(120),
    description: z.string().trim().max(4000).default(""),
    area: z.unknown(),
    goalUsdc: z.string().regex(/^\d+$/, "Meta inválida"),
    requiresLicense: z.boolean().default(false),
    altitudeM: z.number().int().min(20).max(120).optional(),
    overlapFrontPct: z.number().int().min(50).max(90).optional(),
    overlapSidePct: z.number().int().min(50).max(90).optional(),
    alertId: z.string().uuid().optional(),
    demo: z.boolean().default(false),
  })
  .refine((b) => b.type !== "mapping" || (b.altitudeM && b.overlapFrontPct && b.overlapSidePct), {
    message: "El mapeo necesita altura y traslapes",
  });

export const POST = route(async (req: Request) => {
  const user = await requireUser(req);
  const b = await parseBody(req, Body);
  if (b.demo && !user.is_admin) throw new ApiError(403, "FORBIDDEN", "Solo un admin crea misiones demo");
  const goal = BigInt(b.goalUsdc);
  const max = BigInt(process.env.MAX_GOAL_USDC ?? "5000000000");
  if (goal <= 0n || goal > max) throw new ApiError(400, "BAD_GOAL", "La meta está fuera de rango");
  let area: GeoJSON.Polygon;
  try {
    area = validatePolygon(b.area);
  } catch (e) {
    throw new ApiError(400, "BAD_AREA", (e as Error).message);
  }

  const id = randomUUID();
  const onchain = await missionPda(id);
  const vault = await vaultPda(onchain);
  const { error } = await db().from("missions").insert({
    id,
    onchain_address: onchain,
    vault_address: vault,
    creator_id: user.id,
    type: b.type,
    title: b.title,
    description: b.description,
    area,
    hectares: hectares(area),
    altitude_m: b.altitudeM ?? null,
    overlap_front_pct: b.overlapFrontPct ?? null,
    overlap_side_pct: b.overlapSidePct ?? null,
    goal_usdc: goal.toString(),
    requires_license: b.requiresLicense,
    demo: b.demo,
    alert_id: b.alertId ?? null,
  });
  if (error) throw error;

  const [funding, flight, ortho, review] = b.demo ? demoDurations().map(BigInt) : [];
  try {
    const { signature } = await sendIxs([
      await createMissionIx({
        missionId: id,
        kind: b.type,
        goal,
        creator: user.solana_address,
        demo: b.demo,
        durations: b.demo ? { funding, flight, ortho, review } : STANDARD_DURATIONS,
      }),
    ]);
    await syncMissions([id]);
    return json({ id, onchainAddress: onchain, signature }, 201);
  } catch (e) {
    await db().from("missions").delete().eq("id", id); // no dejar espejos sin cuenta onchain
    throw e;
  }
});
