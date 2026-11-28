// Devoluciones automáticas (docs/superpowers/specs/2026-11-27-roles-y-financiamiento-design.md).
// Cuando una misión falla, al creador se le devuelve su parte de inmediato. Cada donante tiene
// `claimMs` para reasignar su aporte; si no hace nada, se le devuelve solo. Nada queda en la bóveda.

/** Ventana estándar para que un donante reasigne antes de la devolución automática (72 h). */
export const CLAIM_SECS = 259_200;

export type FailedMission = { creator_id: string; failed_at: string | null };
export type DonationRef = { id: string; actor_id: string | null };

/**
 * Ids de las donaciones confirmadas a las que el tick debe encolar `refund` ahora.
 * `settled` son las donaciones que ya tienen su evento de devolución o reasignación.
 */
export function dueRefunds(m: FailedMission, donations: DonationRef[], settled: Set<string>, now: number, claimMs: number): string[] {
  if (!m.failed_at) return [];
  const claimEnded = now >= Date.parse(m.failed_at) + claimMs;
  return donations
    .filter((d) => !settled.has(d.id))
    .filter((d) => d.actor_id === m.creator_id || claimEnded)
    .map((d) => d.id);
}
