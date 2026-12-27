import { defineConfig } from "vite";
import { cpSync } from "node:fs";
import { resolve } from "node:path";

export default defineConfig({
  root: "src",
  publicDir: false,
  base: "./",
  build: { target: "es2020", outDir: "../dist", emptyOutDir: false },
  plugins: [{
    name: "copy-public-assets",
    writeBundle({ dir }) {
      cpSync(resolve("assets/pdf"), resolve(dir, "assets/pdf"), { recursive: true });
      cpSync(resolve("NOTICE.txt"), resolve(dir, "NOTICE.txt"));
    },
  }],
});
