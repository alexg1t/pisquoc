import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApiError, json, parseBody, route } from "@/lib/api/http";
import { requireRole, requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/server";
import { demoDurations } from "@/lib/env";
import { hectares, inPeru, validatePolygon } from "@/lib/geo/area";
import { missionPda, vaultPda } from "@/lib/solana/pda";
import { STANDARD_DURATIONS } from "@/lib/solana/instructions";
import { createMissionIx } from "@/lib/solana/instructions";
import { sendIxs } from "@/lib/solana/client";
import { syncMissions } from "@/lib/solana/sync";
import { DRONE_IDS } from "@/lib/drones";
import { MAX_TAKEOFF_POINTS } from "@/lib/missions/types";

const Body = z
  .object({
    type: z.enum(["quick_report", "mapping"]),
    title: z.string().trim().min(3, "Título muy corto").max(120),
    description: z.string().trim().max(4000).default(""),
    area: z.unknown(),
    goalUsdc: z.string().regex(/^\d+$/, "Pago al piloto inválido"),
    requiresLicense: z.boolean().default(false),
    altitudeM: z.number().int().min(20).max(120).optional(),
    overlapFrontPct: z.number().int().min(50).max(90).optional(),
    overlapSidePct: z.number().int().min(50).max(90).optional(),
    alertId: z.string().uuid().optional(),
    demo: z.boolean().default(false),
    /** Vacío o ausente = cualquier dron. */
    allowedDrones: z.array(z.enum(DRONE_IDS, { message: "Dron desconocido" })).optional(),
    /** Sugerencias de despegue del creador; el piloto decide. */
    takeoffPoints: z
      .array(
        z.object({ lat: z.number(), lng: z.number(), note: z.string().trim().max(80).optional() })
          .refine((p) => inPeru(p.lng, p.lat), { message: "El punto de despegue debe estar dentro de Perú" }),
      )
      .max(MAX_TAKEOFF_POINTS, { message: "Como máximo 3 puntos de despegue" })
      .default([]),
  })
  .refine((b) => b.type !== "mapping" || (b.altitudeM && b.overlapFrontPct && b.overlapSidePct), {
    message: "El mapeo necesita altura y traslapes",
  });

export const POST = route(async (req: Request) => {
  const user = await requireUser(req);
  requireRole(user, "creator");
  const b = await parseBody(req, Body);
  if (b.demo && !user.is_admin) throw new ApiError(403, "FORBIDDEN", "Solo un admin crea misiones demo");
  const goal = BigInt(b.goalUsdc);
  const max = BigInt(process.env.MAX_GOAL_USDC ?? "5000000000");
  if (goal <= 0n || goal > max) throw new ApiError(400, "BAD_GOAL", "El pago al piloto está fuera de rango");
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
    allowed_drones: b.allowedDrones?.length ? [...new Set(b.allowedDrones)] : null,
    takeoff_points: b.takeoffPoints.map((p) => ({ lat: p.lat, lng: p.lng, ...(p.note ? { note: p.note } : {}) })),
  });
  if (error) throw error;

  const d = b.demo ? demoDurations() : null;
  try {
    const { signature } = await sendIxs([
      await createMissionIx({
        missionId: id,
        kind: b.type,
        goal,
        creator: user.solana_address,
        demo: b.demo,
        durations: d
          ? { funding: BigInt(d.funding), flight: BigInt(d.flight), ortho: BigInt(d.ortho), review: BigInt(d.review), take: BigInt(d.take) }
          : STANDARD_DURATIONS,
      }),
    ]);
    await syncMissions([id]);
    // El cliente sigue con el pago base: POST /api/missions/:id/donations/intent por `goal`.
    return json({ id, onchainAddress: onchain, signature }, 201);
  } catch (e) {
    await db().from("missions").delete().eq("id", id); // no dejar espejos sin cuenta onchain
    throw e;
  }
});
