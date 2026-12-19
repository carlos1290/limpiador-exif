import { defineConfig } from "vite";

// base './' permite publicar el build en hosting estático (GitHub Pages, etc.)
// sin depender del nombre del repo. Si se usa dominio propio en la raíz, también funciona.
export default defineConfig({
  base: "./",
});
