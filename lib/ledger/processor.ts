import "server-only";
import { address } from "@solana/kit";
import {
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstructionAsync,
  getTransferCheckedInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";
import { db } from "@/lib/supabase/server";
import { ApiError, fromProgramError } from "@/lib/api/http";
import { operatorSigner, sendIxs, signatureStatus, usdcMint, withRpc } from "@/lib/solana/client";
import { donationPda, missionPda } from "@/lib/solana/pda";
import * as ix from "@/lib/solana/instructions";
import { syncMissions } from "@/lib/solana/sync";
import { nextAction, MAX_ATTEMPTS } from "@/lib/ledger/next-action";
import type { MissionEvent } from "@/lib/ledger/events";

const str = (v: unknown) => String(v ?? "");

/** Construye las instrucciones de un evento del outbox (contracts/program.md). */
async function buildIxs(e: MissionEvent) {
  const p = e.payload;
  switch (e.instruction) {
    case "deposit":
      return [await ix.depositIx({
        missionId: e.mission_id,
        donationId: e.id,
        amount: BigInt(e.amount_usdc ?? 0),
        donor: str(p.donor),
        simulated: p.source === "simulated",
      })];
    case "take":
      return [await ix.takeIx(e.mission_id, str(p.pilot))];
    case "submit_delivery":
      return [await ix.submitDeliveryIx(e.mission_id, str(p.manifest))];
    case "approve":
      return [await ix.approveIx(e.mission_id, str(p.pilot))];
    case "crank_auto_approve":
      return [await ix.approveIx(e.mission_id, str(p.pilot), true)];
    case "reject":
      return [await ix.rejectIx(e.mission_id)];
    case "crank_expire":
      return [await ix.crankExpireIx(e.mission_id)];
    case "refund":
      return [await ix.refundIx(e.mission_id, str(p.donation_event_id), str(p.donor))];
    case "reassign":
      return [await ix.reassignIx({
        fromMissionId: e.mission_id,
        donationEventId: str(p.donation_event_id),
        targetMissionId: str(p.target_mission_id),
        newDonationId: str(p.new_donation_id),
      })];
    case "excess_transfer": {
      // Fondos que nunca entraron a la bóveda: vuelven del operador al donante (constitución II).
      const operator = await operatorSigner();
      const mint = usdcMint();
      const [source] = await findAssociatedTokenPda({ owner: operator.address, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS });
      const donor = address(str(p.donor));
      const [destination] = await findAssociatedTokenPda({ owner: donor, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS });
      return [
        await getCreateAssociatedTokenIdempotentInstructionAsync({ payer: operator, owner: donor, mint }),
        getTransferCheckedInstruction({ source, mint, destination, authority: operator, amount: BigInt(e.amount_usdc ?? 0), decimals: 6 }),
      ];
    }
    default:
      throw new Error(`Instrucción desconocida: ${e.instruction}`);
  }
}

/** ¿La cadena ya refleja el efecto? (por ejemplo, un reintento tras un timeout). */
async function alreadyApplied(e: MissionEvent): Promise<boolean> {
  if (e.instruction !== "deposit") return false;
  const pda = await donationPda(await missionPda(e.mission_id), e.id);
  const { value } = await withRpc((rpc) => rpc.getAccountInfo(pda, { encoding: "base64" }).send());
  return value != null;
}

async function onConfirmed(e: MissionEvent) {
  const deliveryId = e.payload.delivery_id as string | undefined;
  if (deliveryId && (e.type === "approval" || e.type === "auto_approval")) {
    await db().from("deliveries").update({ review_status: e.type === "approval" ? "approved" : "auto_approved", reviewed_at: new Date().toISOString() }).eq("id", deliveryId).throwOnError();
  }
  if (deliveryId && e.type === "rejection") {
    await db().from("deliveries").update({ review_status: "rejected", reject_reason: e.payload.reason ?? null, reviewed_at: new Date().toISOString() }).eq("id", deliveryId).throwOnError();
  }
}

async function setStatus(id: string, patch: Partial<MissionEvent> & { confirmed_at?: string }) {
  await db().from("mission_events").update(patch).eq("id", id).throwOnError();
}

export async function processEvent(e: MissionEvent): Promise<MissionEvent["status"]> {
  const chain = {
    signature: e.tx_signature ? await signatureStatus(e.tx_signature) : undefined,
    alreadyApplied: e.attempts > 0 ? await alreadyApplied(e) : false,
  };
  const action = nextAction(e, chain);
  if (action === "skip" || action === "wait") return e.status;
  if (action === "give_up") {
    await setStatus(e.id, { status: "failed" });
    return "failed";
  }
  if (action === "mark_confirmed") {
    await setStatus(e.id, { status: "confirmed", confirmed_at: new Date().toISOString() });
    await onConfirmed(e);
    await syncMissions([e.mission_id]);
    return "confirmed";
  }

  // send: compare-and-set sobre attempts para que dos procesos no envíen el mismo evento.
  // Incluye 'sending': nextAction solo llega aquí con uno vencido (el proceso que lo tomó murió).
  const { data: claimed } = await db()
    .from("mission_events")
    .update({ status: "sending", attempts: e.attempts + 1, sending_at: new Date().toISOString() })
    .eq("id", e.id)
    .eq("attempts", e.attempts)
    .in("status", ["pending", "failed", "sending"])
    .select("id").throwOnError();
  if (!claimed?.length) return e.status;

  try {
    const { signature, confirmed } = await sendIxs(await buildIxs(e), undefined, (sig) => setStatus(e.id, { tx_signature: sig }));
    if (!confirmed) {
      await setStatus(e.id, { status: "failed", tx_signature: signature, last_error: "Sin confirmar todavía" });
      return "failed";
    }
    await setStatus(e.id, { status: "confirmed", tx_signature: signature, last_error: null, confirmed_at: new Date().toISOString() });
    await onConfirmed(e);
    await syncMissions([e.mission_id]);
    return "confirmed";
  } catch (err) {
    const pe = fromProgramError(err);
    // "Todavía no vence": el reloj de la cadena va unos segundos detrás del servidor. Se reintenta en el próximo tick.
    const tooEarly = pe != null && ["NOTHING_TO_EXPIRE", "DEADLINE_NOT_REACHED"].includes(pe.code);
    const permanent = (pe != null && !tooEarly) || e.attempts + 1 >= MAX_ATTEMPTS;
    await setStatus(e.id, {
      status: "failed",
      // Error del programa = la transacción no cambió nada: se olvida la firma para reintentar sin esperar STALE_MS.
      ...(pe ? { tx_signature: null } : {}),
      attempts: permanent ? MAX_ATTEMPTS : e.attempts + 1,
      last_error: pe ? pe.code : String((err as Error).message ?? err).slice(0, 500),
    });
    if (pe) throw pe; // el route handler devuelve el error del programa al usuario
    return "failed";
  }
}

/** Procesa el outbox. Si se pasan ids, solo esos (llamado inline desde una ruta). */
export async function processPending(ids?: string[], limit = 15) {
  // 'sending' sin límite de intentos: uno que murió en el último intento igual hay que confirmarlo o darlo por fallido.
  let q = db().from("mission_events").select("*").in("status", ["pending", "failed", "sending"])
    .or(`attempts.lt.${MAX_ATTEMPTS},status.eq.sending`).order("created_at").limit(limit);
  if (ids) q = q.in("id", ids);
  const { data, error } = await q;
  if (error) {
    if (!ids) throw error;
    // Inline: la ruta ya guardó sus filas. Si devolvemos 500 el usuario reintenta y duplica; el tick reintenta solo.
    console.error(error);
    return {};
  }
  const results: Record<string, string> = {};
  for (const e of (data ?? []) as MissionEvent[]) {
    try {
      results[e.id] = await processEvent(e);
    } catch (err) {
      if (ids && err instanceof ApiError) throw err; // error del programa: el usuario tiene que verlo
      console.error(err);
      results[e.id] = "failed";
    }
  }
  return results;
}
