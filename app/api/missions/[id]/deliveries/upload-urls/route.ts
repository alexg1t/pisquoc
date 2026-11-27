import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApiError, json, parseBody, route } from "@/lib/api/http";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/server";
import { loadMission } from "@/lib/missions/service";
import { kindFor, MAX_DELIVERY_BYTES, MAX_FILE_BYTES } from "@/lib/missions/files";

const Body = z.object({
  part: z.enum(["single", "raw", "ortho"]),
  files: z.array(z.object({ name: z.string().max(200), mime: z.string(), size: z.number().int().positive() })).min(1).max(40),
});

export const POST = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(req);
  const m = await loadMission((await params).id);
  const b = await parseBody(req, Body);
  if (m.pilot_id !== user.id) throw new ApiError(403, "NOT_PILOT", "Solo el piloto asignado puede entregar");
  const okState =
    (m.status === "in_flight" && b.part === m.current_part && m.flight_deadline && Date.parse(m.flight_deadline) > Date.now()) ||
    (m.status === "processing_ortho" && b.part === "ortho" && m.ortho_deadline && Date.parse(m.ortho_deadline) > Date.now());
  if (!okState) throw new ApiError(409, "NOT_DELIVERABLE", "No puedes entregar esta parte ahora (estado o plazo)");

  const total = b.files.reduce((s, f) => s + f.size, 0);
  if (total > MAX_DELIVERY_BYTES) throw new ApiError(413, "TOO_LARGE", "La entrega supera 200 MB en total");
  const out = [];
  for (const f of b.files) {
    if (f.size > MAX_FILE_BYTES) throw new ApiError(413, "FILE_TOO_LARGE", `${f.name} supera 50 MB`);
    const kind = kindFor(b.part, f.mime);
    if (!kind) throw new ApiError(415, "BAD_TYPE", `${f.name}: formato no admitido para esta parte`);
    const ext = f.name.includes(".") ? f.name.split(".").pop()!.toLowerCase().replace(/[^a-z0-9]/g, "") : "bin";
    const path = `${m.id}/${b.part}/${randomUUID()}.${ext}`;
    const { data, error } = await db().storage.from("deliveries").createSignedUploadUrl(path);
    if (error) throw error;
    out.push({ name: f.name, path, kind, signedUrl: data.signedUrl, token: data.token });
  }
  return json({ files: out });
});
