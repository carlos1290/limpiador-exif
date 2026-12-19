// Via B (respaldo): re-codifica con Canvas. Quita metadata SIEMPRE y hornea
// la orientación visual usando createImageBitmap({ imageOrientation: "from-image" }).
// Contra: recomprime (pérdida leve en JPG/WebP). Solo se usa cuando la vía A
// no es segura: orientación EXIF no-normal o parseo binario fallido.

export interface CanvasCleanResult {
  bytes: Uint8Array;
  mime: string;
  recompressed: true;
  quality: number | null;
}

const MIME: Record<string, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export async function cleanWithCanvas(
  file: File | Blob,
  format: "jpeg" | "png" | "webp",
  quality = 0.92,
): Promise<CanvasCleanResult> {
  const mime = MIME[format];
  // imageOrientation: "from-image" aplica la rotación EXIF a los píxeles.
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No se pudo crear el contexto de canvas");
    ctx.drawImage(bitmap, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("No se pudo exportar la imagen"))),
        mime,
        format === "png" ? undefined : quality,
      );
    });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return { bytes, mime, recompressed: true, quality: format === "png" ? null : quality };
  } finally {
    bitmap.close();
  }
}
