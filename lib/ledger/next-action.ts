// Decisión pura del outbox: qué hacer con un evento pendiente (research R4).

export type OutboxEvent = {
  status: "pending" | "sending" | "confirmed" | "failed" | "offchain";
  tx_signature: string | null;
  attempts: number;
};

export type ChainInfo = {
  /** Estado de la firma guardada, si había: confirmed | failed | unknown */
  signature?: "confirmed" | "failed" | "unknown";
  /** La cuenta onchain ya refleja el efecto buscado (por ejemplo, la misión ya está tomada). */
  alreadyApplied?: boolean;
};

export type Action = "send" | "mark_confirmed" | "give_up" | "skip" | "wait";

export const MAX_ATTEMPTS = 5;

export function nextAction(e: OutboxEvent, chain: ChainInfo = {}): Action {
  if (e.status === "confirmed" || e.status === "offchain") return "skip";
  if (chain.alreadyApplied) return "mark_confirmed";
  if (e.tx_signature) {
    if (chain.signature === "confirmed") return "mark_confirmed";
    if (chain.signature === "unknown") return "wait"; // puede estar en vuelo: no reenviar
  }
  if (e.attempts >= MAX_ATTEMPTS) return "give_up";
  return "send";
}
