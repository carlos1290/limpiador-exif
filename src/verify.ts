import { readMetadata, type MetadataReport } from "./exif";
import { stripImage, detectFormat, isWebpAnimated, type StripResult } from "./clean";
import { cleanWithCanvas } from "./canvas-clean";

export type CleanMethod = "binary" | "canvas";

export interface CleanOutput {
  originalBytes: Uint8Array;
  cleanBytes: Uint8Array;
  before: MetadataReport;
  after: MetadataReport;
  format: "jpeg" | "png" | "webp";
  method: CleanMethod;
  reason: string;
  removed: string[];
  sizeBefore: number;
  sizeAfter: number;
}

const ACCEPT = new Set(["image/jpeg", "image/png", "image/webp"]);

export function isSupportedFile(file: File): boolean {
  if (ACCEPT.has(file.type)) return true;
  const ext = file.name.split(".").pop()?.toLowerCase();
  return ext === "jpg" || ext === "jpeg" || ext === "png" || ext === "webp";
}

export async function cleanFile(file: File): Promise<CleanOutput> {
  const originalBytes = new Uint8Array(await file.arrayBuffer());
  const format = detectFormat(originalBytes);
  if (format === "unknown") {
    throw new Error("Formato no soportado. Aceptamos JPG, PNG y WebP (no HEIC/AVIF por ahora).");
  }
  if (format === "webp" && isWebpAnimated(originalBytes)) {
    throw new Error("Este WebP es animado. Por seguridad no lo modificamos (podríamos romper la animación).");
  }

  const before = await readMetadata(originalBytes);

  // Decisión de vía (Fase 0): A por defecto; B si hay orientación != 1 o si A falla.
  let cleanBytes: Uint8Array;
  let method: CleanMethod;
  let reason: string;
  let removed: string[] = [];

  const needsOrientationBake = before.orientation !== null && before.orientation !== 1;
  if (needsOrientationBake) {
    const r = await cleanWithCanvas(file, format);
    cleanBytes = r.bytes;
    method = "canvas";
    reason = "La foto tiene orientación EXIF: se re-codificó para que se vea derecha sin la metadata (leve recompresión).";
  } else {
    try {
      const r: StripResult = stripImage(originalBytes);
      cleanBytes = r.bytes;
      method = "binary";
      removed = r.removed;
      reason = removed.length
        ? "Metadata eliminada quitando los bloques internos. Los píxeles no se tocaron."
        : "No se encontró metadata para quitar. Los píxeles no se tocaron.";
    } catch (e) {
      // Fallback honesto: si el parseo binario falla, re-codificamos.
      const r = await cleanWithCanvas(file, format);
      cleanBytes = r.bytes;
      method = "canvas";
      reason = "El archivo tenía una estructura inusual; se re-codificó para limpiar la metadata (leve recompresión).";
    }
  }

  const after = await readMetadata(cleanBytes);
  return {
    originalBytes,
    cleanBytes,
    before,
    after,
    format,
    method,
    reason,
    removed,
    sizeBefore: originalBytes.byteLength,
    sizeAfter: cleanBytes.byteLength,
  };
}

export function cleanFileName(name: string): string {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return `${name}-sin-exif`;
  return `${name.slice(0, dot)}-sin-exif${name.slice(dot)}`;
}
