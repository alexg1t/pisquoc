// Decisión pura del outbox: qué hacer con un evento pendiente (research R4).

export type OutboxEvent = {
  status: "pending" | "sending" | "confirmed" | "failed" | "offchain";
  tx_signature: string | null;
  attempts: number;
  /** Cuándo empezó el último intento de envío. */
  sending_at?: string | null;
};

export type ChainInfo = {
  /** Estado de la firma guardada, si había: confirmed | failed | unknown */
  signature?: "confirmed" | "failed" | "unknown";
  /** La cuenta onchain ya refleja el efecto buscado (por ejemplo, la misión ya está tomada). */
  alreadyApplied?: boolean;
};

export type Action = "send" | "mark_confirmed" | "give_up" | "skip" | "wait";

export const MAX_ATTEMPTS = 5;

// Ninguna función de Vercel vive más de 300 s (maxDuration) y el blockhash vence en ~1-2 min:
// pasado este plazo, un intento sin confirmar está muerto y se puede reenviar sin duplicar.
export const STALE_MS = 5 * 60_000;

export function nextAction(e: OutboxEvent, chain: ChainInfo = {}, now = Date.now()): Action {
  if (e.status === "confirmed" || e.status === "offchain") return "skip";
  if (chain.alreadyApplied) return "mark_confirmed";
  if (e.tx_signature && chain.signature === "confirmed") return "mark_confirmed";
  const inFlight = e.status === "sending" || (e.tx_signature != null && chain.signature === "unknown");
  const stale = !e.sending_at || now - Date.parse(e.sending_at) > STALE_MS;
  if (inFlight && !stale) return "wait"; // otro proceso lo está enviando, o la transacción todavía puede aterrizar
  if (e.attempts >= MAX_ATTEMPTS) return "give_up";
  return "send";
}
