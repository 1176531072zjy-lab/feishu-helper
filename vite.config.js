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
      const ocr=(src,name)=>cpSync(resolve("node_modules",src),resolve(dir,"assets/ocr",name));
      for(const file of ["worker.min.js","worker.min.js.LICENSE.txt"])ocr("tesseract.js/dist/"+file,file);
      for(const pkg of ["tesseract.js","tesseract.js-core"])ocr(pkg+(pkg==="tesseract.js"?"/LICENSE.md":"/LICENSE"),pkg+"-LICENSE.txt");
      const core="tesseract-core-lstm.wasm.js";
      ocr("tesseract.js-core/"+core,core);
      for(const lang of ["chi_sim","eng"])ocr("@tesseract.js-data/"+lang+"/4.0.0_best_int/"+lang+".traineddata.gz",lang+".traineddata.gz");
      cpSync(resolve("NOTICE.txt"), resolve(dir, "NOTICE.txt"));
    },
  }],
});
