// Fase 0 runner: lee fixtures con exifreader, aplica Via A, re-lee y reporta.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, basename } from "node:path";
import { fileURLToPath } from "node:url";
import ExifReader from "exifreader";
import { stripImage } from "./strip.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const fixturesDir = join(here, "fixtures");
const outDir = join(here, "out");
mkdirSync(outDir, { recursive: true });

const SENTINELS = ["SpikeCam", "Fixture-X100", "SPIKE_", "limpiador-spike"];
const WATCH = [
  "Make", "Model", "Software", "DateTimeOriginal", "ISOSpeedRatings",
  "FNumber", "ExposureTime", "FocalLength", "Orientation",
  "GPSLatitude", "GPSLongitude", "GPSAltitude",
];

function summarize(bytes) {
  let tags = {};
  let error = null;
  try {
    tags = ExifReader.load(bytes, { expanded: true }) ?? {};
  } catch (e) {
    error = String(e.message || e);
  }
  const flat = {};
  for (const key of WATCH) {
    const t = tags[key] ?? tags.exif?.[key] ?? tags.gps?.[key];
    if (t) flat[key] = t.description ?? t.value;
  }
  const groups = Object.keys(tags).filter(
    (k) => tags[k] && typeof tags[k] === "object" && !Array.isArray(tags[k])
  );
  return {
    error,
    watched: flat,
    groups,
    gpsGroupKeys: tags.gps ? Object.keys(tags.gps) : [],
    sentinelsFound: SENTINELS.filter((s) => bytes.includes(Buffer.from(s))),
  };
}

const files = ["foto-gps.jpg", "foto-rotada.jpg", "foto-gps.png", "foto-gps.webp"];
const results = [];

for (const name of files) {
  const before = readFileSync(join(fixturesDir, name));
  const afterInfo = stripImage(Uint8Array.from(before));
  const after = Buffer.from(afterInfo.bytes);
  const outName = name.replace(/(\.\w+)$/, "-sin-exif$1");
  writeFileSync(join(outDir, outName), after);

  const sBefore = summarize(before);
  const sAfter = summarize(after);
  const row = {
    file: name,
    format: afterInfo.format,
    sizeBefore: before.length,
    sizeAfter: after.length,
    removed: afterInfo.removed,
    ...(afterInfo.animated !== undefined ? { animatedWebp: afterInfo.animated } : {}),
    before: sBefore,
    after: sAfter,
  };
  results.push(row);

  console.log(`\n=== ${name} (${row.format}) ${before.length} -> ${after.length} bytes`);
  console.log("  eliminado:", afterInfo.removed.join(", ") || "(nada)");
  console.log("  ANTES watched:", JSON.stringify(sBefore.watched));
  console.log("  ANTES grupos:", sBefore.groups.join(","), "| gps keys:", sBefore.gpsGroupKeys.join(","));
  console.log("  ANTES sentinels:", sBefore.sentinelsFound.join(",") || "(ninguno)");
  console.log("  DESPUES watched:", JSON.stringify(sAfter.watched));
  console.log("  DESPUES grupos:", sAfter.groups.join(","), "| gps keys:", sAfter.gpsGroupKeys.join(","));
  console.log("  DESPUES sentinels:", sAfter.sentinelsFound.join(",") || "(ninguno)", sAfter.error ? `error: ${sAfter.error}` : "");
}

writeFileSync(join(here, "RESULTS.json"), JSON.stringify(results, null, 2));
console.log("\nRESULTS.json escrito en spike/");
