// Local, conservative extraction. All suggested fields must be reviewed.
const compact=s=>String(s||"").replace(/[\u3000\t ]+/g," ").trim();
const num=s=>s?.replace(/,/g,"");
export function parseInvoice(raw) {
  const text=compact(raw).replace(/：/g,":").replace(/（/g,"(").replace(/）/g,")");
  const val={};
  const match=(r)=>text.match(r)?.[1]?.trim();
  const take=(k,v)=>{if(v)val[k]=v};
  take("invoice",match(/发票号码\s*:\s*(\d{8,30})(?!\d)/));
  const d=text.match(/开票日期\s*:\s*(\d{4})[年\-.\/]\s*(\d{1,2})[月\-.\/]\s*(\d{1,2})日?/);
  if(d){const iso=d[1]+"-"+d[2].padStart(2,"0")+"-"+d[3].padStart(2,"0");if(!isNaN(Date.parse(iso)))take("issued",iso)}
  take("buyer",match(/购买方(?:信息)?\s*(?:名称\s*[:：])?\s*[:：]?\s*([^\n:]+?)(?=\s*(?:销售方|统一社会信用代码|纳税人识别号|\n|$))/));
  take("name",match(/销售方(?:信息)?\s*(?:名称\s*[:：])?\s*[:：]?\s*([^\n:]+?)(?=\s*(?:统一社会信用代码|纳税人识别号|\n|$))/));
  const names=[...text.matchAll(/(?:^|\s)名称\s*:\s*([^\n:]+?)(?=\s*(?:名称\s*:|统一社会信用代码|纳税人识别号|\n|$))/g)].map(x=>x[1].trim());
  if(names.length===2){take("buyer",names[0]);take("name",names[1])}
  for(const k of ["buyer","name"])if(/^(信息|名称|购买方|销售方)$/.test(val[k]||""))delete val[k];
  const ids=[...text.matchAll(/(?:统一社会信用代码(?:\s*\/\s*纳税人识别号)?|纳税人识别号)\s*:\s*([A-Z0-9]{15,20})(?![A-Z0-9])/gi)];
  // First ID of a two-party invoice is the buyer; never infer identity from seller tax ID.
  if(ids.length===2){take("taxId",ids[0][1].toUpperCase());take("sellerTaxId",ids[1][1].toUpperCase())}
  take("ticket",num(match(/(?:价税合计[^\n]*?\(小写\)|价税合计\s*[:：]|小写\s*\)\s*)\s*[¥￥]?\s*([\d,]+\.\d{2})/)));
  take("vat",num(match(/(?:税额合计|增值税额|税额)\s*:\s*[¥￥]?\s*([\d,]+\.\d{2})/)));
  const total=text.match(/(?:^|\n)\s*合\s*计\s*[¥￥]\s*([\d,]+\.\d{2})\s+[¥￥]\s*([\d,]+\.\d{2})/);
  if(total)take("vat",num(total[2]));
  const rate=match(/(?:征收率|税率)\s*:\s*(免征|免税|\d+(?:\.\d+)?%)/)||match(/\s(免税|免征|\d+(?:\.\d+)?%)\s/);
  take("rate",rate);
  take("authority",match(/(?:代开税务机关(?:名称)?|代开发票税务机关(?:名称)?)\s*:\s*([^\n:;；]+?)(?=\s*(?:代码|税务机关代码|\n|$))/));
  if(!val.authority)take("authority",match(/(?:代开税务机关|代开发票税务机关)\s*[:：]?\s*(国家税务总局[^\n;；]{2,60}?(?:税务局|税务分局|税务所))/));
  take("authorityCode",match(/(?:代开(?:发票)?税务机关代码|税务机关代码)\s*:\s*([A-Z0-9]{5,24})(?![A-Z0-9])/i));
  if(/设计服务费/.test(text))val.category="设计服务费";
  return val;
}
export async function extractPDF(file) {
  if(file.size>15*1024*1024)throw Error("PDF超过15MB，请复制发票文字或手动填写。");
  const base=new URL("./assets/pdf/",document.baseURI);
  const pdfjs=await import(/* @vite-ignore */ new URL("pdf.mjs",base).href);
  pdfjs.GlobalWorkerOptions.workerSrc=new URL("pdf.worker.mjs",base).href;
  const task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),cMapUrl:new URL("cmaps/",base).href,cMapPacked:true,standardFontDataUrl:new URL("standard_fonts/",base).href,isEvalSupported:false,useSystemFonts:true,disableFontFace:true});
  try {
    const doc=await task.promise;if(doc.numPages>5)throw Error("请一次选择一张发票（最多5页）。");
    const pages=[];
    for(let i=1;i<=doc.numPages;i++){
      const p=await doc.getPage(i), content=await p.getTextContent(), lines=[];
      for(const item of content.items){if(!item.str)continue;const x=item.transform[4],y=item.transform[5];let l=lines.find(l=>Math.abs(l.y-y)<3);if(!l){l={y,items:[]};lines.push(l)}l.items.push({x,s:item.str})}
      if(!lines.length){
        const scale=Math.min(2,2400/Math.max(...p.getViewport({scale:1}).viewBox.map(Math.abs)));
        const viewport=p.getViewport({scale}),canvas=document.createElement("canvas");
        canvas.width=viewport.width;canvas.height=viewport.height;
        await p.render({canvasContext:canvas.getContext("2d"),viewport}).promise;
        pages.push(await (await import("./ocr.js")).recognize(canvas));
        canvas.width=canvas.height=0;
        continue;
      }
      pages.push(lines.sort((a,b)=>b.y-a.y).map(l=>l.items.sort((a,b)=>a.x-b.x).map(i=>i.s).join(" ")).join("\n"));
    }
    return pages.join("\n");
  } finally {await task.destroy()}
}
