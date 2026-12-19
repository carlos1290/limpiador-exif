# Contribuir a limpiador-exif

Gracias por querer mejorar el proyecto. La idea es chica y cuidada: una herramienta útil, honesta y fácil de auditar.

## Antes de abrir un issue

- Revisá el [`PLAN.md`](PLAN.md) para ver el alcance y lo que ya está decidido.
- Para bugs, incluí: navegador, sistema, formato de la foto (JPG/PNG/WebP), y si se puede, una foto de prueba **sin datos personales** (o los pasos para reproducirlo).
- Nunca adjuntes fotos personales reales en issues: si hace falta un ejemplo, usá una imagen sintética.

## Desarrollo local

```bash
npm install
npm run dev
npm test
npm run build
```

## Cambios y pull requests

- Mantené el alcance del MVP: privacidad primero, sin backend, sin subir fotos.
- Un cambio coherente por PR (no mezclar refactor grande con feature).
- Si tocás la limpieza/lectura de metadata, agregá o actualizá tests en `tests/` y, si aplica, fixtures sintéticas en `spike/fixtures/` (sin datos personales).
- Cuidá la promesa central: **la foto no sale del navegador**. No agregues analytics de terceros ni llamadas de red que reciban archivos del usuario.
- Textos de UI en español claro (rioplatense neutro).

## Reportar un problema de privacidad/seguridad

Si encontrás un caso donde se filtra metadata o se hace una petición de red con datos de la foto, abrí un issue marcado como urgente y describí cómo reproducirlo.
