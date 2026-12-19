import "./style.css";
import { cleanFile, cleanFileName, isSupportedFile } from "./verify";
import { readMetadata, fileKindLabel, type MetadataReport, type MetadataField } from "./exif";

const dropzone = document.getElementById("dropzone") as HTMLDivElement;
const fileInput = document.getElementById("file-input") as HTMLInputElement;
const statusEl = document.getElementById("status") as HTMLParagraphElement;
const work = document.getElementById("work") as HTMLElement;
const fileNameEl = document.getElementById("work-title") as HTMLHeadingElement;
const fileKindEl = document.getElementById("file-kind") as HTMLParagraphElement;
const fileMetaEl = document.getElementById("file-meta") as HTMLParagraphElement;
const preview = document.getElementById("preview") as HTMLImageElement;
const beforeTable = document.getElementById("before-table") as HTMLDivElement;
const afterTable = document.getElementById("after-table") as HTMLDivElement;
const beforeBadge = document.getElementById("before-badge") as HTMLSpanElement;
const afterBadge = document.getElementById("after-badge") as HTMLSpanElement;
const afterPlaceholder = document.getElementById("after-placeholder") as HTMLParagraphElement;
const afterNote = document.getElementById("after-note") as HTMLParagraphElement;
const cleanBtn = document.getElementById("clean-btn") as HTMLButtonElement;
const resetBtn = document.getElementById("reset-btn") as HTMLButtonElement;
const themeToggle = document.getElementById("theme-toggle") as HTMLButtonElement;

let currentFile: File | null = null;
let currentUrl: string | null = null;
let busy = false;

type Theme = "light" | "dark";

function applyTheme(theme: Theme, persist = true) {
  document.documentElement.dataset.theme = theme;
  const dark = theme === "dark";
  themeToggle.setAttribute("aria-pressed", String(dark));
  themeToggle.setAttribute("aria-label", dark ? "Cambiar a tema claro" : "Cambiar a tema oscuro");
  const text = themeToggle.querySelector(".theme-toggle-text");
  if (text) text.textContent = dark ? "Claro" : "Oscuro";
  if (persist) {
    try {
      localStorage.setItem("limpiador-exif-theme", theme);
    } catch {
      /* sin almacenamiento disponible: no pasa nada */
    }
  }
}

function initTheme() {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem("limpiador-exif-theme");
  } catch {
    saved = null;
  }
  if (saved === "light" || saved === "dark") {
    applyTheme(saved, false);
    return;
  }
  const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  applyTheme(prefersDark ? "dark" : "light", false);
}

function setStatus(msg: string, kind: "info" | "error" | "ok" = "info") {
  statusEl.textContent = msg;
  statusEl.className = `status ${kind === "error" ? "error" : kind === "ok" ? "ok" : ""}`;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const GROUP_LABELS: Record<MetadataField["kind"], string> = {
  location: "Ubicación",
  camera: "Cámara",
  capture: "Captura",
  file: "Archivo",
};

function renderReport(container: HTMLElement, report: MetadataReport, file?: File) {
  const groups: MetadataField["kind"][] = ["location", "camera", "capture", "file"];
  const byKind = new Map<MetadataField["kind"], MetadataField[]>();
  for (const f of report.fields) {
    const list = byKind.get(f.kind) ?? [];
    list.push(f);
    byKind.set(f.kind, list);
  }
  // Datos del archivo siempre útiles
  const fileFields: MetadataField[] = [];
  if (file) {
    fileFields.push({ label: "Nombre", value: file.name, kind: "file" });
    fileFields.push({ label: "Tamaño", value: formatBytes(file.size), kind: "file" });
    fileFields.push({ label: "Tipo", value: fileKindLabel(file.type, file.name), kind: "file" });
  }
  if (fileFields.length) byKind.set("file", [...fileFields, ...(byKind.get("file") ?? [])]);

  const visible = groups.filter((g) => (byKind.get(g)?.length ?? 0) > 0);
  if (visible.length === 0) {
    container.innerHTML = `<p class="meta-empty">No se encontró metadata legible.</p>`;
    return;
  }

  container.innerHTML = visible
    .map((kind) => {
      const rows = (byKind.get(kind) ?? [])
        .map((f) => {
          const sensitive = f.sensitive ? " sensitive" : "";
          const note = f.sensitive ? `<span class="sensitive-note">dato sensible</span>` : "";
          return `<div class="meta-row${sensitive}">
            <div class="meta-key">${escapeHtml(f.label)}</div>
            <div class="meta-val">${escapeHtml(f.value)}${note}</div>
          </div>`;
        })
        .join("");
      return `<div class="meta-group">
        <p class="meta-group-title">${GROUP_LABELS[kind]}</p>
        ${rows}
      </div>`;
    })
    .join("");
}

function setBadge(el: HTMLElement, text: string, tone: "warn" | "ok" | "muted" | "neutral") {
  el.textContent = text;
  const cls =
    tone === "warn" ? "badge badge-warn" : tone === "ok" ? "badge badge-ok" : tone === "muted" ? "badge badge-muted" : "badge";
  el.className = cls;
}

function resetAfter() {
  afterTable.innerHTML = "";
  afterPlaceholder.classList.remove("hidden");
  afterPlaceholder.textContent = "Todavía no se limpió. Al limpiar vas a ver acá la verificación.";
  afterNote.textContent = "";
  afterNote.className = "after-note";
  setBadge(afterBadge, "pendiente", "muted");
}

function showWork(file: File) {
  work.classList.remove("hidden");
  fileNameEl.textContent = file.name;
  fileKindEl.textContent = fileKindLabel(file.type, file.name);
  fileMetaEl.textContent = `${formatBytes(file.size)} · se procesa localmente, no se sube`;
  if (currentUrl) URL.revokeObjectURL(currentUrl);
  currentUrl = URL.createObjectURL(file);
  preview.src = currentUrl;
  resetAfter();
}

async function handleFile(file: File) {
  if (busy) return;
  if (!isSupportedFile(file)) {
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    const hint = ext === "heic" || ext === "heif" ? " HEIC/HEIF todavía no está soportado en el MVP." : "";
    setStatus(`Ese archivo no es un JPG, PNG o WebP.${hint}`, "error");
    return;
  }

  currentFile = file;
  setStatus("Leyendo metadata…");
  cleanBtn.disabled = false;
  showWork(file);

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    // Leemos solo para mostrar "antes"; la limpieza vuelve a leer por su cuenta.
    const report = await readMetadata(bytes);
    renderReport(beforeTable, report, file);

    if (report.hasGps) {
      setBadge(beforeBadge, "contiene ubicación GPS", "warn");
      setStatus("Esta foto tiene ubicación GPS. Eso revela dónde fue tomada.", "error");
    } else if (report.isClean) {
      setBadge(beforeBadge, "ya está limpia", "ok");
      setStatus("No se encontró metadata personal (cámara/fecha/GPS). Ya está limpia; igual podés descargar una copia si querés.", "ok");
    } else {
      setBadge(beforeBadge, "contiene metadata", "warn");
      setStatus("Se encontró metadata. Podés limpiarla y descargar la copia.", "info");
    }
  } catch (err) {
    console.error(err);
    beforeTable.innerHTML = `<p class="meta-empty">No pude leer la metadata de este archivo.</p>`;
    setBadge(beforeBadge, "no se pudo leer", "muted");
    setStatus("No pude leer la metadata, pero podés intentar limpiar igual.", "error");
  }
}

async function runClean() {
  if (!currentFile || busy) return;
  busy = true;
  cleanBtn.disabled = true;
  cleanBtn.setAttribute("aria-busy", "true");
  setStatus("Limpiando metadata…");
  try {
    const out = await cleanFile(currentFile);
    renderReport(afterTable, out.after);
    afterPlaceholder.classList.add("hidden");

    const removedPersonal = out.after.isClean && !out.after.hasGps;
    if (removedPersonal) {
      setBadge(afterBadge, "limpia (verificado)", "ok");
      afterNote.className = "after-note ok";
      afterNote.textContent = "Verificado volviendo a leer el archivo: no quedan datos de cámara, fecha ni GPS.";
    } else {
      setBadge(afterBadge, "revisar resultado", "warn");
      afterNote.className = "after-note warn";
      afterNote.textContent = "La verificación todavía detecta algunos campos. Revisá la tabla de arriba.";
    }

    const saved = out.sizeBefore - out.sizeAfter;
    const pct = out.sizeBefore > 0 ? ((saved / out.sizeBefore) * 100).toFixed(1) : "0.0";
    const sign = saved >= 0 ? "−" : "+";
    const sizeLine = `Tamaño: ${formatBytes(out.sizeBefore)} → ${formatBytes(out.sizeAfter)} (${sign}${formatBytes(Math.abs(saved))}, ${pct}%).`;
    const methodLine = out.method === "canvas"
      ? " Se re-codificó la imagen para conservar la orientación (leve recompresión)."
      : " Píxeles intactos (limpieza sin recomprimir).";
    fileMetaEl.textContent = `${fileKindLabel(currentFile.type, currentFile.name)} · ${sizeLine}${methodLine}`;

    // Descargar
    const name = cleanFileName(currentFile.name);
    const blob = new Blob([out.cleanBytes as BlobPart], { type: currentFile.type || `image/${out.format}` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    setStatus(`Listo. Descargada la copia limpia: ${name}`, "ok");
  } catch (err) {
    console.error(err);
    const msg = err instanceof Error ? err.message : "Error inesperado al limpiar la foto.";
    setStatus(msg, "error");
    setBadge(afterBadge, "error", "warn");
  } finally {
    busy = false;
    cleanBtn.disabled = false;
    cleanBtn.removeAttribute("aria-busy");
  }
}

function resetAll() {
  currentFile = null;
  if (currentUrl) {
    URL.revokeObjectURL(currentUrl);
    currentUrl = null;
  }
  preview.removeAttribute("src");
  fileInput.value = "";
  work.classList.add("hidden");
  beforeTable.innerHTML = "";
  resetAfter();
  setStatus("");
}

// Wiring
dropzone.addEventListener("click", () => fileInput.click());
dropzone.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    fileInput.click();
  }
});
fileInput.addEventListener("change", () => {
  const f = fileInput.files?.[0];
  if (f) void handleFile(f);
});

dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropzone.classList.add("dragover");
});
dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropzone.classList.remove("dragover");
  const f = e.dataTransfer?.files?.[0];
  if (f) void handleFile(f);
});

document.addEventListener("paste", (e) => {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.kind === "file") {
      const f = item.getAsFile();
      if (f && isSupportedFile(f)) {
        void handleFile(f);
        return;
      }
    }
  }
});

cleanBtn.addEventListener("click", () => void runClean());
resetBtn.addEventListener("click", resetAll);
themeToggle.addEventListener("click", () => {
  const current = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  applyTheme(current === "dark" ? "light" : "dark");
});

initTheme();
