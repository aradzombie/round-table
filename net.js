"use strict";
(function () {
const RT=window.RT;
const f0=window.fetch.bind(window);
window.fetch=function (input,init) {
try {
const u=new URL(typeof input==="string"?input:input.url,location.href);
if (u.origin===location.origin&&u.pathname.indexOf("/api/")===0) {
init=Object.assign({},init||{});
const h=new Headers(init.headers||(typeof input!=="string"&&input.headers)||{});
if (!h.has("X-RT-Local")) h.set("X-RT-Local","1");
if (!h.has("X-RT-App")) h.set("X-RT-App","2");
init.headers=h;
}
} catch (e) {}
return f0(input,init);
};
let device="";try {device=localStorage.getItem("rt_device")||"";} catch (e) {}
let st=null,lastSeq=0,knownTable="",rendered=false,polling=false,again=false;
let online=navigator.onLine!==false,lastGood=0,actMsg=null,actRetry=null,enrolMsg="";
const hdr=()=>(device?{"X-RT-Device":device}:{});
RT.device=()=>device;RT.table=()=>knownTable;RT.state=()=>st;RT.afterSeq=()=>lastSeq;
RT.online=()=>online;RT.lastGood=()=>lastGood;
RT.banners=[];RT.addBanner=(f)=>{RT.banners.push(f);};

RT.addon=(id)=>{const a=st&&st.addons&&st.addons.addons;if (!a) return true;const x=a.find((y)=>y.id===id);return!!(x&&x.on);};
function setOnline(v) {if (v!==online) {online=v;document.body.classList.toggle("isoffline",!v);RT.emit("online",v);}}
function notEnrolled() {
if (device) {device="";try {localStorage.removeItem("rt_device");} catch (e) {}}
enrolMsg=["127.0.0.1","localhost"].includes(location.hostname)?"This browser is not signed in to the table yet. In a second window, in the table's folder, run: python roundtable_server.py --enrol   Then open the link it prints for this PC.":"This phone is not enrolled, or its key was revoked. On the PC open Settings, tap New phone link, and open that link here.";
RT.paintBanner&&RT.paintBanner();
}
RT.addBanner(()=>(enrolMsg?{text:enrolMsg,err:true}:null));
RT.addBanner(()=>(actMsg?{text:actMsg,err:true,retry:actRetry}:null));
RT.get=async function (path) {
const r=await fetch(path,{cache:"no-store",headers:hdr()});
if (r.status===401) {notEnrolled();throw new Error("This phone is not enrolled.");}
if (!r.ok) throw new Error("http " + r.status);
return r.json();
};
RT.post=async function (path,body) {
const h=Object.assign({"Content-Type":"application/json"},hdr());
const ctl=window.AbortController?new AbortController():null;let to=0;
const late=new Promise((_,no)=>{to=setTimeout(()=>{if (ctl) ctl.abort();no(new Error("The table did not answer in 30 seconds. Try again."));},window.RTPOST_MS||30000);});
let r;
try {r=await Promise.race([fetch(path,{method:"POST",headers:h,body:JSON.stringify(body||{}),signal:ctl?ctl.signal:undefined}),late]);}
finally {clearTimeout(to);}
if (r.status===401) {notEnrolled();throw new Error("This phone is not enrolled (or was revoked). Open a new enrol link made on the PC.");}
if (!r.ok) {let m="error " + r.status;try {m=(await r.json()).error||m;} catch (e) {} throw new Error(m);}
return r.json();
};
RT.act=async function (path,body) {
actMsg=null;actRetry=null;
try {await RT.post(path,body);} catch (e) {actMsg=e.message;actRetry=()=>RT.act(path,body);}
RT.paintBanner&&RT.paintBanner();
await RT.poll(false);
};
RT.clearAct=()=>{actMsg=null;actRetry=null;};
async function enrolFromHash() {
const m=/^#enrol=([A-Za-z0-9_-]{20,80})$/.exec(location.hash);
if (!m) return;
history.replaceState(null,"",location.pathname);
try {
const r=await fetch("/api/enrol",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code:m[1],name:navigator.userAgent})});
const j=await r.json().catch(()=>({}));
if (!r.ok) {enrolMsg=j.error||("Enrol failed (" + r.status + ").");return;}
device=j.token;try {localStorage.setItem("rt_device",device);} catch (e) {}
enrolMsg="";RT.toast("This phone is enrolled.",3000);
} catch (e) {enrolMsg="Enrol failed: cannot reach the table.";}
}
RT.poll=async function poll(first) {
if (polling) {again=true;return;}
polling=true;
try {
const r=await fetch("/api/state?after=" + lastSeq,{cache:"no-store",headers:hdr()});
if (r.status===401) {notEnrolled();polling=false;return;}
if (!r.ok) {const er=new Error("http " + r.status);er.gateway=[502,503,504].includes(r.status);throw er;}
let j=await r.json();
if (knownTable&&j.table!==knownTable) {
RT.emit("tablechange",j.table);
lastSeq=0;knownTable=j.table||"";
const r2=await fetch("/api/state?after=0",{cache:"no-store",headers:hdr()});
if (!r2.ok) {const er=new Error("http " + r2.status);er.gateway=[502,503,504].includes(r2.status);throw er;}
j=await r2.json();first=true;
}
knownTable=j.table||knownTable;
enrolMsg="";
for (const m of j.messages||[]) lastSeq=Math.max(lastSeq,m.seq);
st=j;lastGood=Date.now();setOnline(true);
RT.emit("state",j,!!first||!rendered);rendered=true;
RT.paintBanner&&RT.paintBanner();
} catch (e) {
if (e.gateway||e instanceof TypeError||e instanceof SyntaxError) {setOnline(false);RT.paintBanner&&RT.paintBanner("Reconnecting... the table is not answering. It keeps trying.",false,()=>RT.poll(false));}
else RT.paintBanner&&RT.paintBanner("Page error: " + e.message,true,()=>RT.poll(false));
}
polling=false;
if (again) {again=false;RT.poll(false);}
};
let es=null,esOk=false;
function live() {
try {
if (es) {try {es.close();} catch (e) {}}
es=new EventSource("/api/events" + (device?"?t=" + encodeURIComponent(device):""));
es.onopen=()=>{esOk=true;};
es.onmessage=()=>RT.poll(false);
es.onerror=()=>{esOk=false;};
} catch (e) {esOk=false;}
}
function wake() {RT.poll(false);if (!esOk) live();}
document.addEventListener("visibilitychange",()=>{if (!document.hidden) wake();});
window.addEventListener("online",()=>{RT.clearAct();wake();});
window.addEventListener("offline",()=>setOnline(false));
if (navigator.onLine===false) document.body.classList.add("isoffline");
RT.startNet=function () {
enrolFromHash().finally(async ()=>{await RT.poll(true);RT.emit("first");live();});
window.addEventListener("hashchange",()=>{if (/^#enrol=/.test(location.hash)) enrolFromHash().finally(()=>RT.poll(false));});
setInterval(()=>RT.poll(false),3000);
};
document.addEventListener("DOMContentLoaded",()=>RT.startNet());
if ("serviceWorker" in navigator) {
let reg=null,lastUpd=0;
const askUpdate=(force)=>{
const now=Date.now();
if (!reg||(!force&&now - lastUpd<60000)) return;
lastUpd=now;
try {Promise.resolve(reg.update()).catch(()=>{});} catch (e) {}
try {if (reg.active) reg.active.postMessage({rt:"refresh"});} catch (e) {}
};
navigator.serviceWorker.register("/sw.js",{updateViaCache:"none"}).then((r)=>{reg=r;askUpdate(true);}).catch(()=>{});
window.addEventListener("online",()=>askUpdate(false));
document.addEventListener("visibilitychange",()=>{if (document.visibilityState==="visible") askUpdate(false);});
}
})();
