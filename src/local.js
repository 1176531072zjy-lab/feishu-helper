import { ask, message, passwordPrompt } from "./dialog.js";
import foundUrl from "./sounds/universfield-new-notification-018-363746.mp3?url";
import successUrl from "./sounds/universfield-new-notification-036-485897.mp3?url";
const $ = (id) => document.getElementById(id);
export function bytes(s) {
  return Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
}
function b64(arr) {
  let s = "";
  for (let i = 0; i < arr.length; i += 16000)
    s += String.fromCharCode(...arr.subarray(i, i + 16000));
  return btoa(s);
}
export function entry(parent, id, title, type = "text", value = "") {
  const label = document.createElement("label"),
    div = document.createElement("div"),
    input = document.createElement("input");
  label.className = "entry";
  label.htmlFor = id;
  label.textContent = title;
  input.type = type;
  input.id = id;
  input.value = value;
  input.autocomplete = "off";
  input.maxLength = 120;
  div.append(input);
  label.append(div);
  $(parent).append(label);
  return input;
}
export const fields = {
  buyer: "公司名称",
  taxId: "纳税人识别号",
  address: "公司地址",
  phone: "联系电话",
  bank: "开户银行",
  account: "银行账号",
  category: "开票类目",
};
export const personalFields={name:"本人姓名",identity:"身份证号码",personalBank:"本人开户行及账号",mobile:"本人联系电话"};
const getFields=(f)=>Object.fromEntries(Object.keys(f).map(k=>[k,$(k).value.trim()]));
export const company=()=>getFields(fields);
export const personal=()=>getFields(personalFields);
const vaultKey="pgw-42-encrypted",maskKey="pgw-42-masked-v464";
const maskMeta=(k,v)=>{if(!v)return "未填写";const chars=Array.from(v);if(k==="buyer")return chars.slice(0,2).join("")+"********"+(v.endsWith("公司")?"公司":"");if(k==="account"||k==="personalBank"||k==="phone"||k==="mobile"||k==="identity"||k==="taxId")return "********"+(chars.length>8?chars.slice(-4).join(""):"");if(k==="name")return chars[0]+"**";return chars.slice(0,2).join("")+"******";};
const maskedValues=v=>Object.fromEntries(Object.entries(v).map(([k,x])=>[k,maskMeta(k,x)]));
const maskRef=raw=>{try{return JSON.parse(raw)[2].slice(-32)}catch{return ""}};
let profiles={companies:[],people:[]},unlocked=false,stored=false,busy=false;
let sessionKey=null,sessionSalt=null,sessionRaw=null;
let refreshVault=()=>{},markDirty=()=>{};
export let unlockFromBill=async()=>false;
export let unlockDialog=async()=>false;
let billVaultSnapshot;
export function setBillVaultSnapshot(raw){billVaultSnapshot=typeof raw==="string"?raw:undefined}
export function encryptedVaultSnapshot(){try{return localStorage.getItem(vaultKey)}catch{return null}}
const readVaultRaw=()=>billVaultSnapshot??localStorage.getItem(vaultKey);
export const getProfiles=()=>unlocked?structuredClone(profiles):{companies:[],people:[]};
export function stageProfiles(v){
  if(busy||stored&&!unlocked)return false;
  for(const k of [...Object.keys(fields),...Object.keys(personalFields)])if(v[k])$(k).value=v[k];
  markDirty();$("vault").textContent="";
  return true;
}
async function keyFor(pass,salt){
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(pass),"PBKDF2",false,["deriveKey"]);
  return crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",salt,iterations:600000},key,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
export function setupCompany(){
  const status=t=>$("vault").textContent=t;
  const fill=(f,v)=>{for(const k in f)$(k).value=v?.[k]||""};
  const collection=[["companies","companyFields",fields,"buyer"],["people","personFields",personalFields,"name"]];
  let available=true,dirty=false;
  markDirty=()=>{dirty=true;refreshVault()};
  const toast=t=>message(t);
  const isLocked=()=>stored&&!unlocked;
  for(const [,parent,f] of collection){
    for(const k in f){
      const el=entry(parent,k,f[k]);
      const ok=document.createElement("span");ok.className="field-complete";ok.textContent="✓";ok.setAttribute("aria-label","已填写");
      const masked=document.createElement("span");masked.id="masked_"+k;masked.className="masked-field";masked.hidden=true;
      el.parentNode.append(ok);el.closest("label").append(masked);
      el.oninput=()=>{dirty=true;refreshVault()};


    }
  }
  refreshVault=()=>{
    const locked=isLocked();
    let masked={};try{const m=JSON.parse(localStorage.getItem(maskKey)||"null");if(m?.ref===maskRef(localStorage.getItem(vaultKey)))masked=m.values||{}}catch{}
    for(const [,parent,f] of collection){for(const k in f){const el=$(k),row=el.parentNode,display=$("masked_"+k);el.disabled=locked||busy;row.hidden=locked;display.hidden=!locked;display.textContent=locked?(masked[k]||"********"):"";row.querySelector(".field-complete").hidden=!el.value.trim()}}
    $("vaultBadge").textContent=locked?"已锁定":dirty?"待锁定保存":unlocked?"已解锁":"";
    $("vaultBadge").hidden=!$("vaultBadge").textContent;
    $("vaultBadge").classList.toggle("dirty",dirty&&!locked);
    $("vaultToggle").textContent=busy?"处理中…":locked?"解锁":"锁定";
    $("vaultToggle").disabled=busy||!available;
    $("forget").disabled=busy||!available||!stored;

    $("vaultIntro").textContent=locked?"点击解锁查看资料。":"";$("vaultIntro").hidden=!locked;
  };
  function clearPlain(){
    profiles={companies:[],people:[]};unlocked=false;sessionKey=null;sessionSalt=null;sessionRaw=null;dirty=false;
    for(const [, ,f] of collection)fill(f,{});
  }
  try{stored=localStorage.getItem(vaultKey)!==null;if(stored)status("")}catch{available=false;status("存储不可用，本次可手填。")};
  refreshVault();
  async function lockAndSave(pass){
    if(busy||!available||isLocked())return false;
    busy=true;refreshVault();
    try{
      const latest=localStorage.getItem(vaultKey);
      if(latest!==sessionRaw){status("资料已在其他窗口变化，请重新加载后解锁。");return false}
      const next=structuredClone(profiles);
      let hasValues=false;
      for(const [key,,f,name] of collection){
        const v=getFields(f);if(!Object.values(v).some(Boolean))continue;
        if(!v[name]){status("请填写"+f[name]+"。");return false}
        hasValues=true;
        const idx=next[key].findIndex(x=>x[name]===v[name]);
        if(idx>=0)next[key].splice(idx,1);next[key].unshift(v);
      }
      if(!hasValues&&!next.companies.length&&!next.people.length){status("请先填写资料。");return false}
      if(!sessionKey&&pass.length<8){status("密码至少8位。");return false}
      const salt=sessionSalt||crypto.getRandomValues(new Uint8Array(16));
      const key=await keyFor(pass,salt);
      if(sessionKey&&latest){const [oldSalt,oldIv,oldCipher]=JSON.parse(latest).map(bytes);try{await crypto.subtle.decrypt({name:"AES-GCM",iv:oldIv},await keyFor(pass,oldSalt),oldCipher)}catch{status("密码错误。");return false}}
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(JSON.stringify(next)));
      if(localStorage.getItem(vaultKey)!==latest){status("资料已在其他窗口变化，本次未覆盖。");return false}
      const raw=JSON.stringify([b64(salt),b64(iv),b64(new Uint8Array(cipher))]);localStorage.setItem(vaultKey,raw);
      try{localStorage.setItem(maskKey,JSON.stringify({ref:maskRef(raw),values:maskedValues({...next.companies[0],...next.people[0]})}))}catch{}
      stored=true;clearPlain();status("");return true;
    }catch{status("加密保存失败，资料尚未锁定，请重试。");return false}
    finally{busy=false;refreshVault()}
  }
  unlockFromBill=async(pass)=>{
    if(busy||(!available&&!billVaultSnapshot)){status("本地资料无法读取。");return false;}
    if(unlocked&&!billVaultSnapshot)return true;
    busy=true;refreshVault();
    try{
      const raw=readVaultRaw();if(!raw){status("暂无历史资料。");return false}
      const [salt,iv,data]=JSON.parse(raw).map(bytes);
      const key=await keyFor(pass,salt);
      const clear=await crypto.subtle.decrypt({name:"AES-GCM",iv},key,data);
      const v=JSON.parse(new TextDecoder().decode(clear));
      const next=Array.isArray(v.companies)&&Array.isArray(v.people)?v:{companies:[v],people:[]};
      if(readVaultRaw()!==raw){status("资料已变化，请重新解锁。");return false}
      profiles=next;sessionKey=key;sessionSalt=salt;sessionRaw=raw;unlocked=true;stored=true;
      for(const [key,,f] of collection)fill(f,profiles[key][0]);
      dirty=false;status("");return true;
    }catch(e){status(e?.name==="OperationError"?"密码错误或密文无法验证。":"本地资料无法读取。");return false}
    finally{busy=false;refreshVault()}
  };
  unlockDialog=async(title="解锁本地资料",notify=true)=>{
    if(unlocked){if(notify)message("已解锁");return true}
    let raw;try{raw=readVaultRaw()}catch{message("本地资料无法读取",true);return false}
    if(!raw){message("暂无历史资料",true);return false}
    const ok=await passwordPrompt({title,verify:async pass=>await unlockFromBill(pass)?"":$("vault").textContent||"解锁失败"});
    if(ok&&notify)message("已解锁");return ok;
  };
  $("vaultToggle").onclick=async()=>{
    if(isLocked())return unlockDialog();
    const ok=await passwordPrompt({title:stored?"验证密码并锁定":"设置本地密码",create:!stored,verify:async pass=>await lockAndSave(pass)?"":$("vault").textContent||"加密失败"});
    if(ok)message("已加密保存");
  };
  $("forget").onclick=async()=>{
    if(busy||!stored)return;
    const raw=localStorage.getItem(vaultKey);
    if(!await ask("删除本机全部加密的公司及个人资料？不可撤销。"))return;
    if(busy)return;
    try{if(localStorage.getItem(vaultKey)!==raw){status("资料已变化，请重新确认删除。");return}localStorage.removeItem(vaultKey);localStorage.removeItem(maskKey);stored=false;clearPlain();status("");toast("已删除本地资料");refreshVault()}catch{status("删除失败。")}
  };
  window.addEventListener("storage",e=>{if(e.key!==vaultKey||busy)return;clearPlain();stored=e.newValue!==null;status("本地资料已在其他窗口变化，请重新解锁。");refreshVault()});
}
export function audioControls(config) {
  let ctx, decoded = {}, loading, downloads, foundEnds = 0;
  const note = (s) => ($("soundNote").textContent = s);
  const urls = { found: foundUrl, success: successUrl };
  // Only fetch the included, same-origin static audio files. No data uploads.
  function preload() {
    downloads ??= Promise.all(
      Object.entries(urls).map(async ([name, url]) => {
        const response = await fetch(url);
        if (!response.ok) throw Error("Audio load failed");
        return [name, await response.arrayBuffer()];
      }),
    ).catch(() => {
      downloads = null;
      return null;
    });
    return downloads;
  }
  if (config.audio) {
    $("feedback").textContent = "首次打开页面，点击测试提醒启用声音。";
  }
  async function enable() {
    if (!config.audio) return;
    try {
      ctx ??= new AudioContext();
      if (ctx.state !== "running") await ctx.resume();
      if (!decoded.found) {
        loading ??= (async () => {
          const files = await preload();
          if (!files) throw Error("Audio files unavailable");
          return Object.fromEntries(
            await Promise.all(files.map(async ([name, file]) =>
              [name, await ctx.decodeAudioData(file.slice(0))])),
          );
        })();
        decoded = await loading;
        note("已启用声音，可试听。");
      }
    } catch {
      loading = null;
      note("无法启用声音，请检查网络及浏览器声音权限，再点测试提醒。");
    }
  }
  function play(kind = "found", test = false) {
    if (!config.audio || (!test && config[kind]===false) || (!decoded[kind] && kind!=="conflict") || ctx?.state !== "running")
      return false;
    try {
      const now = ctx.currentTime;
      const start = (key, when) => {
        const src = ctx.createBufferSource();
        src.buffer = decoded[key];
        src.connect(ctx.destination);
        src.start(when);
        return when + src.buffer.duration;
      };
      const alarm=when=>{
        for(let i=0;i<3;i++){
          const osc=ctx.createOscillator(), gain=ctx.createGain(), t=when+i*0.25;
          osc.type="triangle";
          osc.frequency.setValueAtTime(930,t);
          osc.frequency.exponentialRampToValueAtTime(580,t+0.18);
          gain.gain.setValueAtTime(0,t);
          gain.gain.linearRampToValueAtTime(0.24,t+0.015);
          gain.gain.linearRampToValueAtTime(0,t+0.2);
          osc.connect(gain);gain.connect(ctx.destination);
          osc.start(t);osc.stop(t+0.21);
        }
      };
      if (kind==="conflict") alarm(now);
      else if (kind === "found") foundEnds = start("found", now);
      else start(kind, Math.max(now, foundEnds + 0.06));
      if (test) alarm(start("success", foundEnds + 0.35)+0.35);
      return true;
    } catch {
      return false;
    }
  }
  return { enable, play };
}
