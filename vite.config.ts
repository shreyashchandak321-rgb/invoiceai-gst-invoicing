import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ mode }) => ({
  root: "frontend",
  envDir: "..",
  plugins: [react(), tailwindcss()],
  // Only `vite --mode e2e` swaps Clerk for the stub used by the browser tests.
  resolve: mode === "e2e" ? { alias: { "@clerk/react": fileURLToPath(new URL("./e2e/clerk-stub.tsx", import.meta.url)) } } : {},
  build: { outDir: "../dist", emptyOutDir: true },
  server: { port: 5173, strictPort: true, proxy: { "/api": "http://localhost:4000" } },
}));
