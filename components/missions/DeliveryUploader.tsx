"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/components/providers/session";
import { useT } from "@/lib/i18n";
import { sb } from "@/lib/supabase/browser";
import { bbox } from "@/lib/geo/area";
import { kindFor, MAX_DELIVERY_BYTES, MAX_FILE_BYTES } from "@/lib/missions/files";
import { PART_LABEL } from "@/lib/missions/labels";
import type { Mission } from "@/lib/missions/types";

type Signed = { name: string; path: string; token: string };

export function DeliveryUploader({ m, part, onDone }: { m: Mission; part: "single" | "raw" | "ortho"; onDone: () => void }) {
  const s = useSession();
  const { t } = useT();
  const [files, setFiles] = useState<File[]>([]);
  const [note, setNote] = useState("");
  const [progress, setProgress] = useState<string | null>(null);
  const box = bbox(m.area);
  const [bounds, setBounds] = useState(box);
  const [capturedOn, setCapturedOn] = useState(new Date().toISOString().slice(0, 10));

  const problems = files
    .map((f) => (f.size > MAX_FILE_BYTES ? `${f.name}: ${t("supera 50 MB")}` : !kindFor(part, f.type) ? `${f.name}: ${t("formato no admitido")}` : null))
    .filter(Boolean) as string[];
  const total = files.reduce((n, f) => n + f.size, 0);

  async function upload() {
    if (!files.length || problems.length || total > MAX_DELIVERY_BYTES) return;
    try {
      setProgress(t("Preparando subida…"));
      const { files: signed } = await s.authFetch<{ files: Signed[] }>(`/api/missions/${m.id}/deliveries/upload-urls`, {
        method: "POST",
        json: { part, files: files.map((f) => ({ name: f.name, mime: f.type, size: f.size })) },
      });
      for (const [i, f] of files.entries()) {
        setProgress(t("Subiendo {i} de {n}: {name}", { i: i + 1, n: files.length, name: f.name }));
        let ok = false;
        for (let attempt = 1; attempt <= 3 && !ok; attempt++) {
          const { error } = await sb().storage.from("deliveries").uploadToSignedUrl(signed[i].path, signed[i].token, f, { contentType: f.type });
          ok = !error;
          if (error && attempt === 3) throw new Error(t("No se pudo subir {name}. Revisa tu conexión y reintenta.", { name: f.name }));
        }
      }
      setProgress(t("Registrando la entrega y su huella…"));
      await s.authFetch(`/api/missions/${m.id}/deliveries`, {
        method: "POST",
        json: {
          part,
          note,
          paths: signed.map((x) => x.path),
          ...(part === "ortho" ? { orthoBounds: bounds, orthoCapturedOn: capturedOn } : {}),
        },
      });
      toast.success(t("Entrega enviada. El creador tiene 72 h para revisarla."));
      setFiles([]);
      setNote("");
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setProgress(null);
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-border bg-background p-4">
      <p className="font-medium">{t("Subir")} {t(PART_LABEL[part])}</p>
      <div className="space-y-1.5">
        <Label htmlFor={`files-${m.id}`}>
          {part === "ortho" ? t("Ortomosaico en versión web (PNG, JPG o WebP)") : part === "raw" ? t("Imágenes crudas del vuelo") : t("Fotos, videos o un informe")}
        </Label>
        <Input id={`files-${m.id}`} type="file" multiple={part !== "ortho"} onChange={(e) => setFiles([...(e.target.files ?? [])])} />
        <p className="text-xs text-muted-foreground">
          {t("Máximo 50 MB por archivo y 200 MB por entrega.")}{" "}
          {files.length > 0 && t("{n} archivo(s), {mb} MB", { n: files.length, mb: (total / 1e6).toFixed(1) })}
        </p>
        {problems.map((p) => (
          <p key={p} className="text-xs text-rose-700">
            {p}
          </p>
        ))}
      </div>
      {part !== "ortho" && (
        <div className="space-y-1.5">
          <Label htmlFor={`note-${m.id}`}>{part === "single" ? t("Nota (obligatoria)") : t("Nota (opcional)")}</Label>
          <Textarea id={`note-${m.id}`} rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("Qué se observa, condiciones del vuelo…")} />
        </div>
      )}
      {part === "ortho" && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {(["north", "south", "east", "west"] as const).map((k) => (
            <div key={k} className="space-y-1">
              <Label className="text-xs">{t(({ north: "Norte", south: "Sur", east: "Este", west: "Oeste" } as const)[k])}</Label>
              <Input type="number" step="0.000001" value={bounds[k]} onChange={(e) => setBounds({ ...bounds, [k]: Number(e.target.value) })} />
            </div>
          ))}
          <div className="space-y-1">
            <Label className="text-xs">{t("Fecha del vuelo")}</Label>
            <Input type="date" value={capturedOn} onChange={(e) => setCapturedOn(e.target.value)} />
          </div>
          <p className="col-span-full text-xs text-muted-foreground">{t("Por defecto, los límites del área de la misión. Ajústalos a los de tu ortomosaico.")}</p>
        </div>
      )}
      <Button onClick={upload} disabled={!files.length || problems.length > 0 || !!progress || (part === "single" && !note.trim())}>
        {progress ?? t("Enviar entrega")}
      </Button>
    </div>
  );
}
