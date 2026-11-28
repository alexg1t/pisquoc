import "server-only";
import { generateKeyPairSigner } from "@solana/kit";
import { db } from "@/lib/supabase/server";
import { ApiError } from "@/lib/api/http";
import { addressInVerified, verifyPollarToken } from "@/lib/pollar/server";
import { flag } from "@/lib/env";

export type Profile = {
  id: string;
  pollar_user_id: string;
  display_name: string | null;
  email: string | null;
  solana_address: string;
  kyc_status: "none" | "pending" | "approved" | "rejected" | "simulated_approved";
  license_status: "none" | "pending" | "verified" | "rejected";
  license_file_path: string | null;
  is_admin: boolean;
  role: "creator" | "member" | null;
};

const admins = () => (process.env.ADMIN_POLLAR_IDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export const demoLoginEnabled = () => flag("DEMO_MODE") && flag("DEMO_LOGIN");

/**
 * Identidad del usuario para una escritura (research R3):
 * - Pollar: `Authorization: Bearer <access token>` + `x-solana-address`, verificado en el servidor.
 * - Demo (solo DEMO_MODE + DEMO_LOGIN): `x-demo-user: <pollar_user_id>` de un perfil sembrado
 *   `demo:*`. Respaldo si Pollar no responde en vivo (constitución VIII).
 */
export async function requireUser(req: Request): Promise<Profile> {
  const demo = req.headers.get("x-demo-user");
  if (demo) {
    if (!demoLoginEnabled() || !demo.startsWith("demo:")) throw new ApiError(401, "UNAUTHENTICATED", "Inicia sesión");
    const { data } = await db().from("profiles").select("*").eq("pollar_user_id", demo).maybeSingle().throwOnError();
    if (data) return data as Profile;
    if (demo !== "demo:admin") throw new ApiError(401, "UNAUTHENTICATED", "Usuario de demo inexistente: carga la demo");
    // Arranque de la demo: el admin demo se crea solo (luego crea al resto con el seed).
    const kp = await generateKeyPairSigner();
    const { data: admin, error } = await db()
      .from("profiles")
      .insert({ pollar_user_id: demo, display_name: "Admin demo", solana_address: kp.address, is_admin: true })
      .select("*")
      .single();
    if (error) throw error;
    return admin as Profile;
  }

  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) throw new ApiError(401, "UNAUTHENTICATED", "Inicia sesión");
  const user = await verifyPollarToken(token);
  if (!user) throw new ApiError(401, "UNAUTHENTICATED", "Tu sesión expiró, vuelve a iniciar sesión");

  const { data: existing } = await db().from("profiles").select("*").eq("pollar_user_id", user.userId).maybeSingle().throwOnError();
  const hint = req.headers.get("x-solana-address") ?? "";
  let address = existing?.solana_address as string | undefined;
  if (!address || (hint && hint !== address)) {
    if (!hint || !addressInVerified(user.raw, hint)) {
      // ponytail: diagnóstico del primer login real; la forma de /tokens/verify no está documentada. Quitar cuando funcione.
      const raw = (user.raw ?? {}) as Record<string, unknown>;
      console.warn("WALLET_NOT_LINKED", JSON.stringify({ hint, keys: Object.keys(raw), wallet: raw.wallet ?? raw.wallets ?? null }));
      throw new ApiError(403, "WALLET_NOT_LINKED", "No se pudo verificar tu wallet de Pollar");
    }
    address = hint;
  }

  const row = {
    pollar_user_id: user.userId,
    email: user.email,
    display_name: existing?.display_name ?? user.name ?? user.email?.split("@")[0] ?? "Usuario",
    solana_address: address,
    is_admin: admins().includes(user.userId),
  };
  const { data, error } = await db().from("profiles").upsert(row, { onConflict: "pollar_user_id" }).select("*").single();
  if (error) throw error;
  return data as Profile;
}

export async function requireAdmin(req: Request): Promise<Profile> {
  const p = await requireUser(req);
  if (!p.is_admin) throw new ApiError(403, "FORBIDDEN", "Solo para administradores");
  return p;
}

/** creator: crea y revisa misiones. member: vuela y dona. El admin también puede crear (misiones demo). */
export function requireRole(p: Profile, role: "creator" | "member"): void {
  if (p.role === role || (role === "creator" && p.is_admin)) return;
  if (!p.role) throw new ApiError(403, "ROLE_REQUIRED", "Primero elige cómo vas a usar PisquOC");
  throw new ApiError(403, "WRONG_ROLE", role === "creator" ? "Solo las cuentas de creador crean misiones" : "Las cuentas de creador no vuelan ni donan");
}

export const kycOk = (p: Profile) => p.kyc_status === "approved" || p.kyc_status === "simulated_approved";
