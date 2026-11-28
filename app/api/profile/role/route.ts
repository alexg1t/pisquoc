import { z } from "zod";
import { ApiError, json, parseBody, route } from "@/lib/api/http";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/server";

const Body = z.object({ role: z.enum(["creator", "member"]) });

/** El usuario elige su rol una sola vez. Después solo lo cambia un admin. */
export const PUT = route(async (req: Request) => {
  const user = await requireUser(req);
  const b = await parseBody(req, Body);
  const { data } = await db()
    .from("profiles")
    .update({ role: b.role })
    .eq("id", user.id)
    .is("role", null) // no pisar una elección previa (dos pestañas, reintentos)
    .select("*")
    .throwOnError();
  if (!data?.length) throw new ApiError(409, "ROLE_ALREADY_SET", "Tu rol ya está elegido; pídele a un admin si necesitas cambiarlo");
  return json({ profile: data[0] });
});
