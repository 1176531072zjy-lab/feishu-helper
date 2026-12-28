// All OCR resources resolve against this Pages deployment, including worker dependencies.
export async function recognize(image){
  const {createWorker}=await import("tesseract.js");
  const base=new URL("./assets/ocr/",document.baseURI);
  const worker=await createWorker(["chi_sim","eng"],1,{
    workerPath:new URL("worker.min.js",base).href,
    corePath:new URL("tesseract-core-lstm.wasm.js",base).href,
    langPath:base.href.slice(0,-1),workerBlobURL:false,cacheMethod:"none",
  });
  try{return (await worker.recognize(image)).data.text}
  finally{await worker.terminate()}
}
