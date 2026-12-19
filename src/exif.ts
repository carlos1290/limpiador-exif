import ExifReader from "exifreader";

export interface MetadataField {
  label: string;
  value: string;
  kind: "location" | "camera" | "capture" | "file";
  sensitive?: boolean;
}

export interface MetadataReport {
  fields: MetadataField[];
  hasGps: boolean;
  orientation: number | null; // 1=normal; 6=90CW, 3=180, 8=270CW etc.
  isClean: boolean;
}

type Tags = Record<string, unknown>;

function getDesc(tags: Tags, group: string | null, key: string): string | undefined {
  const g = (group ? (tags[group] as Tags | undefined) : tags) as Tags | undefined;
  if (!g) return undefined;
  const t = g[key] as { description?: unknown; value?: unknown } | undefined;
  if (!t) return undefined;
  const v = t.description ?? t.value;
  if (v === undefined || v === null) return undefined;
  if (Array.isArray(v)) return v.map(String).join(", ");
  return String(v);
}

function getGpsCoord(tags: Tags, axis: "Latitude" | "Longitude"): number | undefined {
  const gps = tags["gps"] as Tags | undefined;
  const t = gps?.[axis] as { description?: unknown } | number | undefined;
  if (t === undefined || t === null) return undefined;
  if (typeof t === "number") return t;
  if (typeof t === "object" && "description" in t) {
    const d = (t as { description?: unknown }).description;
    if (typeof d === "number") return d;
    const n = Number(d);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function formatCoord(lat: number, lon: number): string {
  const fmt = (v: number, pos: string, neg: string) => {
    const dir = v >= 0 ? pos : neg;
    const a = Math.abs(v);
    const deg = Math.floor(a);
    const minf = (a - deg) * 60;
    const min = Math.floor(minf);
    const sec = ((minf - min) * 60).toFixed(2);
    return `${deg}° ${min}' ${sec}" ${dir} (${v.toFixed(6)})`;
  };
  return `${fmt(lat, "N", "S")} · ${fmt(lon, "E", "O")}`;
}

function readOrientation(tags: Tags): number | null {
  const t = (tags["exif"] as Tags | undefined)?.["Orientation"] ?? tags["Orientation"];
  if (!t || typeof t !== "object") return null;
  const v = (t as { value?: unknown }).value;
  const n = typeof v === "number" ? v : Array.isArray(v) ? Number(v[0]) : NaN;
  return Number.isFinite(n) && n >= 1 && n <= 8 ? n : null;
}

export async function readMetadata(bytes: Uint8Array): Promise<MetadataReport> {
  let tags: Tags = {};
  try {
    tags = ExifReader.load(bytes, { expanded: true }) as unknown as Tags;
  } catch {
    // archivo sin metadata legible o formato raro: tratamos como "limpio" a efectos de EXIF
  }

  const fields: MetadataField[] = [];
  const add = (label: string, value: string | undefined, kind: MetadataField["kind"], sensitive = false) => {
    if (!value || value === "undefined" || value === "null" || value.trim() === "") return;
    fields.push({ label, value, kind, sensitive });
  };

  // Cámara
  add("Fabricante", getDesc(tags, "exif", "Make") ?? getDesc(tags, null, "Make"), "camera");
  add("Modelo", getDesc(tags, "exif", "Model") ?? getDesc(tags, null, "Model"), "camera");
  add("Software", getDesc(tags, "exif", "Software") ?? getDesc(tags, null, "Software"), "camera");
  add("Lente", getDesc(tags, "exif", "LensModel"), "camera");

  // Captura
  add("Fecha/hora", getDesc(tags, "exif", "DateTimeOriginal") ?? getDesc(tags, "exif", "DateTime"), "capture");
  add("ISO", getDesc(tags, "exif", "ISOSpeedRatings") ?? getDesc(tags, "exif", "ISO"), "capture");
  add("Apertura", getDesc(tags, "exif", "FNumber"), "capture");
  add("Exposición", getDesc(tags, "exif", "ExposureTime"), "capture");
  add("Distancia focal", getDesc(tags, "exif", "FocalLength"), "capture");

  // Ubicación (desde grupo gps expandido: ya viene con signo correcto)
  const lat = getGpsCoord(tags, "Latitude");
  const lon = getGpsCoord(tags, "Longitude");
  const hasGps = typeof lat === "number" && typeof lon === "number" && Number.isFinite(lat) && Number.isFinite(lon);
  if (hasGps) {
    add("Ubicación (GPS)", formatCoord(lat as number, lon as number), "location", true);
    const alt = getDesc(tags, "gps", "Altitude");
    if (alt) add("Altitud", alt, "location", true);
  }

  // Orientación (dato de captura, relevante para el fallback)
  const orientation = readOrientation(tags);
  if (orientation && orientation !== 1) {
    add("Orientación", `código ${orientation} (la imagen se muestra rotada por EXIF)`, "capture");
  }

  // Nota: evitamos duplicar "tiene metadata" si solo hay grupos vacíos.
  const personalKinds = new Set(["location", "camera", "capture"]);
  const isClean = !fields.some((f) => personalKinds.has(f.kind));

  return { fields, hasGps, orientation, isClean };
}

export function fileKindLabel(type: string, name: string): string {
  const t = type.toLowerCase();
  if (t.includes("jpeg") || t.includes("jpg")) return "JPEG";
  if (t.includes("png")) return "PNG";
  if (t.includes("webp")) return "WebP";
  const ext = name.split(".").pop()?.toLowerCase();
  if (ext === "jpg" || ext === "jpeg") return "JPEG";
  if (ext === "png") return "PNG";
  if (ext === "webp") return "WebP";
  return type || ext?.toUpperCase() || "desconocido";
}
