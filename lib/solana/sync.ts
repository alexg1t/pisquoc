import "server-only";
import { type Address, type Base64EncodedBytes } from "@solana/kit";
import { getMissionDecoder, Part, Status } from "@/lib/solana/generated/src/generated";
import { withRpc } from "@/lib/solana/client";
import { db } from "@/lib/supabase/server";
import { createEvent, keys } from "@/lib/ledger/events";

const STATUS: Record<Status, string> = {
  [Status.Funding]: "funding",
  [Status.Available]: "available",
  [Status.InFlight]: "in_flight",
  [Status.InReview]: "in_review",
  [Status.ProcessingOrtho]: "processing_ortho",
  [Status.InReviewOrtho]: "in_review_ortho",
  [Status.Paid]: "paid",
  [Status.Partial]: "partial",
  [Status.FundingFailed]: "funding_failed",
};
const PART: Record<Part, string> = { [Part.Single]: "single", [Part.Raw]: "raw", [Part.Ortho]: "ortho" };
const DEFAULT_PUBKEY = "11111111111111111111111111111111";
const ts = (s: bigint) => (s > 0n ? new Date(Number(s) * 1000).toISOString() : null);

type Row = {
  id: string;
  onchain_address: string;
  status: string;
  pilot_id: string | null;
  review_deadline: string | null;
  flight_deadline: string | null;
  ortho_deadline: string | null;
  funding_deadline: string | null;
  take_deadline: string | null;
  failed_at: string | null;
};

const FAILED = ["funding_failed", "partial"];

/** Lee las cuentas Mission y actualiza el espejo. Registra cambios hechos por terceros. */
export async function syncMissions(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const { data: rows, error } = await db()
    .from("missions")
    .select("id,onchain_address,status,pilot_id,review_deadline,flight_deadline,ortho_deadline,funding_deadline,take_deadline,failed_at")
    .in("id", ids);
  if (error) throw error;
  const list = (rows ?? []) as Row[];
  const infos = await withRpc((rpc) =>
    rpc.getMultipleAccounts(list.map((r) => r.onchain_address as Address), { encoding: "base64" }).send(),
  );
  const decoder = getMissionDecoder();

  for (const [i, row] of list.entries()) {
    const acc = infos.value[i];
    if (!acc) continue; // todavía no se creó en la cadena
    const m = decoder.decode(Buffer.from(acc.data[0] as Base64EncodedBytes, "base64"));
    const status = STATUS[m.status];

    let pilotId: string | null = null;
    if (m.pilot !== DEFAULT_PUBKEY) {
      const { data: p } = await db().from("profiles").select("id").eq("solana_address", m.pilot).maybeSingle().throwOnError();
      pilotId = p?.id ?? null;
    }

    if (status !== row.status) await recordThirdParty(row, status, m.pilot === DEFAULT_PUBKEY);

    await db()
      .from("missions")
      .update({
        status,
        pilot_id: pilotId,
        current_part: status === "funding" || status === "available" ? null : PART[m.part],
        reject_count: m.rejectCount,
        funded_usdc: m.funded.toString(),
        paid_usdc: m.paid.toString(),
        refunded_usdc: m.refunded.toString(),
        funding_deadline: ts(m.fundingDeadline),
        flight_deadline: ts(m.flightDeadline),
        ortho_deadline: ts(m.orthoDeadline),
        review_deadline: ts(m.reviewDeadline),
        take_deadline: ts(m.takeDeadline),
        // Desde aquí corre la ventana para reasignar antes de la devolución automática.
        ...(FAILED.includes(status) && !row.failed_at ? { failed_at: new Date().toISOString() } : {}),
        synced_at: new Date().toISOString(),
      })
      .eq("id", row.id).throwOnError();
  }
}

/**
 * Si el estado cambió por un crank que no encoló el operador (lo ejecutó otra wallet), deja el
 * evento en la línea de tiempo. El pilot_id sale del espejo ANTES de actualizarlo.
 */
async function recordThirdParty(row: Row, next: string, pilotCleared: boolean) {
  const from = row.status;
  const expired =
    (from === "funding" && next === "funding_failed") ||
    (from === "available" && next === "funding_failed") ||
    (from === "in_flight" && next === "available" && pilotCleared) ||
    (from === "processing_ortho" && next === "partial");
  if (expired) {
    const deadline = {
      funding: row.funding_deadline,
      available: row.take_deadline,
      in_flight: row.flight_deadline,
      processing_ortho: row.ortho_deadline,
    }[from as "funding" | "available" | "in_flight" | "processing_ortho"];
    // Un segundo rechazo también deja in_flight → available: solo es vencimiento si el plazo pasó.
    if (!deadline || Date.parse(deadline) > Date.now()) return;
    await createEvent({
      mission_id: row.id,
      type: "expiry",
      idempotency_key: keys.expiry(row.id, from, deadline ?? "?"),
      payload: { expired_from: from, pilot_id: from === "in_flight" ? row.pilot_id : null, by: "sync" },
      status: "confirmed",
    });
  }
}
