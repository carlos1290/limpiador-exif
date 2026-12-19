"""Genera fixtures sinteticas con metadata conocida (GPS inventado).

Requiere: pip install pillow piexif
Salida: spike/fixtures/*.jpg|png|webp
"""
import os

import piexif
from PIL import Image, ImageDraw, ImageOps
from PIL.PngImagePlugin import PngInfo

OUT = os.path.join(os.path.dirname(__file__), "fixtures")
os.makedirs(OUT, exist_ok=True)

# GPS inventado (no es una ubicacion real de nadie): -34.9058, -56.1918
# DMS: 34g 54' 20.88"S , 56g 11' 30.48"W
GPS_IFD = {
    piexif.GPSIFD.GPSVersionID: (2, 3, 0, 0),
    piexif.GPSIFD.GPSLatitudeRef: "S",
    piexif.GPSIFD.GPSLatitude: ((34, 1), (54, 1), (2088, 100)),
    piexif.GPSIFD.GPSLongitudeRef: "W",
    piexif.GPSIFD.GPSLongitude: ((56, 1), (11, 1), (3048, 100)),
    piexif.GPSIFD.GPSAltitudeRef: 1,  # bajo el nivel del mar (convencion)
    piexif.GPSIFD.GPSAltitude: ((150, 1),),
}


def exif_bytes(orientation=1):
    zeroth = {
        piexif.ImageIFD.Make: "SpikeCam",
        piexif.ImageIFD.Model: "Fixture-X100",
        piexif.ImageIFD.Software: "limpiador-spike 1.0",
        piexif.ImageIFD.Orientation: orientation,
        piexif.ImageIFD.DateTime: "2024:05:17 10:30:45",
    }
    exif = {
        piexif.ExifIFD.DateTimeOriginal: "2024:05:17 10:30:45",
        piexif.ExifIFD.ISOSpeedRatings: 200,
        piexif.ExifIFD.FNumber: (28, 10),
        piexif.ExifIFD.ExposureTime: (1, 125),
        piexif.ExifIFD.FocalLength: (35, 1),
    }
    return piexif.dump({"0th": zeroth, "Exif": exif, "GPS": GPS_IFD, "1st": {}, "thumbnail": None})


def base_image():
    """Imagen determinista 320x240: gradiente + formas asimetricas."""
    img = Image.new("RGB", (320, 240))
    px = img.load()
    for y in range(240):
        for x in range(320):
            px[x, y] = (x % 256, y % 256, (x + y) % 256)
    d = ImageDraw.Draw(img)
    d.rectangle([10, 10, 90, 70], fill=(255, 0, 0))       # rojo arriba-izquierda
    d.ellipse([200, 140, 300, 220], fill=(0, 0, 255))     # azul abajo-derecha
    d.rectangle([140, 100, 180, 140], fill=(255, 255, 0))
    return img


def main():
    img = base_image()
    exif = exif_bytes(orientation=1)

    # --- JPG con EXIF completo + comentario COM ---
    img.save(
        os.path.join(OUT, "foto-gps.jpg"),
        quality=92,
        exif=exif,
        comment=b"SPIKE_COMMENT_DO_NOT_SHIP",
    )

    # --- JPG orientado: pixeles crudos 320x240 pero Orientation=6 ---
    img.save(
        os.path.join(OUT, "foto-rotada.jpg"),
        quality=92,
        exif=exif_bytes(orientation=6),
    )

    # --- PNG con EXIF (eXIf) + textos tEXt ---
    pnginfo = PngInfo()
    pnginfo.add_text("Title", "SPIKE_PNG_TITLE")
    pnginfo.add_text("Author", "SpikeCam Fixture")
    pnginfo.add_text("Comment", "SPIKE_PNG_COMMENT")
    try:
        pnginfo.add_itxt("Description", "SPIKE_PNG_ITXT", lang="es", tkey="Descripcion")
    except Exception as e:  # versiones viejas de Pillow
        print(f"iTXt omitido: {e}")
    img.save(os.path.join(OUT, "foto-gps.png"), pnginfo=pnginfo, exif=exif)

    # --- WebP con EXIF (+ XMP si Pillow lo acepta) ---
    kwargs = dict(quality=90, exif=exif, lossless=False)
    xmp = (
        b'<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
        b'<rdf:Description rdf:about="" xmlns:tiff="http://ns.adobe.com/tiff/1.0/" tiff:Model="SPIKE_XMP_MODEL"/>'
        b"</rdf:RDF></x:xmpmeta>"
    )
    try:
        img.save(os.path.join(OUT, "foto-gps.webp"), xmp=xmp, **kwargs)
        print("WebP: XMP incluido")
    except TypeError as e:
        print(f"WebP sin XMP (Pillow no acepta xmp=): {e}")
        img.save(os.path.join(OUT, "foto-gps.webp"), **kwargs)

    # Control transpuesto para el test de orientacion
    print("Orientation=6, transposed size:", ImageOps.exif_transpose(img).size if False else "(ver validate.py)")

    for name in sorted(os.listdir(OUT)):
        path = os.path.join(OUT, name)
        print(f"{name}: {os.path.getsize(path)} bytes")


if __name__ == "__main__":
    main()
