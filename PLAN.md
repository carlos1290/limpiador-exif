# limpiador-exif — Plan de proyecto personal público

> **Quita la metadata de tus fotos arrastrándolas a la página y muestra el antes/después.**
> Sin subir archivos a ningún servidor: todo ocurre en el navegador.

- **Tipo:** herramienta web pública, personal, gratuita
- **Estado:** Fase 3 preparada (repo listo para publicar) — falta verificación manual navegador + push/deploy real
- **Última actualización:** 2026-12-17

---

## 1. La idea en una frase

Una página simple y rápida donde el usuario arrastra una foto, ve qué metadata
oculta contiene (cámara, fecha, ubicación GPS, software…), la limpia con un clic
y descarga la versión sin metadata, con la verificación del "después" al lado.

## 2. Problema y propuesta de valor

Al compartir una foto por WhatsApp, correo, foros o redes, muchas veces viajan
metadatos EXIF: modelo del teléfono, fecha/hora exacta, y en el peor caso la
**ubicación GPS** de dónde se tomó. La mayoría de las personas no lo sabe y
ninguna herramienta común se lo muestra de forma clara.

| | Herramientas típicas | limpiador-exif |
|---|---|---|
| Privacidad | Suben la foto a un servidor | **100% en el navegador, cero uploads** |
| Lenguaje | Técnico (campos crudos) | Humano: "Ubicación: barrio X" agrupado por tema |
| Antes/después | Solo "limpio, descargue" | Tabla antes → tabla después verificada |
| Fricción | Registro, espera | Arrastrar, ver, descargar |

**Propuesta de valor:** *descubrir qué cuentan tus fotos y compartirlas sin contar de más.*

## 3. Público objetivo

- **Primario:** usuarios comunes que comparten fotos (familia, compra-venta,
  foros, redes) y quieren evitar filtrar ubicación/aparato.
- **Secundario:** periodistas, activistas y cualquier persona que comparta
  imágenes sensibles; estudiantes y curiosos técnicos (el antes/después enseña).
- **Terciario (proyecto público):** quien llega desde GitHub/portafolio —
  código legible y README claro importan tanto como la herramienta.

## 4. Alcance

### 4.1 MVP (obligatorio para lanzar)

- [ ] Drag & drop de 1 foto + botón de selección como alternativa (accesibilidad)
- [ ] Vista previa de la imagen al soltarla
- [ ] Lectura de metadata agrupada en humano:
  - **Cámara:** marca, modelo, lente, software
  - **Captura:** fecha/hora, exposición, apertura (f-stop), ISO, distancia focal
  - **Ubicación:** GPS lat/lon formateado, altitud — ⚠️ resaltado en rojo si existe
  - **Archivo:** nombre, peso, dimensiones, formato/mime
- [ ] Botón **"Limpiar metadata"** → descarga de la imagen limpia
- [ ] Vista **después**: re-leer el archivo limpio y confirmar "sin EXIF/GPS"
- [ ] Comparación antes/después: peso original vs. limpio y % ahorrado
- [ ] Formato soportado: **JPG, PNG, WebP**
- [ ] Mensajes de error claros (archivo no-imagen, corrupto, HEIC no soportado)
- [ ] Funciona **offline** tras la primera carga; sin backend, sin cuentas, sin analytics invasiva
- [ ] Página "Privacidad" breve: *tus fotos nunca salen de tu dispositivo*

### 4.2 v1.1 (después del lanzamiento)

- [ ] Limpieza por lotes (varias fotos a la vez) + descarga ZIP
- [ ] Mostrar GPS también en un mini-mapa (sin enviar datos a terceros: mapa estático o enlace "ver en mapa" que solo se abre si el usuario hace clic)
- [ ] Preservar/conservar orientación visual correcta tras limpiar
- [ ] Copiar resumen al portapapeles / compartir reporte de metadata como texto
- [ ] Soporte HEIC si el navegador lo permite vía decode, con aviso honesto

### 4.3 Fuera de alcance (explícitamente NO)

- Edición de fotos, filtros, recortes o recompresión "inteligente"
- Subir/compartir fotos en un servidor (rompe la promesa de privacidad)
- Cuentas de usuario, historial en la nube, publicidad
- Limpiar metadata de video en el MVP (posible v2 técnica, muy distinta)
- Reemplazo perfecto de herramientas de escritorio profesionales (exiftool)

## 5. Decisión técnica central: cómo limpiar sin destruir la foto

Es EL riesgo del proyecto. Hay dos vías; el MVP se decide en un spike de 2-3 días:

| Vía | Cómo | Pros | Contras |
|---|---|---|---|
| **A. Borrado binario por segmentos/chunks** | Parsear el contenedor: en JPEG sacar segmentos APP1/EXIF/XMP/IPTC/COM; en PNG sacar chunks `eXIf`, `tEXt`, `iTXt`, `zTXt`; en WebP sacar chunks EXIF/XMP | **Lossless**: los píxeles no se tocan, calidad idéntica | Más código; hay que hacerlo bien por formato |
| **B. Re-codificar con Canvas** | Dibujar en `<canvas>` y exportar `toBlob()` | Simple, universal, metadata muere sola | **Recomprime** (pérdida de calidad), puede perder perfil de color/animación |

**Plan:** intentar la vía A para JPG (con librería tipo `piexifjs` para
verificar) y chunks manuales para PNG/WebP. Si el spike demuestra que es
frágil, usar B **declarando en la UI** que hay leve recompresión y con calidad
configurable (default 0.92). Nunca prometer "sin pérdida" si no aplica.

Lectura de EXIF: librería del lado cliente tipo `exifreader` (moderna,
soporta más formatos que la clásica `exif-js`). Decisión final en el spike.

**Verificación obligatoria:** el archivo "después" se vuelve a leer con la
misma librería; la UI solo dice "limpio" si la re-lectura confirma 0 campos.

## 6. Stack recomendado

Ligero, estático y fácil de mantener/explicar como proyecto personal:

- **Vite + TypeScript** (vanilla, sin framework): build rápido, bundle chico,
  código legible para quien entre desde GitHub. React solo si se quiere
  practicarlo explícitamente como objetivo del proyecto.
- **CSS** propio con variables (sin framework pesado): tema claro/oscuro.
- **Sin backend.** Deploy estático gratuito.
- **Tests:** Vitest para la lógica de parseo/limpieza; fixtures con fotos
  sintéticas con GPS inventado (nunca fotos personales reales en el repo).
- **CI simple:** GitHub Actions — tests + build en cada push.

Estructura de repo propuesta:

```
limpiador-exif/
├── index.html
├── src/
│   ├── main.ts            # wiring UI
│   ├── exif.ts            # lectura -> modelo "antes"
│   ├── clean.ts           # limpieza por formato (vía A/B)
│   ├── verify.ts          # re-lectura -> modelo "después"
│   └── ui.ts              # render de tablas antes/después
├── tests/                 # fixtures + casos por formato
├── public/                # favicon, og-image
└── README.md
```

## 7. UX — flujo pantalla por pantalla

```
[Dropzone grande: "Arrastrá tu foto acá" + botón "Elegir archivo"]
        │  (acepta JPG/PNG/WebP; también pegar desde clipboard: Ctrl+V)
        ▼
[Preview + datos del archivo] ──► Tabla ANTES (agrupada, GPS en rojo si hay)
        │
        ▼
[ Botón: Limpiar metadata y descargar ]
        │
        ▼
[Tabla DESPUÉS: "Sin cámara · Sin GPS · Sin fecha" ✓ verificado]
[Peso: 3,2 MB → 2,9 MB (−9%)]   [ Botón: Limpiar todo / probar otra ]
```

Reglas de UX no negociables:

1. El drop también funciona con **selección por clic y Ctrl+V** (no solo arrastrar).
2. El estado "limpiando/procesando" es inmediato; archivos grandes no deben colgar la pestaña (procesar en chunks o Web Worker si hace falta en v1.1).
3. Nada de modales bloqueantes ni registro: **3 acciones máximo para descargar**.
4. Accesible: foco visible, `aria-live` para anunciar resultados, contraste AA, usable con teclado.
5. Mobile primero: en el celular "arrastrar" no existe → el botón de elegir manda.

## 8. Roadmap por fases

### Fase 0 — Spike técnico (días 1-3) ✅ COMPLETA — ver `spike/SPIKE.md`
- [x] Probar lectura EXIF/GPS con `exifreader` en JPG/PNG/WebP
- [x] Probar limpieza vía A (segmentos/chunks) vs vía B (Canvas) en los 3 formatos
- [x] Decidir vía por formato y documentar la decisión en el README
- [x] Crear 3 fotos fixture con metadata sintética conocida (GPS inventado) — son 4: +1 rotada (Orientation=6)
- **Resultado:** vía A lossless verificada píxel a píxel en los 3 formatos; vía B (Canvas) solo como respaldo si hay orientación EXIF ≠ normal o falla el parseo (recomprime y la UI lo declara). WebP animado: bloquear con aviso en el MVP. ICC se conserva a propósito.

### Fase 1 — MVP funcional (semana 1) ✅ COMPLETA (MVP base)
- [x] Scaffold Vite + TS + estructura de carpetas
- [x] Dropzone + selección + paste + preview
- [x] Tabla "antes" agrupada con formato humano (fechas localizadas, GPS DMS/decimales)
- [x] Limpieza + descarga (`<nombre>-sin-exif.jpg`)
- [x] Tabla "después" verificada + comparación de peso
- [x] Estados de error y archivo vacío/sin metadata ("Ya está limpia" + opción de descargar copia limpia)
- [x] Núcleo portado a `src/clean.ts` tipado + `src/exif.ts` + `src/verify.ts` (decisión A/B automática)
- [x] Tests Vitest con fixtures reales del spike (15 pruebas, pasan)
- [ ] Pendiente manual: verificar en navegador real el respaldo Canvas con `foto-rotada.jpg` (rotación horneada)

### Fase 2 — Pulido (semana 2) (en curso)
- [x] Diseño responsive, tema oscuro, microcopy en español claro
- [x] Accesibilidad base (teclado, aria-live/focus visible, mensajes de estado, noscript) y textos honestos sobre recompresión si aplica vía B
- [x] Tests Vitest: parseo, limpieza lossless o declarada, re-verificación (17 pruebas)
- [x] Sección de Privacidad + FAQ ("¿Suben mis fotos? No.")
- [ ] Revisión manual fina de contraste/lectores de pantalla y verificación visual del respaldo Canvas con `foto-rotada.jpg` en navegador real

### Fase 3 — Lanzamiento público (semana 2-3) ✅ preparada (pendiente publicar)
- [x] Repo listo para GitHub: README con demo/cómo correr, screenshot (OG) y privacidad
- [x] Deploy estático preparado: GitHub Pages vía Actions (`.github/workflows/deploy-pages.yml`) + `vite.config.ts` con `base: './'`
- [x] Favicon + imagen OG (`public/favicon.svg`, `public/og.png`) y meta tags
- [x] Licencia MIT (`LICENSE`) y `CONTRIBUTING.md` mínimo
- [x] CI de test+build (`.github/workflows/ci.yml`)
- [ ] Publicar repo en GitHub, habilitar Pages (Source: GitHub Actions) y verificar la demo online
- [ ] Anuncio: posteo corto mostrando un antes/después de ejemplo (con foto sintética)
- [ ] (opcional) Dominio propio y tablero público (GitHub Projects); el roadmap vive en `PLAN.md`

### Fase 4 — v1.1 (según feedback real, no por calendario)
- [ ] Lotes + ZIP, mini-mapa GPS opt-in, reporte copiable
- [ ] Web Worker si aparecen fotos enormes lentas

## 9. Modelo de privacidad (promesa del proyecto)

- **Cero uploads:** ningún byte de la foto sale del navegador (`fetch` solo para assets propios).
- Sin cuentas, sin cookies de tracking, sin analytics de terceros.
- El código cliente es auditable: cualquiera puede verificar que no hay red.
- Riesgo residual declarado: los metadatos de *red* (IP) los ve el hosting estático — por eso se elige un hosting sin logs invasivos y se dice en la página de Privacidad.

## 10. Riesgos y mitigaciones

| Riesgo | Impacto | Mitigación |
|---|---|---|
| La limpieza daña la imagen (píxeles corruptos) | Crítico | Fixtures por formato pocos tests; verificación antes/después; fallback vía B declarada |
| Orientación EXIF: la foto "derecha" se ve girada al quitar EXIF | Alto | Respetar/ hornear orientación con Canvas o conservar chunk de orientación; test con foto rotada 90° |
| HEIC/AVIF pedidos por usuarios | Medio | Mensaje honesto en MVP; evaluar en v1.1, no prometer |
| Usuario cree que "limpio" = anónimo total | Medio | Copy claro: se quita metadata *del archivo*; quedan nombre de archivo y contenido visible |
| Fotos enormes congelan la pestaña | Medio | Límite de peso con aviso amable; Web Worker en v1.1 |
| Proyecto abandonado tras publicar | Medio | Alcance MVP chico a propósito; checklist de lanzamiento corto |

## 11. Criterios de "listo" del MVP (Definition of Done)

- [ ] Una foto JPG con GPS de ejemplo: se ve el GPS en el "antes", se descarga limpia, el "después" verificado no tiene GPS ni EXIF
- [ ] PNG y WebP equivalentes pasan el mismo test
- [ ] Cero peticiones de red con la foto del usuario (comprobable en DevTools → Network)
- [ ] Funciona en Chrome/Edge y Firefox actuales, desktop y mobile
- [ ] Sin JS deshabilitado, la página explica que requiere JavaScript en vez de romper en silencio

## 12. Métricas simples (sin espiar)

- Éxito de proyecto: demo pública funcionando + repo con README útil + tests verdes.
- Opcional y solo agregada/anónima: visitas a la demo vía el contador propio del hosting. Nada por-usuario.
- Señal cualitativa: issues/preguntas reales → ahí sale la v1.1.

## 13. Decisiones pendientes al arrancar

1. ~~**Librería de lectura:** `exifreader` vs `exif-js`.~~ → **Resuelto (Fase 0):** `exifreader` con `expanded: true` (GPS con signo correcto). Ver `spike/SPIKE.md`.
2. ~~**Vía de limpieza por formato** (A lossless vs B Canvas).~~ → **Resuelto (Fase 0):** híbrida — A binaria por defecto; B Canvas solo con orientación EXIF ≠ normal o error de parseo. ICC se conserva; WebP animado se bloquea con aviso en el MVP.
3. **Hosting:** GitHub Pages (simple, combina con el repo) vs Cloudflare Pages (dominio propio fácil).
4. **Idioma UI:** español rioplatense (público inicial) con textos listos para i18n si aparece demanda.
5. **Nombre final público:** `limpiador-exif` sirve como nombre de repo; dominio slug corto tipo `limpiadorexif.*` si se registra.

---

*Al terminar cada fase, tildar el checklist acá mismo: este archivo es el tablero del proyecto.*
