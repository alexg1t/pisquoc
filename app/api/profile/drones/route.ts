import { z } from "zod";
import { json, parseBody, route } from "@/lib/api/http";
import { requireUser } from "@/lib/auth";
import { DRONE_IDS } from "@/lib/drones";
import { db } from "@/lib/supabase/server";

const Body = z.object({ drones: z.array(z.enum(DRONE_IDS, { message: "Dron desconocido" })) });

/** El piloto declara sus drones (se le cree, como la licencia antes de que la revise un admin). */
export const PUT = route(async (req: Request) => {
  const user = await requireUser(req);
  const b = await parseBody(req, Body);
  const { data } = await db().from("profiles").update({ drones: [...new Set(b.drones)] }).eq("id", user.id).select("*").single().throwOnError();
  return json({ profile: data });
});
