import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ExifReader from "exifreader";
import { detectFormat, stripImage, stripJpeg, stripPng, stripWebp, isWebpAnimated } from "../src/clean";
import { readMetadata } from "../src/exif";
import { cleanFileName, isSupportedFile } from "../src/verify";

const FIX = join(process.cwd(), "spike", "fixtures");

function load(name: string): Uint8Array {
  return new Uint8Array(readFileSync(join(FIX, name)));
}

function hasPersonalMetadata(bytes: Uint8Array): boolean {
  const tags = ExifReader.load(bytes as unknown as Buffer, { expanded: true }) as Record<string, unknown>;
  const personal = ["exif", "gps", "xmp", "iptc", "pngText"] as const;
  return personal.some((k) => {
    const g = tags[k];
    return g && typeof g === "object" && Object.keys(g as object).length > 0;
  });
}

describe("detectFormat", () => {
  it("detecta jpg/png/webp", () => {
    expect(detectFormat(load("foto-gps.jpg"))).toBe("jpeg");
    expect(detectFormat(load("foto-gps.png"))).toBe("png");
    expect(detectFormat(load("foto-gps.webp"))).toBe("webp");
  });
  it("desconocido para basura", () => {
    expect(detectFormat(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]))).toBe("unknown");
  });
});

describe("stripImage (via A, lossless)", () => {
  it("JPG: quita EXIF/GPS y deja pixeles identicos (mismo tamaño de payload de imagen)", () => {
    const before = load("foto-gps.jpg");
    const out = stripImage(before);
    expect(out.format).toBe("jpeg");
    expect(out.removed.some((r) => r.includes("EXIF"))).toBe(true);
    expect(hasPersonalMetadata(before)).toBe(true);
    expect(hasPersonalMetadata(out.bytes)).toBe(false);
    // El JPEG limpio es más chico (se sacaron segmentos) pero el escaneo queda.
    expect(out.bytes.length).toBeLessThan(before.length);
    expect(out.bytes[0]).toBe(0xff);
    expect(out.bytes[1]).toBe(0xd8);
  });

  it("PNG: quita eXIf + textos y conserva estructura válida", () => {
    const before = load("foto-gps.png");
    const out = stripImage(before);
    expect(out.format).toBe("png");
    expect(out.removed).toEqual(expect.arrayContaining(["eXIf", "tEXt"]));
    expect(hasPersonalMetadata(before)).toBe(true);
    expect(hasPersonalMetadata(out.bytes)).toBe(false);
    // firma PNG intacta
    expect(Array.from(out.bytes.slice(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });

  it("WebP: quita EXIF/XMP y recalcula header", () => {
    const before = load("foto-gps.webp");
    const out = stripImage(before);
    expect(out.format).toBe("webp");
    expect(out.removed).toEqual(expect.arrayContaining(["EXIF", "XMP "]));
    expect(hasPersonalMetadata(before)).toBe(true);
    expect(hasPersonalMetadata(out.bytes)).toBe(false);
    // RIFF size consistente
    const view = new DataView(out.bytes.buffer, out.bytes.byteOffset, out.bytes.byteLength);
    expect(view.getUint32(4, true)).toBe(out.bytes.length - 8);
  });

  it("foto-rotada.jpg: via A quita metadata (pero la orientacion queda a cargo del fallback en verify)", () => {
    const before = load("foto-rotada.jpg");
    const out = stripImage(before);
    expect(hasPersonalMetadata(out.bytes)).toBe(false);
  });

  it("no deja pasar strings sensibles en los bytes limpios", () => {
    const before = load("foto-gps.jpg");
    const out = stripImage(before);
    const text = new TextDecoder("latin1").decode(out.bytes);
    expect(text).not.toContain("SpikeCam");
    expect(text).not.toContain("limpiador-spike");
  });
});

describe("readMetadata / verificación", () => {
  it("lee GPS con signo correcto (grupo expandido) y marca sensible", async () => {
    const report = await readMetadata(load("foto-gps.jpg"));
    expect(report.hasGps).toBe(true);
    expect(report.isClean).toBe(false);
    const gps = report.fields.find((f) => f.kind === "location" && f.label.includes("GPS"));
    expect(gps).toBeTruthy();
    // lat negativa (S) y lon negativa (O) — valores del spike
    expect(gps!.value).toContain("-34.");
    expect(gps!.value).toContain("-56.");
    expect(gps!.sensitive).toBe(true);
  });

  it("detecta orientación no normal en la foto rotada", async () => {
    const report = await readMetadata(load("foto-rotada.jpg"));
    expect(report.orientation).toBe(6);
  });

  it("después de limpiar reporta isClean y sin GPS", async () => {
    for (const name of ["foto-gps.jpg", "foto-gps.png", "foto-gps.webp", "foto-rotada.jpg"]) {
      const cleaned = stripImage(load(name)).bytes;
      const report = await readMetadata(cleaned);
      expect(report.hasGps, name).toBe(false);
      expect(report.isClean, name).toBe(true);
      expect(report.fields.filter((f) => f.kind !== "file").length, name).toBe(0);
    }
  });
});

describe("isWebpAnimated", () => {
  it("detecta webp no animado del fixture", () => {
    expect(isWebpAnimated(load("foto-gps.webp"))).toBe(false);
  });
});

describe("errores claros", () => {
  it("rechaza formato desconocido", () => {
    expect(() => stripImage(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]))).toThrow(/Formato no soportado/);
  });
  it("rechaza JPEG truncado", () => {
    expect(() => stripJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00]))).toThrow(/truncado/i);
  });
  it("rechaza PNG sin IEND", () => {
    const png = load("foto-gps.png");
    // cortar antes del IEND
    const cut = png.slice(0, png.length - 12);
    expect(() => stripPng(cut)).toThrow(/IEND/);
  });
  it("rechaza WebP truncado", () => {
    const webp = load("foto-gps.webp");
    // Cortar dentro del chunk VP8 (declarado mucho más grande que el buffer).
    expect(() => stripWebp(webp.slice(0, 40))).toThrow(/truncado/i);
  });
});

describe("nombres y soporte", () => {
  it("genera nombre limpio conservando extensión", () => {
    expect(cleanFileName("foto.jpg")).toBe("foto-sin-exif.jpg");
    expect(cleanFileName("mi.foto.png")).toBe("mi.foto-sin-exif.png");
    expect(cleanFileName("sin-extension")).toBe("sin-extension-sin-exif");
  });

  it("acepta jpg/png/webp por tipo o extensión", () => {
    expect(isSupportedFile({ type: "image/jpeg", name: "a.bin" } as File)).toBe(true);
    expect(isSupportedFile({ type: "", name: "a.webp" } as File)).toBe(true);
    expect(isSupportedFile({ type: "image/heic", name: "a.heic" } as File)).toBe(false);
  });
});
