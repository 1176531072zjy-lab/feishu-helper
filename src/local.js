import { ask } from "./dialog.js";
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
const vaultKey="pgw-42-encrypted";
let profiles={companies:[],people:[]},unlocked=false;
export let unlockFromBill=async()=>false;
export const getProfiles=()=>unlocked?structuredClone(profiles):{companies:[],people:[]};
export function stageProfiles(v){
  for(const k of [...Object.keys(fields),...Object.keys(personalFields)])if(v[k])$(k).value=v[k];
  $("vault").textContent="已带入固定资料，需自行确认后加密保存。";
}
async function keyFor(pass,salt){
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(pass),"PBKDF2",false,["deriveKey"]);
  return crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",salt,iterations:600000},key,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
export function setupCompany(){
  const status=t=>$("vault").textContent=t;
  const fill=(f,v)=>{for(const k in f)$(k).value=v?.[k]||""};
  const collection=[["companies","companyProfiles",fields,"buyer"],["people","personProfiles",personalFields,"name"]];
  function renderProfiles(selected={}){
    for(const [key,id,f,name] of collection){
      const sel=$(id);sel.replaceChildren(new Option("新建 / 未选择",""));
      profiles[key].forEach((v,i)=>sel.add(new Option(v[name]||"未命名资料",String(i))));
      sel.value=selected[key]??"";
    }
  }
  for(const [key,id,f,name] of collection){
    for(const k in f){
      const el=entry(key==="companies"?"companyFields":"personFields",k,f[k]);
      const btn=document.createElement("button");btn.textContent="复制";btn.type="button";btn.className="link";btn.setAttribute("aria-label","复制"+f[k]);el.parentNode.append(btn);
      btn.onclick=async(e)=>{e.preventDefault();if(!el.value.trim())return status("请先填写"+f[k]);try{await navigator.clipboard.writeText(el.value.trim());status(f[k]+"已复制")}catch{el.select();status("已选中该项，请手动复制")}};
    }
    $(id).onchange=()=>fill(f,profiles[key][$(id).value]);
  }
  try{if(localStorage.getItem(vaultKey))status("已有加密资料，输入密码后解锁。")}catch{status("存储不可用，本次可手填。")}
  $("save").onclick=async()=>{
    try{
      const pass=$("password").value;if(pass.length<8)return status("密码至少8位。");
      if(localStorage.getItem(vaultKey)&&!unlocked)return status("请先解锁原资料。");
      const next=structuredClone(profiles),selected={};
      for(const [key,id,f,name] of collection){
        const v=getFields(f);if(!Object.values(v).some(Boolean))continue;
        if(!v[name])return status("请填写用于识别历史资料的名称。");
        const idx=$(id).value===""?next[key].findIndex(x=>x[name]===v[name]):Number($(id).value);
        if(idx>=0){next[key][idx]=v;selected[key]=String(idx)}else{next[key].push(v);selected[key]=String(next[key].length-1)}
      }
      const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
      const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},await keyFor(pass,salt),new TextEncoder().encode(JSON.stringify(next)));
      localStorage.setItem(vaultKey,JSON.stringify([b64(salt),b64(iv),b64(new Uint8Array(cipher))]));
      profiles=next;unlocked=true;renderProfiles(selected);$("password").value="";status("已加密保存，需使用密码解锁。");
    }catch{status("保存失败，本次仍可使用。")}
  };
  unlockFromBill=async(pass)=>{
    try{
      const raw=localStorage.getItem(vaultKey);if(!raw){status("尚未保存资料。");return false}
      const [salt,iv,data]=JSON.parse(raw).map(bytes);
      const clear=await crypto.subtle.decrypt({name:"AES-GCM",iv},await keyFor(pass,salt),data);
      const v=JSON.parse(new TextDecoder().decode(clear));
      // Migrate the V4.2 company-only encrypted payload in memory.
      profiles=Array.isArray(v.companies)&&Array.isArray(v.people)?v:{companies:[v],people:[]};
      unlocked=true;renderProfiles({companies:profiles.companies.length?"0":"",people:profiles.people.length?"0":""});
      for(const [key,id,f] of collection)fill(f,profiles[key][$(id).value]);
      $("password").value="";status("已解锁，可选择历史资料。");return true;
    }catch{status("解锁失败，请检查密码。");return false}
  };
  $("unlock").onclick=()=>unlockFromBill($("password").value);
  for(const [key,id,f] of collection){
    $(key==="companies"?"removeCompany":"removePerson").onclick=async()=>{
      if(!unlocked||$(id).value==="")return status("请先解锁并选择资料。");
      if(!await ask("移除所选资料？随后需要加密保存才生效。"))return;
      const selected=Object.fromEntries(collection.filter(([k])=>k!==key).map(([k,s])=>[k,$(s).value]));profiles[key].splice(Number($(id).value),1);fill(f,{});renderProfiles(selected);status("已在本次移除，请加密保存使删除生效。");
    };
  }
  $("lock").onclick=()=>{profiles={companies:[],people:[]};unlocked=false;for(const [,id,f] of collection)fill(f,{});renderProfiles();$("password").value="";status("已锁定。")};
  $("forget").onclick=async()=>{if(await ask("删除本机全部加密资料？不可撤销。"))try{localStorage.removeItem(vaultKey);$("lock").click();status("已删除。")}catch{status("删除失败。")}};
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
