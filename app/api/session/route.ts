import { z } from "zod";
import { json, parseBody, route } from "@/lib/api/http";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/server";

const Body = z.object({ displayName: z.string().trim().min(2).max(60).optional() });

export const POST = route(async (req: Request) => {
  const profile = await requireUser(req);
  const { displayName } = await parseBody(req, Body);
  if (displayName && displayName !== profile.display_name) {
    await db().from("profiles").update({ display_name: displayName }).eq("id", profile.id).throwOnError();
    profile.display_name = displayName;
  }
  return json({ profile });
});
