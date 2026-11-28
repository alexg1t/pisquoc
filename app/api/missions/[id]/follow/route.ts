import { route } from "@/lib/api/http";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/server";
import { loadMission } from "@/lib/missions/service";

type Ctx = { params: Promise<{ id: string }> };

export const POST = route(async (req: Request, { params }: Ctx) => {
  const user = await requireUser(req);
  const m = await loadMission((await params).id);
  await db().from("follows").upsert({ profile_id: user.id, mission_id: m.id }, { ignoreDuplicates: true }).throwOnError();
  return new Response(null, { status: 204 });
});

export const DELETE = route(async (req: Request, { params }: Ctx) => {
  const user = await requireUser(req);
  await db().from("follows").delete().eq("profile_id", user.id).eq("mission_id", (await params).id).throwOnError();
  return new Response(null, { status: 204 });
});
