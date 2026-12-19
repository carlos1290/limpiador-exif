# limpiador-exif

**Quita la metadata de tus fotos arrastrándolas a la página y muestra el antes/después.**

Arrastrá una foto, mirá qué metadata oculta contiene (cámara, fecha, ubicación
GPS, software…) mostrada en lenguaje humano, limpiala con un clic y descargá la
versión sin metadata, con la verificación del "después" al lado.

🔒 **100 % en tu navegador:** ningún archivo se sube a un servidor, no hay
cuentas ni tracking. Si cerrás la pestaña, tu foto se va con vos.

## Demo

- Local: `npm install && npm run dev`
- Publicación: el repo incluye workflow para **GitHub Pages** (`.github/workflows/deploy-pages.yml`). Al habilitar Pages (Source: *GitHub Actions*) en el repo, el push a `main` despliega la demo.

![Vista de limpiador-exif](public/og.png)

## Estado

- [x] Fase 0 — Spike técnico (lectura/limpieza probadas en JPG/PNG/WebP) → [`spike/SPIKE.md`](spike/SPIKE.md)
- [x] Fase 1 — MVP funcional (app web, tests y build)
- [x] Fase 2 — Pulido (tema claro/oscuro, accesibilidad base, privacidad+FAQ)
- [x] Fase 3 — Lanzamiento público (preparado): licencia, CI, deploy a Pages, README de demo
  - queda una verificación manual en navegador real (caso `foto-rotada.jpg`) y el push/publicación del repo

Plan completo: [`PLAN.md`](PLAN.md)

## Decisiones técnicas (Fase 0)

- **Lectura:** [`exifreader`](https://github.com/mattiasw/ExifReader) con `expanded: true`
  (el grupo GPS trae las coordenadas con signo correcto).
- **Limpieza (híbrida):**
  - Por defecto, **borrado binario** de segmentos/chunks (`APP1`/EXIF, XMP, IPTC,
    comentarios en JPEG; `eXIf`/`tEXt`/`iTXt`/`zTXt`/`tIME` en PNG; `EXIF`/`XMP ` en WebP
    limpiando los flags del VP8X): los píxeles no se tocan, verificado píxel a píxel.
  - **Respaldo con Canvas** solo si la foto trae orientación EXIF distinta de la
    normal (para no mostrarla girada) o si el parseo binario falla; ahí sí hay
    leve recompresión y la UI lo declara.
  - El **perfil ICC se conserva** a propósito (quitarlo cambia los colores); no es
    un dato personal.
- **WebP animado:** en el MVP se avisa que no está soportado, en vez de romperlo.

## Desarrollo

```bash
npm install
npm run dev              # levanta la app en local
npm test                 # tests (Vitest) sobre las fixtures reales del spike
npm run build            # build de producción (dist/)

# Spike / fixtures (requiere Python + Pillow + piexif)
npm run spike:fixtures
npm run spike
npm run spike:validate
```

## Privacidad (la promesa del proyecto)

- Cero uploads: la foto se procesa con APIs del navegador (`File`/`Canvas`/bytes en memoria).
- Sin cuentas, sin cookies de tracking, sin analytics de terceros.
- El código es auditable (cliente puro). Para comprobarlo: abrí DevTools → Red/Network y limpiá una foto: no verás la imagen salir.

## Contribuir

Ver [`CONTRIBUTING.md`](CONTRIBUTING.md). Issues y mejoras chicas son bienvenidas; el alcance está en [`PLAN.md`](PLAN.md).

## Licencia

[MIT](LICENSE) — proyecto personal público.
