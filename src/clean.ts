// Via A: borrado binario de segmentos/chunks (lossless). Mismo algoritmo que spike/strip.mjs.

export type ImageFormat = "jpeg" | "png" | "webp";

export interface StripResult {
  bytes: Uint8Array;
  format: ImageFormat;
  removed: string[];
  animated?: boolean;
}

const dec = new TextDecoder("ascii");

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

export function detectFormat(bytes: Uint8Array): ImageFormat | "unknown" {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8) return "jpeg";
  if (
    bytes.length > 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  )
    return "png";
  if (
    bytes.length > 12 &&
    dec.decode(bytes.subarray(0, 4)) === "RIFF" &&
    dec.decode(bytes.subarray(8, 12)) === "WEBP"
  )
    return "webp";
  return "unknown";
}

const JPEG_REMOVE = new Map<number, string>([
  [0xe0, "APP0/JFIF (puede llevar thumbnail)"],
  [0xe1, "APP1 EXIF/XMP"],
  [0xec, "APP12"],
  [0xed, "APP13 Photoshop/IPTC"],
  [0xfe, "COM comentario"],
]);

export function stripJpeg(bytes: Uint8Array): Omit<StripResult, "format"> {
  if (bytes.length < 2 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new Error("JPEG inválido: no comienza con SOI");
  }
  const removed: string[] = [];
  const parts: Uint8Array[] = [bytes.subarray(0, 2)]; // SOI
  let pos = 2;
  while (pos < bytes.length) {
    if (bytes[pos] !== 0xff) throw new Error(`JPEG: byte inesperado en ${pos}`);
    let p = pos;
    while (p < bytes.length && bytes[p] === 0xff) p++;
    if (p >= bytes.length) throw new Error("JPEG: marcador truncado");
    const marker = bytes[p];
    const markerStart = p - 1;

    if (marker === 0xda) {
      // SOS: desde acá es el escaneo comprimido, se copia todo tal cual.
      parts.push(bytes.subarray(markerStart));
      return { bytes: concat(parts), removed };
    }
    if (marker === 0xd9) {
      parts.push(bytes.subarray(markerStart, p + 1));
      break;
    }
    // Marcadores standalone (sin longitud): TEM, RST0-7
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      parts.push(bytes.subarray(markerStart, p + 1));
      pos = p + 1;
      continue;
    }
    if (p + 2 >= bytes.length) throw new Error("JPEG: segmento truncado");
    const len = (bytes[p + 1] << 8) | bytes[p + 2];
    const end = p + 1 + len;
    if (end > bytes.length) throw new Error("JPEG: segmento truncado");

    let drop = JPEG_REMOVE.has(marker);
    if (marker === 0xe2) {
      // APP2: quitar MPF, conservar ICC_PROFILE (perfil de color, no es dato personal)
      const payloadStart = p + 3;
      if (dec.decode(bytes.subarray(payloadStart, Math.min(payloadStart + 4, end))) === "MPF\0") {
        drop = true;
        removed.push("APP2/MPF");
      }
    }
    if (drop) removed.push(JPEG_REMOVE.get(marker) ?? `APP2 marker 0x${marker.toString(16)}`);
    else parts.push(bytes.subarray(markerStart, end));
    pos = end;
  }
  return { bytes: concat(parts), removed };
}

const PNG_DROP = new Set(["eXIf", "tEXt", "iTXt", "zTXt", "tIME"]);

export function stripPng(bytes: Uint8Array): Omit<StripResult, "format"> {
  const removed: string[] = [];
  const parts: Uint8Array[] = [bytes.subarray(0, 8)]; // firma
  let pos = 8;
  let sawIend = false;
  while (pos < bytes.length) {
    if (pos + 8 > bytes.length) throw new Error("PNG: chunk truncado");
    const len =
      ((bytes[pos] << 24) | (bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3]) >>> 0;
    const type = dec.decode(bytes.subarray(pos + 4, pos + 8));
    const end = pos + 12 + len;
    if (end > bytes.length) throw new Error(`PNG: chunk ${type} truncado`);
    if (PNG_DROP.has(type)) removed.push(type);
    else parts.push(bytes.subarray(pos, end)); // CRC intacto: el chunk no cambia
    pos = end;
    if (type === "IEND") {
      sawIend = true;
      break;
    }
  }
  if (!sawIend) throw new Error("PNG: falta IEND");
  return { bytes: concat(parts), removed };
}

const WEBP_FLAG_EXIF = 0x08;
const WEBP_FLAG_XMP = 0x04;

export function stripWebp(bytes: Uint8Array): Omit<StripResult, "format"> {
  const removed: string[] = [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const parts: Uint8Array[] = [];
  let pos = 12; // despues de RIFF+size+WEBP
  let animated = false;
  while (pos + 8 <= bytes.length) {
    const fourcc = dec.decode(bytes.subarray(pos, pos + 4));
    const size = view.getUint32(pos + 4, true);
    const dataStart = pos + 8;
    const dataEnd = dataStart + size;
    if (dataEnd > bytes.length) throw new Error(`WebP: chunk ${fourcc} truncado`);
    const paddedEnd = dataEnd + (size % 2);

    if (fourcc === "EXIF" || fourcc === "XMP ") {
      removed.push(fourcc);
    } else if (fourcc === "ANMF") {
      animated = true;
      parts.push(bytes.subarray(pos, paddedEnd));
    } else if (fourcc === "VP8X") {
      // Limpiar bits EXIF/XMP de los feature flags, el resto intacto
      const chunk = Uint8Array.from(bytes.subarray(pos, paddedEnd));
      chunk[8] &= ~(WEBP_FLAG_EXIF | WEBP_FLAG_XMP);
      parts.push(chunk);
    } else {
      parts.push(bytes.subarray(pos, paddedEnd));
    }
    pos = paddedEnd;
  }
  if (pos < bytes.length && pos + 8 > bytes.length) {
    throw new Error("WebP: cola truncada");
  }
  const body = concat([bytes.subarray(8, 12), ...parts]); // "WEBP" + chunks
  const header = new Uint8Array(8);
  header.set(bytes.subarray(0, 4)); // RIFF
  new DataView(header.buffer).setUint32(4, body.length, true); // size = 4 + chunks
  return { bytes: concat([header, body]), removed, animated };
}

export function stripImage(bytes: Uint8Array): StripResult {
  const format = detectFormat(bytes);
  if (format === "jpeg") return { format, ...stripJpeg(bytes) };
  if (format === "png") return { format, ...stripPng(bytes) };
  if (format === "webp") return { format, ...stripWebp(bytes) };
  throw new Error(`Formato no soportado. Aceptamos JPG, PNG y WebP.`);
}

export function isWebpAnimated(bytes: Uint8Array): boolean {
  if (detectFormat(bytes) !== "webp") return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 12;
  while (pos + 8 <= bytes.length) {
    const fourcc = dec.decode(bytes.subarray(pos, pos + 4));
    if (fourcc === "ANMF") return true;
    const size = view.getUint32(pos + 4, true);
    pos = pos + 8 + size + (size % 2);
  }
  return false;
}
