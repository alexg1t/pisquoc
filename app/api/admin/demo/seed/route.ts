import { randomUUID } from "node:crypto";
import { generateKeyPairSigner } from "@solana/kit";
import { ApiError, json, route } from "@/lib/api/http";
import { demoLoginEnabled, requireAdmin } from "@/lib/auth";
import { demoDurations } from "@/lib/env";
import { db } from "@/lib/supabase/server";
import { hectares, squareAround } from "@/lib/geo/area";
import { locate } from "@/lib/geo/ubigeo";
import { missionPda, vaultPda } from "@/lib/solana/pda";
import { createMissionIx } from "@/lib/solana/instructions";
import { operatorSigner, sendIxs } from "@/lib/solana/client";
import { syncMissions } from "@/lib/solana/sync";
import { createEvent } from "@/lib/ledger/events";
import { processPending } from "@/lib/ledger/processor";
import seedAlerts from "@/supabase/seed/alerts.json";

export const maxDuration = 300;

// Rosa crea misiones; Diego y Lucía vuelan y donan (hacen falta dos para que uno vuele y otro done).
const DEMO_USERS = [
  { pollar_user_id: "demo:creadora", display_name: "Rosa (creadora)", kyc_status: "none", role: "creator" },
  { pollar_user_id: "demo:piloto", display_name: "Diego", kyc_status: "simulated_approved", license_status: "verified", role: "member" },
  { pollar_user_id: "demo:donante", display_name: "Lucía", kyc_status: "none", role: "member" },
] as const;

/** Set de demo (FR-035, constitución VIII). Solo con DEMO_MODE=true. */
export const POST = route(async (req: Request) => {
  await requireAdmin(req);
  // Crea usuarios demo:* y pagos simulados: solo con el login de demo activo.
  if (!demoLoginEnabled()) throw new ApiError(403, "DISABLED", "Solo en modo demo");

  // Perfiles demo con wallets propias (nunca firman: firma el operador).
  const profiles: Record<string, { id: string; solana_address: string }> = {};
  for (const u of DEMO_USERS) {
    const { data: existing } = await db().from("profiles").select("id,solana_address,role").eq("pollar_user_id", u.pollar_user_id).maybeSingle().throwOnError();
    if (existing) {
      if (!existing.role) await db().from("profiles").update({ role: u.role }).eq("id", existing.id).throwOnError();
      profiles[u.pollar_user_id] = existing;
      continue;
    }
    const kp = await generateKeyPairSigner();
    const { data, error } = await db().from("profiles").insert({ ...u, solana_address: kp.address }).select("id,solana_address").single();
    if (error) throw error;
    profiles[u.pollar_user_id] = data;
  }

  // Alertas de respaldo
  const alertRows = seedAlerts.map((a) => {
    const p = locate(a.department, a.province);
    return { source: a.source, hazard: a.hazard, timing: a.timing, department: a.department, province: a.province, district: a.district, ubigeo: p?.ubigeo ?? null, lat: p?.lat ?? null, lng: p?.lng ?? null, url: a.url, raw: a };
  });
  await db().from("alerts").upsert(alertRows, { onConflict: "source,url,hazard,ubigeo" }).throwOnError();

  // Dos misiones demo: Rosa paga el vuelo (fiat simulado) y Lucía suma un bono. Quedan "disponibles".
  // Todo sale del fondo de USDC del operador: montos chicos.
  const creator = profiles["demo:creadora"];
  const donor = profiles["demo:donante"];
  const d = demoDurations();
  const durations = { funding: BigInt(d.funding), flight: BigInt(d.flight), ortho: BigInt(d.ortho), review: BigInt(d.review), take: BigInt(d.take) };
  const BONUS = 500_000n; // 0.50 USDC
  const created: string[] = [];
  const specs = [
    { type: "quick_report" as const, title: "Reporte rápido: daños por huaico en Cusco", place: locate("Cusco", "Cusco")!, goal: 2_000_000n },
    { type: "mapping" as const, title: "Mapeo preventivo: quebrada en Huarochirí", place: locate("Lima", "Huarochirí")!, goal: 3_000_001n },
  ];
  for (const s of specs) {
    const id = randomUUID();
    const area = squareAround(s.place.lat, s.place.lng, 40);
    const onchain = await missionPda(id);
    await db().from("missions").insert({
      id, onchain_address: onchain, vault_address: await vaultPda(onchain), creator_id: creator.id, type: s.type,
      title: s.title, description: "Misión de demostración (plazos cortos).", area, hectares: hectares(area),
      altitude_m: s.type === "mapping" ? 80 : null, overlap_front_pct: s.type === "mapping" ? 75 : null,
      overlap_side_pct: s.type === "mapping" ? 65 : null, goal_usdc: s.goal.toString(), demo: true,
    }).throwOnError();
    await sendIxs([await createMissionIx({ missionId: id, kind: s.type, goal: s.goal, creator: creator.solana_address, demo: true, durations })]);
    const fund = (await operatorSigner()).address;
    for (const [actor, amount, key] of [[creator.id, s.goal, "base"], [donor.id, BONUS, "bonus"]] as const) {
      const { event } = await createEvent({
        mission_id: id, type: "donation", instruction: "deposit", actor_id: actor, amount_usdc: amount,
        payload: { donor: fund, source: "simulated", seed: true }, idempotency_key: `donation:seed:${key}:${id}`,
      });
      await processPending([event.id]); // en orden: el bono solo entra cuando el pago base ya está
    }
    await syncMissions([id]);
    created.push(id);
  }
  return json({ profiles: Object.keys(profiles), missions: created, alerts: alertRows.length });
});
