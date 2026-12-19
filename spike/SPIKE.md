# Fase 0 — Spike técnico: resultados y decisión

> Pregunta del spike: **¿se puede leer la metadata de JPG/PNG/WebP en el navegador
> y limpiarla sin tocar los píxeles?** Respuesta corta: sí, con una excepción
> importante (la orientación EXIF) que se resuelve con una vía de respaldo.

- **Fecha:** 2026-12-17
- **Librería de lectura probada:** `exifreader@4.58.0`
- **Generador de fixtures / validador independiente:** Pillow 13.0.0 + piexif 1.1.3 (solo herramientas del spike, no van al bundle)
- **Reproducir:** `python spike/make_fixtures.py` → `node spike/run-spike.mjs` → `python spike/validate.py`

## 1. Fixtures creadas (`spike/fixtures/`)

Imagen sintética determinista 320×240 (gradiente + formas asimétricas), con
metadata conocida e inventada: `Make=SpikeCam`, `Model=Fixture-X100`,
GPS `-34.9058, -56.1918` (falso), ISO 200, f/2.8, 1/125, 35 mm.

| Archivo | Metadata extra |
|---|---|
| `foto-gps.jpg` | EXIF+GPS, comentario COM `SPIKE_COMMENT_DO_NOT_SHIP`, Orientation=1 |
| `foto-rotada.jpg` | EXIF+GPS, **Orientation=6** (los píxeles están "girados" respecto a lo que se ve) |
| `foto-gps.png` | EXIF en chunk `eXIf` + `tEXt` (Title/Author/Comment) + `iTXt` |
| `foto-gps.webp` | EXIF + XMP (`SPIKE_XMP_MODEL`) |

## 2. Lectura con exifreader — ✅ funciona en los 3 formatos

En los 4 archivos leyó igual: Make, Model, Software, DateTimeOriginal,
ISO, FNumber (`f/2.8`), ExposureTime, FocalLength y GPS. Detalles útiles:

- Usar **`expanded: true`**: el grupo `gps` trae `Latitude: -34.9058`,
  `Longitude: -56.1918`, `Altitude` **con signo aplicado**.
  ⚠️ El resultado plano (`GPSLatitude`) es el valor **sin signo** — hay que
  combinarlo con `GPSLatitudeRef`. El grupo expandido resuelve esto.
- El grupo `file` trae ancho/alto/bit-depth sin necesidad de decodificar la imagen.
- Grupos presentes antes: `exif, gps, xmp (WebP), pngText (PNG), jfif (JPG)`.

## 3. Limpieza vía A (borrado binario, `spike/strip.mjs`) — ✅ lossless

Prototipo en JS puro sobre `Uint8Array` (portable tal cual al navegador):

- **JPEG:** se recorren los marcadores hasta SOS y se dropean
  `APP0/JFIF`, `APP1 (EXIF/XMP)`, `APP12`, `APP13 (Photoshop/IPTC)`, `COM`.
  El escaneo comprimido se copia intacto. Se conserva `APP2 ICC_PROFILE`.
- **PNG:** se dropean `eXIf`, `tEXt`, `iTXt`, `zTXt`, `tIME`. Los chunks
  conservados van con su CRC original (no cambian un byte).
- **WebP:** se dropean `EXIF` y `XMP `, se **limpian los bits 0x08/0x04
  (EXIF/XMP) de los feature flags del VP8X** y se **recalcula el tamaño RIFF**.
  Omitir cualquiera de esos dos pasos genera archivos enfermos.

### Evidencia (re-lectura + decoder independiente)

| Archivo | Antes | Después (vía A) | Ahorro | exifreader después | Pillow: píxeles | Pillow: EXIF |
|---|---|---|---|---|---|---|
| `foto-gps.jpg` | 11.457 B | 10.992 B | −4,1 % | 0 campos | **idénticos (MAD 0)** | 0 entries |
| `foto-rotada.jpg` | 11.428 B | 10.992 B | −3,8 % | 0 campos | **idénticos (MAD 0)** | 0 entries |
| `foto-gps.png` | 3.477 B | 2.897 B | −16,7 % | 0 campos | **idénticos (MAD 0)** | 0 entries |
| `foto-gps.webp` | 5.228 B | 4.578 B | −12,4 % | 0 campos | **idénticos (MAD 0)** | 0 entries |

Control extra por búsqueda de bytes centinela (`SpikeCam`, `Fixture-X100`,
`SPIKE_`, `limpiador-spike`): **presentes en los 4 originales, ausentes en los 4 limpios.**

## 4. El problema encontrado: orientación EXIF ⚠️

`foto-rotada.jpg` tiene píxeles 320×240 pero `Orientation=6`: el visor la
muestra de 240×320. Al quitar el EXIF (vía A), los píxeles quedan intactos
pero **ya nadie la rota: la foto "derecha" aparece girada**.

Es un tradeoff inherente: en JPEG/PNG/WebP la orientación *vive* en el EXIF,
así que no se puede borrar el EXIF y conservar la orientación a la vez sin
retocar los píxeles.

## 5. Vía B (Canvas) medida con proxy — ⚠️ funciona, pero recomprime

El Canvas del navegador no se puede probar en Node; se midió un proxy con
Pillow re-guardando sin metadata (mismo tipo de pérdida, encoder distinto):

| Formato | Proxy | Resultado |
|---|---|---|
| JPEG q92 | `toBlob('image/jpeg', .92)` equivalente | MAD 0,78 · PSNR ≈50 dB (pérdida mínima pero real, píxeles **no** idénticos) |
| WebP q90 | idem | MAD 1,38 · PSNR ≈45 dB |
| PNG | idem | Píxeles idénticos (PNG es lossless por naturaleza) |

La vía B sí resuelve la orientación (se dibuja ya rotada con
`createImageBitmap(file, { imageOrientation: 'from-image' })` y se exporta),
pero a costa de recomprimir. **Pendiente de verificación en navegador real en
la Fase 1** con la misma fixture `foto-rotada.jpg`.

## 6. Decisión: limpieza híbrida A + B acotada

1. **Lectura:** `exifreader` con `expanded: true` (grupo `gps` con signo, grupo `file` para dimensiones).
2. **Limpieza por defecto — Vía A** por formato, como en el prototipo:
   - JPEG: fuera APP0, APP1, APP12, APP13, COM (+ APP2 si es MPF). ICC se conserva.
   - PNG: fuera `eXIf`, `tEXt`, `iTXt`, `zTXt`, `tIME`. Chunks de color se conservan.
   - WebP: fuera `EXIF`, `XMP `; limpiar flags VP8X; recalcular RIFF. WebP animado (ANMF): **bloquear con mensaje honesto** en el MVP, no destruir la animación en silencio.
3. **Respaldo — Vía B (Canvas)** solo cuando: (a) `Orientation` existe y ≠ "top-left",
   o (b) el parseo binario falla. La UI lo declara: *"re-codificada para conservar
   la orientación; leve recompresión"* y se ofrece la calidad de exportación.
4. **Definición de "limpio" para la UI:** sin EXIF/XMP/IPTC/textos/comentario/GPS/fecha.
   El perfil ICC puede quedar (quitarlo cambia los colores); se documenta y se
   puede ofrecer como opción avanzada en v1.1. El "después" se verifica re-leyendo
   y la UI solo afirma "limpio" si la re-lectura confirma 0 campos de metadata personal.
5. **Errores:** parseo truncado/corrupto → mensaje claro, nunca descargar un archivo roto.

## 7. Qué pasa a la Fase 1

- [ ] Portar `spike/strip.mjs` → `src/clean.ts` tipado + tests Vitest con estas fixtures (+ fixture nueva con ICC/iCCP y orientaciones 2-8)
- [ ] Verificar en navegador real el respaldo Canvas con `foto-rotada.jpg` (rotación horneada)
- [ ] Scaffold Vite + TypeScript y la UI del MVP

## 8. Archivos del spike

| Archivo | Qué es |
|---|---|
| `spike/make_fixtures.py` | Genera las 4 fixtures sintéticas (Pillow + piexif) |
| `spike/fixtures/` | `foto-gps.jpg/png/webp`, `foto-rotada.jpg` |
| `spike/strip.mjs` | Prototipo vía A (JS puro, portable al navegador) |
| `spike/run-spike.mjs` | Lee con exifreader → limpia → re-lee → `RESULTS.json` + `out/*-sin-exif.*` |
| `spike/validate.py` | Valida con Pillow (decoder independiente) + proxy vía B + test de orientación |
| `spike/SPIKE.md` | Este documento |
