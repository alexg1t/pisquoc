import "server-only";
import { env } from "@/lib/env";

export type VerifiedPollarUser = {
  userId: string;
  email: string | null;
  name: string | null;
  /** Respuesta completa verificada (su forma exacta no está documentada). */
  raw: unknown;
  expiresAt: number;
};

const cache = new Map<string, VerifiedPollarUser>();

/** POST /v3/tokens/verify (research R1). Cachea hasta expiresAt (máximo 5 min). */
export async function verifyPollarToken(token: string): Promise<VerifiedPollarUser | null> {
  const hit = cache.get(token);
  if (hit && hit.expiresAt > Date.now()) return hit;

  const res = await fetch("https://server.api.pollar.xyz/v3/tokens/verify", {
    method: "POST",
    headers: { "content-type": "application/json", "x-pollar-api-key": env("POLLAR_SECRET_KEY") },
    body: JSON.stringify({ token }),
    cache: "no-store",
  });
  if (!res.ok) return null;
  const body = (await res.json()) as { content?: Record<string, unknown> };
  const c = body.content ?? (body as Record<string, unknown>);
  const userId = typeof c.userId === "string" ? c.userId : null;
  if (!userId) return null;
  const profile = (c.profile ?? {}) as Record<string, unknown>;
  const exp = typeof c.expiresAt === "number" ? c.expiresAt : Date.parse(String(c.expiresAt ?? "")) || 0;
  const user: VerifiedPollarUser = {
    userId,
    email: typeof profile.email === "string" ? profile.email : null,
    name: typeof profile.name === "string" ? profile.name : null,
    raw: c,
    expiresAt: Math.min(exp || Date.now() + 300_000, Date.now() + 300_000),
  };
  cache.set(token, user);
  return user;
}

/**
 * La forma del campo `wallet` de /tokens/verify no está documentada. El cliente indica su
 * dirección Solana y el servidor la acepta SOLO si aparece en la respuesta verificada.
 */
export function addressInVerified(raw: unknown, address: string): boolean {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) return false;
  return JSON.stringify(raw).includes(`"${address}"`);
}
