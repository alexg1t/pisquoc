import { json, route, ser } from "@/lib/api/http";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/server";

/** Perfil + feed (FR-033) + donaciones liquidables (US4) + misiones como piloto/creador. */
export const GET = route(async (req: Request) => {
  const user = await requireUser(req);
  const [{ data: follows }, { data: donations }, { data: piloting }, { data: created }] = await Promise.all([
    db().from("follows").select("mission_id").eq("profile_id", user.id).throwOnError(),
    db()
      .from("mission_events")
      .select("id,mission_id,amount_usdc,status,payload,created_at")
      .eq("type", "donation")
      .eq("actor_id", user.id)
      .order("created_at", { ascending: false })
      .throwOnError(),
    db().from("missions").select("*").eq("pilot_id", user.id).order("updated_at", { ascending: false }).throwOnError(),
    db().from("missions").select("*").eq("creator_id", user.id).order("created_at", { ascending: false }).throwOnError(),
  ]);
  const feedIds = [...new Set([...(follows ?? []).map((f) => f.mission_id), ...(donations ?? []).map((d) => d.mission_id)])];
  const { data: feed } = feedIds.length
    ? await db().from("missions").select("*").in("id", feedIds).order("updated_at", { ascending: false }).throwOnError()
    : { data: [] };
  const donationIds = (donations ?? []).map((d) => d.id);
  const { data: settled } = donationIds.length
    ? await db().from("mission_events").select("related_event_id,type,status").in("related_event_id", donationIds).in("type", ["refund", "reassignment"]).throwOnError()
    : { data: [] };
  return json(ser({ profile: user, feed, donations, settled, piloting, created }));
});
