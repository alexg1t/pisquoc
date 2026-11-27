import { z } from "zod";
import { json, parseBody, route } from "@/lib/api/http";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/supabase/server";

const Body = z.object({
  kyc: z.enum(["simulated_approved", "rejected"]).optional(),
  license: z.enum(["verified", "rejected"]).optional(),
  role: z.enum(["creator", "member"]).optional(),
});

/** Admin: aprobar KYC simulado, verificar licencia o cambiar el rol. */
export const POST = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  await requireAdmin(req);
  const b = await parseBody(req, Body);
  const patch: Record<string, string> = {};
  if (b.kyc) patch.kyc_status = b.kyc;
  if (b.license) patch.license_status = b.license;
  if (b.role) patch.role = b.role;
  await db().from("profiles").update(patch).eq("id", (await params).id).throwOnError();
  return json({ ok: true });
});
