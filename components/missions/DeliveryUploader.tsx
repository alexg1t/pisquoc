"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/components/providers/session";
import { sb } from "@/lib/supabase/browser";
import { bbox } from "@/lib/geo/area";
import { kindFor, MAX_DELIVERY_BYTES, MAX_FILE_BYTES } from "@/lib/missions/files";
import { PART_LABEL } from "@/lib/missions/labels";
import type { Mission } from "@/lib/missions/types";

type Signed = { name: string; path: string; token: string };

export function DeliveryUploader({ m, part, onDone }: { m: Mission; part: "single" | "raw" | "ortho"; onDone: () => void }) {
  const s = useSession();
  const [files, setFiles] = useState<File[]>([]);
  const [note, setNote] = useState("");
  const [progress, setProgress] = useState<string | null>(null);
  const box = bbox(m.area);
  const [bounds, setBounds] = useState(box);
  const [capturedOn, setCapturedOn] = useState(new Date().toISOString().slice(0, 10));

  const problems = files
    .map((f) => (f.size > MAX_FILE_BYTES ? `${f.name}: supera 50 MB` : !kindFor(part, f.type) ? `${f.name}: formato no admitido` : null))
    .filter(Boolean) as string[];
  const total = files.reduce((n, f) => n + f.size, 0);

  async function upload() {
    if (!files.length || problems.length || total > MAX_DELIVERY_BYTES) return;
    try {
      setProgress("Preparando subida…");
      const { files: signed } = await s.authFetch<{ files: Signed[] }>(`/api/missions/${m.id}/deliveries/upload-urls`, {
        method: "POST",
        json: { part, files: files.map((f) => ({ name: f.name, mime: f.type, size: f.size })) },
      });
      for (const [i, f] of files.entries()) {
        setProgress(`Subiendo ${i + 1} de ${files.length}: ${f.name}`);
        let ok = false;
        for (let attempt = 1; attempt <= 3 && !ok; attempt++) {
          const { error } = await sb().storage.from("deliveries").uploadToSignedUrl(signed[i].path, signed[i].token, f, { contentType: f.type });
          ok = !error;
          if (error && attempt === 3) throw new Error(`No se pudo subir ${f.name}. Revisa tu conexión y reintenta.`);
        }
      }
      setProgress("Registrando la entrega y su huella…");
      await s.authFetch(`/api/missions/${m.id}/deliveries`, {
        method: "POST",
        json: {
          part,
          note,
          paths: signed.map((x) => x.path),
          ...(part === "ortho" ? { orthoBounds: bounds, orthoCapturedOn: capturedOn } : {}),
        },
      });
      toast.success("Entrega enviada. El creador tiene 72 h para revisarla.");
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
      <p className="font-medium">Subir {PART_LABEL[part]}</p>
      <div className="space-y-1.5">
        <Label htmlFor={`files-${m.id}`}>
          {part === "ortho" ? "Ortomosaico en versión web (PNG, JPG o WebP)" : part === "raw" ? "Imágenes crudas del vuelo" : "Fotos, videos o un informe"}
        </Label>
        <Input id={`files-${m.id}`} type="file" multiple={part !== "ortho"} onChange={(e) => setFiles([...(e.target.files ?? [])])} />
        <p className="text-xs text-muted-foreground">
          Máximo 50 MB por archivo y 200 MB por entrega. {files.length > 0 && `${files.length} archivo(s), ${(total / 1e6).toFixed(1)} MB`}
        </p>
        {problems.map((p) => (
          <p key={p} className="text-xs text-rose-700">
            {p}
          </p>
        ))}
      </div>
      {part !== "ortho" && (
        <div className="space-y-1.5">
          <Label htmlFor={`note-${m.id}`}>Nota {part === "single" ? "(obligatoria)" : "(opcional)"}</Label>
          <Textarea id={`note-${m.id}`} rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Qué se observa, condiciones del vuelo…" />
        </div>
      )}
      {part === "ortho" && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {(["north", "south", "east", "west"] as const).map((k) => (
            <div key={k} className="space-y-1">
              <Label className="text-xs">{{ north: "Norte", south: "Sur", east: "Este", west: "Oeste" }[k]}</Label>
              <Input type="number" step="0.000001" value={bounds[k]} onChange={(e) => setBounds({ ...bounds, [k]: Number(e.target.value) })} />
            </div>
          ))}
          <div className="space-y-1">
            <Label className="text-xs">Fecha del vuelo</Label>
            <Input type="date" value={capturedOn} onChange={(e) => setCapturedOn(e.target.value)} />
          </div>
          <p className="col-span-full text-xs text-muted-foreground">Por defecto, los límites del área de la misión. Ajústalos a los de tu ortomosaico.</p>
        </div>
      )}
      <Button onClick={upload} disabled={!files.length || problems.length > 0 || !!progress || (part === "single" && !note.trim())}>
        {progress ?? "Enviar entrega"}
      </Button>
    </div>
  );
}
