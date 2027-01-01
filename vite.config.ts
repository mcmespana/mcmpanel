import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [
    react(),
    mode === 'development' &&
    componentTagger(),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  build: {
    // Los navegadores que cubría Vite 5 por defecto. Desde Vite 7 el valor por
    // defecto deja fuera Safari < 16.4, y `/informe/<slug>` es público: lo abre
    // cualquiera desde el móvil que tenga.
    target: ["es2020", "edge88", "firefox78", "chrome87", "safari14"],
  },
}));
