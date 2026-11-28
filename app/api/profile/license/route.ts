import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApiError, json, parseBody, route } from "@/lib/api/http";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/server";

const Upload = z.object({ mime: z.enum(["image/jpeg", "image/png", "application/pdf"]), size: z.number().int().positive().max(10 * 1024 * 1024) });
const Submit = z.object({ path: z.string() });

/** PUT: URL firmada para subir la licencia (bucket privado). POST: registrar la subida. */
export const PUT = route(async (req: Request) => {
  const user = await requireUser(req);
  const b = await parseBody(req, Upload);
  const ext = b.mime === "application/pdf" ? "pdf" : b.mime.split("/")[1];
  const path = `${user.id}/${randomUUID()}.${ext}`;
  const { data, error } = await db().storage.from("licenses").createSignedUploadUrl(path);
  if (error) throw error;
  return json({ path, signedUrl: data.signedUrl, token: data.token });
});

export const POST = route(async (req: Request) => {
  const user = await requireUser(req);
  const { path } = await parseBody(req, Submit);
  if (!path.startsWith(`${user.id}/`)) throw new ApiError(400, "BAD_PATH", "Archivo inválido");
  await db().from("profiles").update({ license_file_path: path, license_status: "pending" }).eq("id", user.id).throwOnError();
  return json({ ok: true });
});
