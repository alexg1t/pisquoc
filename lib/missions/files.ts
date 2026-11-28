// Archivos de entrega permitidos (data-model.md: delivery_files.kind/mime/size_bytes; FR-021)
export const MAX_FILE_BYTES = 50 * 1024 * 1024; // límite del plan gratis de Supabase
export const MAX_DELIVERY_BYTES = 200 * 1024 * 1024;

export const ALLOWED: Record<string, string[]> = {
  photo: ["image/jpeg", "image/png", "image/webp"],
  video: ["video/mp4", "video/quicktime", "video/webm"],
  raw_image: ["image/jpeg", "image/png", "image/tiff"],
  ortho_image: ["image/png", "image/jpeg", "image/webp"],
  report: ["application/pdf", "text/plain"],
};

export const PART_KINDS: Record<"single" | "raw" | "ortho", string[]> = {
  single: ["photo", "video", "report"],
  raw: ["raw_image", "photo", "report"],
  ortho: ["ortho_image", "report"],
};

export function kindFor(part: "single" | "raw" | "ortho", mime: string): string | null {
  return PART_KINDS[part].find((k) => ALLOWED[k].includes(mime)) ?? null;
}
