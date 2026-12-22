import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";

const raiz = fileURLToPath(new URL("..", import.meta.url));

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@dominio": fileURLToPath(new URL("../api/src/locais/dominio.ts", import.meta.url)) } },
  server: {
    port: 5173,
    // Exigido pelo botão do Google ao testar em http://localhost.
    headers: { "Referrer-Policy": "no-referrer-when-downgrade" },
    fs: { allow: [raiz] },
    proxy: { "/api": `http://localhost:${loadEnv(mode, raiz, "PORTA").PORTA || 3000}` },
  },
}));
