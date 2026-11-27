import { createHash } from "node:crypto";
import { z } from "zod";
import { ApiError, json, parseBody, route, ser } from "@/lib/api/http";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/server";
import { loadMission } from "@/lib/missions/service";
import { kindFor, MAX_DELIVERY_BYTES } from "@/lib/missions/files";
import { createEvent, keys } from "@/lib/ledger/events";
import { processPending } from "@/lib/ledger/processor";

export const maxDuration = 300; // Hobby con Fluid compute; hash por streaming de hasta 200 MB

const Body = z.object({
  part: z.enum(["single", "raw", "ortho"]),
  note: z.string().trim().max(4000).default(""),
  paths: z.array(z.string()).min(1).max(40),
  orthoBounds: z.object({ north: z.number(), south: z.number(), east: z.number(), west: z.number() }).optional(),
  orthoCapturedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

async function sha256Of(path: string): Promise<{ sha256: string; size: number; mime: string }> {
  const { data, error } = await db().storage.from("deliveries").createSignedUrl(path, 120);
  if (error || !data) throw new ApiError(400, "MISSING_FILE", `No se encontró ${path}`);
  const res = await fetch(data.signedUrl);
  if (!res.ok || !res.body) throw new ApiError(400, "MISSING_FILE", `No se pudo leer ${path}`);
  const h = createHash("sha256");
  let size = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_DELIVERY_BYTES) throw new ApiError(413, "TOO_LARGE", "Archivo demasiado grande");
    h.update(value);
  }
  return { sha256: h.digest("hex"), size, mime: res.headers.get("content-type") ?? "application/octet-stream" };
}

export const POST = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(req);
  const m = await loadMission((await params).id);
  const b = await parseBody(req, Body);
  if (m.pilot_id !== user.id) throw new ApiError(403, "NOT_PILOT", "Solo el piloto asignado puede entregar");
  const expected = m.status === "processing_ortho" ? "ortho" : m.status === "in_flight" ? m.current_part : null;
  if (b.part !== expected) throw new ApiError(409, "NOT_DELIVERABLE", "No puedes entregar esta parte ahora");
  if (b.part === "single" && !b.note) throw new ApiError(400, "NOTE_REQUIRED", "Agrega una nota corta");
  if (b.part === "ortho" && (!b.orthoBounds || !b.orthoCapturedOn)) {
    throw new ApiError(400, "BOUNDS_REQUIRED", "El ortomosaico necesita sus límites y la fecha del vuelo");
  }
  if (b.paths.some((p) => !p.startsWith(`${m.id}/${b.part}/`))) throw new ApiError(400, "BAD_PATH", "Archivo inválido");

  // Huella calculada por el servidor (research R7): es lo que queda onchain.
  const files = [];
  for (const path of b.paths) {
    const f = await sha256Of(path);
    const kind = kindFor(b.part, f.mime) ?? (b.part === "ortho" ? "ortho_image" : "photo");
    files.push({ path, kind, ...f });
  }
  const manifest = createHash("sha256").update(files.map((f) => f.sha256).sort().join("\n")).digest("hex");

  // Intento = entregas de esta parte desde la última toma de este piloto.
  const { data: lastTake } = await db()
    .from("mission_events")
    .select("created_at")
    .eq("mission_id", m.id)
    .eq("type", "take")
    .eq("actor_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle().throwOnError();
  const { count } = await db()
    .from("deliveries")
    .select("id", { count: "exact", head: true })
    .eq("mission_id", m.id)
    .eq("pilot_id", user.id)
    .eq("part", b.part)
    .gte("submitted_at", lastTake?.created_at ?? "1970-01-01").throwOnError();
  const attempt = (count ?? 0) + 1;
  if (attempt > 2) throw new ApiError(409, "NO_MORE_ATTEMPTS", "Ya usaste el reenvío");
  const { data: delivery, error } = await db()
    .from("deliveries")
    .insert({
      mission_id: m.id,
      pilot_id: user.id,
      part: b.part,
      attempt,
      note: b.note,
      manifest_sha256: manifest,
      ortho_bounds: b.orthoBounds ?? null,
      ortho_captured_on: b.orthoCapturedOn ?? null,
    })
    .select("*")
    .single();
  if (error) throw error;
  await db().from("delivery_files").insert(
    files.map((f) => ({ delivery_id: delivery.id, kind: f.kind, storage_path: f.path, mime: f.mime, size_bytes: f.size, sha256: f.sha256 })),
  ).throwOnError();

  const { event } = await createEvent({
    mission_id: m.id,
    type: "delivery",
    instruction: "submit_delivery",
    actor_id: user.id,
    payload: { manifest, part: b.part, delivery_id: delivery.id, attempt },
    idempotency_key: keys.delivery(delivery.id),
  });
  await processPending([event.id]);
  return json(ser({ delivery, files, manifest }), 201);
});
