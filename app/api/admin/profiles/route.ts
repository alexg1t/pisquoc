import { json, route } from "@/lib/api/http";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/supabase/server";

/** Admin: usuarios con su rol, los más recientes primero. */
export const GET = route(async (req: Request) => {
  await requireAdmin(req);
  // ponytail: sin paginación ni búsqueda; agregarlas si hay más de 200 usuarios.
  const { data } = await db()
    .from("profiles")
    .select("id,display_name,email,role")
    .order("created_at", { ascending: false })
    .limit(200).throwOnError();
  return json({ profiles: data ?? [] });
});
