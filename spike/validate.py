"""Valida las salidas de Via A con Pillow (decoder independiente):
- la imagen abre, mismas dimensiones
- pixeles IDENTICOS al original (Via A es lossless de verdad)
- sin EXIF/texto/XMP en el archivo limpio
- orientacion: antes (exif_transpose) vs despues
- proxy de Via B (re-encode Canvas-like): cuantifica la perdida en JPG/WebP
"""
import io
import math
import os

from PIL import Image, ImageChops, ImageOps, ImageStat

HERE = os.path.dirname(__file__)
FIX = os.path.join(HERE, "fixtures")
OUT = os.path.join(HERE, "out")
SENTINELS = [b"SpikeCam", b"Fixture-X100", b"SPIKE_", b"limpiador-spike"]


def sentinel_hits(path_or_bytes):
    data = path_or_bytes if isinstance(path_or_bytes, bytes) else open(path_or_bytes, "rb").read()
    return [s.decode() for s in SENTINELS if s in data]


def pixel_diff(a: Image.Image, b: Image.Image):
    """Devuelve (bytes_identicos, MAD, PSNR)."""
    if a.size != b.size or a.mode != b.mode:
        a = a.convert(b.mode)
        if a.size != b.size:
            return False, None, None
    diff = ImageChops.difference(a, b)
    stat = ImageStat.Stat(diff)
    mad = sum(stat.mean) / len(stat.mean)
    if mad == 0:
        return True, 0.0, float("inf")
    mse = mad ** 2  # aproximacion usando MAD; suficiente para el spike
    psnr = 20 * math.log10(255.0) - 10 * math.log10(mse) if mse > 0 else float("inf")
    return False, round(mad, 3), round(psnr, 1)


def check(name):
    before_path = os.path.join(FIX, name)
    after_path = os.path.join(OUT, name.replace(".", "-sin-exif.", 1) if name.count(".") == 1 else name)
    # nombres: foto-gps.jpg -> foto-gps-sin-exif.jpg
    stem, ext = os.path.splitext(name)
    after_path = os.path.join(OUT, f"{stem}-sin-exif{ext}")

    orig = Image.open(before_path); orig.load()
    clean = Image.open(after_path); clean.load()
    identical, mad, psnr = pixel_diff(orig, clean)

    exif_len = len(clean.getexif())
    hits = sentinel_hits(after_path)
    print(f"\n=== {name}")
    print(f"  tamano: {orig.size} -> {clean.size} | modo {orig.mode}->{clean.mode}")
    print(f"  Via A pixeles identicos: {identical} (MAD={mad})")
    print(f"  EXIF entries en limpio (Pillow): {exif_len} | info keys: {sorted(clean.info.keys())}")
    print(f"  sentinels en limpio: {hits or '(ninguno)'}")
    print(f"  sentinels en original: {sentinel_hits(before_path) or '(ninguno)'}")
    return orig, clean


def via_b_proxy(orig: Image.Image, name):
    """Simula Canvas toBlob re-encode: pierde metadata pero recomprime."""
    buf = io.BytesIO()
    if name.endswith(".jpg"):
        orig.convert("RGB").save(buf, format="JPEG", quality=92)
        fmt = "JPEG q92"
    elif name.endswith(".webp"):
        orig.convert("RGB").save(buf, format="WebP", quality=90)
        fmt = "WebP q90"
    elif name.endswith(".png"):
        orig.save(buf, format="PNG")  # PNG re-encode es lossless en pixeles
        fmt = "PNG (lossless esperado)"
    else:
        return
    reenc = Image.open(io.BytesIO(buf.getvalue())); reenc.load()
    identical, mad, psnr = pixel_diff(orig.convert(reenc.mode), reenc)
    print(f"  Via B proxy [{fmt}]: {len(buf.getvalue())} bytes | identicos={identical} MAD={mad} PSNR~{psnr}")
    print(f"      (encoder de escritorio, no el del navegador: orden de magnitud, no cifra exacta)")


def main():
    pairs = ["foto-gps.jpg", "foto-rotada.jpg", "foto-gps.png", "foto-gps.webp"]
    loaded = {}
    for name in pairs:
        loaded[name] = check(name)

    print("\n--- Orientacion (foto-rotada.jpg, Orientation=6) ---")
    orig, clean = loaded["foto-rotada.jpg"]
    print(f"  original crudo {orig.size} -> exif_transpose {ImageOps.exif_transpose(orig).size} (lo que 've' el visor)")
    print(f"  limpio Via A crudo {clean.size} sin EXIF -> todos los visores ven {clean.size}: SE PIERDE la rotacion")

    print("\n--- Via B (proxy re-encode) para comparar ---")
    for name in ["foto-gps.jpg", "foto-gps.png", "foto-gps.webp"]:
        print(f"\n{name}:")
        via_b_proxy(loaded[name][0], name)


if __name__ == "__main__":
    main()
