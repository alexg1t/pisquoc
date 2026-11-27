import { json, route } from "@/lib/api/http";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/supabase/server";

export const GET = route(async (req: Request) => {
  await requireAdmin(req);
  const { data } = await db()
    .from("profiles")
    .select("id,display_name,email,kyc_status,license_status,license_file_path")
    .or("kyc_status.eq.pending,license_status.eq.pending").throwOnError();
  const withUrls = await Promise.all(
    (data ?? []).map(async (p) => ({
      ...p,
      license_url: p.license_file_path
        ? (await db().storage.from("licenses").createSignedUrl(p.license_file_path, 600)).data?.signedUrl ?? null
        : null,
    })),
  );
  return json({ profiles: withUrls });
});
