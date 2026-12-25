"use strict";
(function () {
const $=(id)=>document.getElementById(id);
const el=(tag,cls,text)=>{const e=document.createElement(tag);if (cls) e.className=cls;if (text!=null) e.textContent=text;return e;};
const ev={};
const OWNER_ID="Owner";
const RT=window.RT={
$,el,OWNER_ID,
nameOf:(a)=>a===OWNER_ID?((window.RT&&window.RT.state&&window.RT.state()&&window.RT.state().owner)||"You"):a,
version:"1.0",// the build number
on(n,f) {(ev[n]=ev[n]||[]).push(f);return f;},
emit(n,...a) {for (const f of (ev[n]||[]).slice()) {try {f(...a);} catch (e) {console.error("RT." + n,e);}}},
uid() {
return Array.from(crypto.getRandomValues(new Uint8Array(16)),(b)=>b.toString(16).padStart(2,"0")).join("");
},
css(name,text) {
let s=document.querySelector('style[data-b="' + name + '"]');
if (!s) {s=document.createElement("style");s.dataset.b=name;document.head.append(s);}
s.textContent=text;
},
};
RT.touch=matchMedia("(pointer:coarse)").matches||(navigator.maxTouchPoints>0&&!matchMedia("(hover:hover)").matches);
const MON=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
RT.shortTime=function (t) {
const m=/^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)/.exec(t||"");
if (!m) return t||"";
const h=+m[4],hm=(h % 12||12) + ":" + m[5] + " " + (h>=12?"PM":"AM"),n=new Date();
return +m[1]===n.getFullYear()&&+m[2]===n.getMonth() + 1&&+m[3]===n.getDate()?hm:MON[+m[2] - 1] + " " + (+m[3]) + ", " + hm;
};
RT.ago=function (sec) {
sec=Math.max(0,+sec||0);
return sec<90?"just now":sec<5400?Math.round(sec / 60) + " min ago":sec<129600?Math.round(sec / 3600) + " h ago":Math.round(sec / 86400) + " d ago";
};
RT.clip=(t,n)=>{t=String(t||"").replace(/\s+/g," ").trim();return t.length>n?t.slice(0,n - 1) + "\u2026":t;};
RT.size=(n)=>n<1024?n + " B":n<1048576?Math.round(n / 1024) + " KB":(n / 1048576).toFixed(1) + " MB";
RT.copy=function (t) {
const fb=()=>{const ta=el("textarea");ta.value=t;ta.setAttribute("readonly","");ta.style.cssText="position:fixed;top:0;left:0;opacity:0";document.body.append(ta);ta.select();let ok=false;try {ok=!!document.execCommand("copy");} catch (e) {} ta.remove();return ok;};
if (navigator.clipboard&&navigator.clipboard.writeText) return navigator.clipboard.writeText(t).then(()=>true,()=>fb());
return Promise.resolve(fb());
};
const DEFAULTS={aud:"one",mode:"",disc:false,talk:1,simple:false,voices:true,typing:true,quiet:false,stt:"chrome",theme:"system",accent:"#b07cf2",size:1,roomy:true,show:{redirect:true,pointers:true},voice:{},vspeed:{}};
const S=JSON.parse(JSON.stringify(DEFAULTS));
function load(sv) {
for (const k of Object.keys(DEFAULTS)) {
const d=DEFAULTS[k];
if (d!==null&&typeof d==="object") {if (sv[k]&&typeof sv[k]==="object") for (const j of Object.keys(sv[k])) if (k!=="show"||j in d) S[k][j]=sv[k][j];}
else if (typeof sv[k]===typeof d) S[k]=sv[k];
}
if (![0,1,2].includes(S.size)) S.size=1;
if (!["system","light","dark"].includes(S.theme)) S.theme="system";
if (!/^#[0-9a-f]{6}$/i.test(S.accent)) S.accent=DEFAULTS.accent;
if (!["whisper","chrome"].includes(S.stt)) S.stt="whisper";
if (!["one","all"].includes(S.aud)) S.aud="one";
if (!Number.isInteger(S.talk)||S.talk<1||S.talk>5) S.talk=1;
if (!["","turns","all"].includes(S.mode)) S.mode="";
}
let extra={};
try {const raw=JSON.parse(localStorage.getItem("rt_settings")||"{}");load(raw);for (const k of Object.keys(raw)) if (!(k in DEFAULTS)) extra[k]=raw[k];} catch (e) {}
try {if (!localStorage.getItem("rt_v14")) {S.talk=1;localStorage.setItem("rt_v14","1");}} catch (e) {}
try {if (!localStorage.getItem("rt2_rate_gone")) {localStorage.removeItem("rt_rate");localStorage.setItem("rt2_rate_gone","1");}} catch (e) {}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
let seen=structuredClone(S),snap=structuredClone(S);
const store=()=>{
try {
let raw={};try {raw=JSON.parse(localStorage.getItem("rt_settings")||"{}")||{};} catch (e) {}
for (const k of Object.keys(S)) if (!same(S[k],snap[k])) raw[k]=S[k];
localStorage.setItem("rt_settings",JSON.stringify(Object.assign({},extra,raw)));
snap=structuredClone(S);
} catch (e) {}
};
let heldStt=null,heldT=null;
const micBusy=()=>{const m=$("mic");return!!(m&&(m.classList.contains("on")||m.classList.contains("work")||(window.RTDictate&&RTDictate.active&&RTDictate.active())));};
function holdStt(v) {
heldStt=v;if (RT.toast) RT.toast("Voice input changes when the mic stops.",3500);
if (heldT) return;
heldT=setInterval(()=>{
if (micBusy()) return;
clearInterval(heldT);heldT=null;const x=heldStt;heldStt=null;
if (x&&x!==S.stt) {S.stt=x;store();RT.emit("settings",S);}
},300);
}
RT.settings={
get() {return S;},
save(o) {
if (o&&o!==S) {
const d={};
for (const k of Object.keys(o)) if (!(k in seen)||!same(o[k],seen[k])) d[k]=o[k];
seen=structuredClone(o);
if ("stt" in d) {if (micBusy()) {if (d.stt===S.stt) heldStt=null;else holdStt(d.stt);delete d.stt;} else heldStt=null;}
for (const k of Object.keys(d)) if (DEFAULTS[k]?.constructor===Object&&d[k]?.constructor===Object) S[k]=structuredClone(DEFAULTS[k]);
load(d);
}
store();applyLook();RT.emit("settings",S);
},
};
const ACC={"#b07cf2":"#7a3fc9","#4f8ff7":"#1f5fd6","#19a37f":"#0b7a5c","#e0802f":"#b45309","#e05a9b":"#be185d"};
const SIZES=["14px","15px","19px"],mq=matchMedia?matchMedia("(prefers-color-scheme: light)"):null;
function applyLook() {
const b=document.body,root=document.documentElement;
b.classList.toggle("simple",S.simple);b.classList.toggle("novoice",!S.voices);b.classList.toggle("compact",!S.roomy);
if (S.theme==="system") root.removeAttribute("data-theme");else root.setAttribute("data-theme",S.theme);
const light=S.theme==="light"||(S.theme==="system"&&!!mq&&mq.matches);
root.style.setProperty("--acc",(light&&ACC[S.accent.toLowerCase()])||S.accent);
root.style.setProperty("--fs",SIZES[S.size]);
if (!S.voices&&window.RTPlayer&&RTPlayer.stop) RTPlayer.stop();
if (!S.typing) b.classList.remove("typing");
}
if (mq&&mq.addEventListener) mq.addEventListener("change",applyLook);
RT.applyLook=applyLook;
document.addEventListener("DOMContentLoaded",applyLook);
const RT_BUILD_TAG="dev";// "dev" = no tag shown
const TAG=/^[0-9a-f]{4}$/.test(RT_BUILD_TAG) ? " " + String.fromCharCode(183) + " " + RT_BUILD_TAG : "";
RT.ver=RT.version + TAG;
let fitQ=0;
function fitTitle() {
fitQ=0;
const h=document.querySelector("header h1");if (!h) return;
h.textContent="Round Table";
if (TAG) {const t=el("span","",TAG);t.style.fontSize="12px";t.style.fontWeight="400";h.appendChild(t);}   // the tag a little smaller so it still fits at 360 px
if (h.scrollWidth>h.clientWidth) h.textContent="RT";
if (h.scrollWidth>h.clientWidth) h.textContent="RT";
h.title="Round table " + RT.ver;
}
{const h1=document.querySelector("header h1");if (h1) {   // a tap on the title shows the version and tag for 3 s (phones have no tooltips); no focus change, no other action
h1.addEventListener("mousedown",(e)=>e.preventDefault());
h1.addEventListener("click",(e)=>{e.stopPropagation();if (RT.toast) RT.toast("Round Table " + RT.ver,3000);});
}}
const fitSoon=()=>{if (!fitQ) fitQ=requestAnimationFrame(fitTitle);};
document.addEventListener("DOMContentLoaded",fitSoon);
window.addEventListener("resize",fitSoon);
RT.on("layout",fitSoon);RT.on("state",fitSoon);RT.on("online",fitSoon);RT.on("settings",fitSoon);
const stack=[],closers=[];
let lastBtn=null;
document.addEventListener("click",(e)=>{const b=e.target&&e.target.closest?e.target.closest("button"):null;if (b) lastBtn=b;},true);
function inert() {
const sheet=!!document.querySelector(".sheet.on"),mm=$("msgmenu")&&$("msgmenu").style.display==="flex",writer=mm&&$("msgmenu").dataset.writer==="1",on=sheet||mm;
for (const n of [document.querySelector("header"),document.querySelector("footer"),$("banner"),$("wrap")]) {
if (!n) continue;
const want=on&&!(n.tagName==="FOOTER"&&writer&&!sheet);
if (!!n.inert!==want) n.inert=want;
}
document.body.classList.toggle("sheetopen",on);
}
const openers={};
const MODS={settings:["Settings","/settings.js"],command:["Command","/command.js"]};
function modNote(id,failed) {
const m=MODS[id];let n=$("modnote");
if (!n) {
n=el("div");n.id="modnote";n.setAttribute("role","alert");
const t=el("span"),r=el("button","g","Retry"),x=el("button","g","Close");r.id="modretry";x.id="modclose";
x.onclick=()=>{n.dataset.x="1";n.style.display="none";};r.onclick=()=>modRetry(n.dataset.id);
n.append(t,r,x);document.body.append(n);
}
n.dataset.id=id;n.firstChild.textContent=m[0] + " didn't load" + (failed?" again":"") + ".";n.querySelector("#modretry").disabled=false;n.style.display="flex";
}
function modRetry(id) {
const m=MODS[id],n=$("modnote");n.dataset.x="";n.firstChild.textContent="Loading " + m[0] + "...";n.querySelector("#modretry").disabled=true;
for (const s of document.querySelectorAll("script")) if ((s.getAttribute("src")||"").split("?")[0]===m[1]) s.remove();
const s=document.createElement("script");s.src=m[1] + "?r=" + Date.now();
const done=()=>{if (n.dataset.x) return;if ($(id).childElementCount) {n.style.display="none";RT.sheet.open(id);} else modNote(id,true);};
s.onload=()=>setTimeout(done,0);s.onerror=()=>{if (!n.dataset.x) modNote(id,true);};document.body.append(s);
}
RT.sheet={
open(id) {
const sh=$(id);if (!sh||sh.classList.contains("on")) return;
if (MODS[id]&&!sh.childElementCount) {modNote(id);return;}
openers[id]=lastBtn||document.activeElement;
sh.classList.add("on");stack.push(id);inert();sh.scrollTop=0;
const h=sh.querySelector("h2");if (h) {h.tabIndex=-1;try {h.focus({preventScroll:true});} catch (e) {}}
RT.emit("sheet",id,true);
},
close(id) {
const sh=$(id);if (!sh||!sh.classList.contains("on")) return;
sh.classList.remove("on");const i=stack.lastIndexOf(id);if (i>=0) stack.splice(i,1);inert();
const o=openers[id];delete openers[id];
if (!stack.length) {const t=o&&o.isConnected&&o.offsetParent!==null?o:$("gear");try {t.focus({preventScroll:true});} catch (e) {}}
RT.emit("sheet",id,false);
},
top:()=>stack[stack.length - 1]||null,
inert,
};
RT.onBack=(f)=>{closers.push(f);};
RT.closeTop=function () {
for (let i=closers.length - 1;i>=0;i--) {let r=false;try {r=closers[i]();} catch (e) {} if (r) return true;}
const t=RT.sheet.top();if (t) {RT.sheet.close(t);return true;}
return false;
};
document.addEventListener("keydown",(e)=>{if (e.key==="Escape") RT.closeTop();});
(function () {
let armed=false,t=null;
const guard=()=>{try {history.pushState({rt:1},"",location.href);} catch (e) {}};
try {history.replaceState({rt:0},"",location.href);} catch (e) {}
guard();
window.addEventListener("popstate",()=>{
if (RT.closeTop()) {guard();return;}
if (armed) {armed=false;clearTimeout(t);history.back();return;}
armed=true;RT.toast("Press back again to leave",2000);clearTimeout(t);t=setTimeout(()=>{armed=false;},2000);guard();
});
})();
document.addEventListener("visibilitychange",()=>{RT.emit("hidden",document.hidden);});
let capt=null;
RT.keep={
capture() {const a=document.activeElement,b=$("box");capt={el:a,s:a===b?b.selectionStart:0,e:a===b?b.selectionEnd:0,at:Date.now()};},
captured() {return capt&&Date.now() - capt.at<4000?capt:null;},
back() {const c=RT.keep.captured(),b=$("box");capt=null;if (c&&c.el===b&&document.activeElement!==b) {try {b.focus({preventScroll:true});b.setSelectionRange(c.s,c.e);} catch (e) {}}},
wrap(b) {if (!b) return;b.addEventListener("pointerdown",RT.keep.capture,true);b.addEventListener("mousedown",(e)=>{if (document.activeElement===$("box")) e.preventDefault();});},
};
})();
