import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: process.env.GITHUB_PAGES ? "/projector/" : "./",
  plugins: [react()],
  assetsInclude: ["**/*.glb"], // the walk's person (walker.js imports it ?inline)
  build: { outDir: "dist" },
});
