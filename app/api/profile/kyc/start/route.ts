import { json, route } from "@/lib/api/http";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/server";

/**
 * Pollar KYC no confirma cobertura para Perú (research R1). El cliente intenta <KycModal> con
 * country="PE"; si no hay proveedor, se usa la verificación simulada que aprueba un admin.
 */
export const POST = route(async (req: Request) => {
  const user = await requireUser(req);
  const mode = new URL(req.url).searchParams.get("mode") === "pollar" ? "pollar" : "simulated";
  if (mode === "simulated" && (user.kyc_status === "none" || user.kyc_status === "rejected")) {
    await db().from("profiles").update({ kyc_status: "pending" }).eq("id", user.id).throwOnError();
  }
  return json({ mode });
});
