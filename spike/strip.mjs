// Prototipo Fase 0 — Via A: borrado binario de segmentos/chunks (lossless).
// JS puro sobre Uint8Array: mismo codigo usable en el navegador tal cual.

const dec = new TextDecoder("ascii");

function concat(parts) {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

export function detectFormat(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "jpeg";
  if (
    bytes.length > 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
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

const JPEG_REMOVE = new Map([
  [0xe0, "APP0/JFIF (puede llevar thumbnail)"],
  [0xe1, "APP1 EXIF/XMP"],
  [0xec, "APP12"],
  [0xed, "APP13 Photoshop/IPTC"],
  [0xfe, "COM comentario"],
]);

export function stripJpeg(bytes) {
  const removed = [];
  const parts = [bytes.subarray(0, 2)]; // SOI
  let pos = 2;
  while (pos < bytes.length) {
    // Buscar el 0xFF que abre el marcador (puede haber 0xFF de relleno)
    if (bytes[pos] !== 0xff) throw new Error(`JPEG: byte inesperado en ${pos}`);
    let p = pos;
    while (bytes[p] === 0xff) p++;
    const marker = bytes[p];
    const markerStart = p - 1;

    if (marker === 0xda) {
      // SOS: desde aca es el escaneo comprimido, se copia todo tal cual.
      parts.push(bytes.subarray(markerStart));
      return { bytes: concat(parts), removed };
    }
    if (marker === 0xd9) {
      parts.push(bytes.subarray(markerStart, p + 1));
      break;
    }
    // Marcadores standalone (sin longitud): TEM, RST0-7, SOI duplicado
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      parts.push(bytes.subarray(markerStart, p + 1));
      pos = p + 1;
      continue;
    }
    const len = (bytes[p + 1] << 8) | bytes[p + 2];
    const end = p + 1 + len; // markerStart + 2 + len
    if (end > bytes.length) throw new Error("JPEG: segmento truncado");

    let drop = JPEG_REMOVE.has(marker);
    if (marker === 0xe2) {
      // APP2: quitar MPF, conservar ICC_PROFILE (perfil de color, no es dato personal)
      const payloadStart = p + 3;
      if (dec.decode(bytes.subarray(payloadStart, payloadStart + 4)) === "MPF\0") {
        drop = true;
        removed.push("APP2/MPF");
      }
    }
    if (drop) removed.push(JPEG_REMOVE.get(marker) ?? `APP2 marker ${marker.toString(16)}`);
    else parts.push(bytes.subarray(markerStart, end));
    pos = end;
  }
  return { bytes: concat(parts), removed };
}

const PNG_DROP = new Set(["eXIf", "tEXt", "iTXt", "zTXt", "tIME"]);

export function stripPng(bytes) {
  const removed = [];
  const parts = [bytes.subarray(0, 8)]; // firma
  let pos = 8;
  let sawIend = false;
  while (pos < bytes.length) {
    const len = (bytes[pos] << 24) | (bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3];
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

export function stripWebp(bytes) {
  const removed = [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const parts = [];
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
  const body = concat([bytes.subarray(8, 12), ...parts]); // "WEBP" + chunks
  const header = new Uint8Array(8);
  header.set(bytes.subarray(0, 4)); // RIFF
  new DataView(header.buffer).setUint32(4, body.length, true); // size = 4 + chunks
  return { bytes: concat([header, body]), removed, animated };
}

export function stripImage(bytes) {
  const fmt = detectFormat(bytes);
  if (fmt === "jpeg") return { format: fmt, ...stripJpeg(bytes) };
  if (fmt === "png") return { format: fmt, ...stripPng(bytes) };
  if (fmt === "webp") return { format: fmt, ...stripWebp(bytes) };
  throw new Error(`Formato no soportado en spike: ${fmt}`);
}
