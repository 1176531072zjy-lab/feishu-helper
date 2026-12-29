// Local-only browser persistence, with verified readback and IndexedDB fallback.
const KEY="pgw464:avatar",DB="pgw-local-avatar-v1",STORE="profile";
const valid=v=>v===null||typeof v==="string"&&/^data:image\/(png|jpeg|webp);base64,/.test(v);
function open(){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(DB,1);
  req.onupgradeneeded=()=>req.result.createObjectStore(STORE);
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error("存储被阻塞"));
 });
}
async function idb(write,value){
 const db=await open();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,write?"readwrite":"readonly"),store=tx.objectStore(STORE),req=write?store.put(value,KEY):store.get(KEY);
  tx.oncomplete=()=>resolve(req.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
 })}finally{db.close()}
}
const timeout=p=>new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error("存储超时")),1500);p.then(v=>{clearTimeout(t);resolve(v)},e=>{clearTimeout(t);reject(e)})});
function decode(raw){
 if(raw==null)return null;
 if(valid(raw))return {at:0,value:raw};
 try{const x=typeof raw==="string"?JSON.parse(raw):raw;if(x===null)return {at:0,value:null};if(Number.isFinite(x.at)&&valid(x.value))return x}catch{}
 return null;
}
export async function readAvatar(){
 let local,backup;
 try{local=decode(localStorage.getItem(KEY))}catch{}
 try{backup=decode(await timeout(idb(false)))}catch{}
 const newest=[local,backup].filter(Boolean).sort((a,b)=>b.at-a.at)[0];
 return newest?.value??null;
}
export async function saveAvatar(value){
 if(!valid(value))return false;
 const record={at:Date.now(),value},raw=JSON.stringify(record);let local=false,backup=false;
 try{localStorage.setItem(KEY,raw);local=localStorage.getItem(KEY)===raw}catch{}
 try{await timeout(idb(true,record));const check=await timeout(idb(false));backup=check?.at===record.at&&check?.value===value}catch{}
 return local||backup;
}
