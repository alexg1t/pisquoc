import { createHmac, timingSafeEqual } from "node:crypto";

export type Intent = {
  missionId: string;
  profileId: string;
  method: "pollar" | "fiat_simulado";
  amountUsdc: string;
  exp: number; // unix ms
};

const b64 = (s: string) => Buffer.from(s).toString("base64url");
const sign = (payload: string, secret: string) => createHmac("sha256", secret).update(payload).digest("base64url");

export function signIntent(i: Omit<Intent, "exp">, secret: string, ttlMs = 15 * 60_000, now = Date.now()): string {
  const payload = b64(JSON.stringify({ ...i, exp: now + ttlMs }));
  return `${payload}.${sign(payload, secret)}`;
}

export function verifyIntent(token: string, secret: string, now = Date.now()): Intent {
  const [payload, mac] = token.split(".");
  if (!payload || !mac) throw new Error("Intent inválido");
  const expected = Buffer.from(sign(payload, secret));
  const got = Buffer.from(mac);
  if (expected.length !== got.length || !timingSafeEqual(expected, got)) throw new Error("Intent inválido");
  const intent = JSON.parse(Buffer.from(payload, "base64url").toString()) as Intent;
  if (intent.exp < now) throw new Error("Intent vencido");
  return intent;
}
