"use strict";
const CACHE="rt-shell-v3";
const SHELL=["/","/style.css","/base.js","/undo.js","/net.js","/format.js","/bubble.js","/status.js","/playbar.js","/chat.js","/send.js","/held.js","/compose.js","/tables.js","/settings.js","/setup.js","/install_tip.js","/speech_text.js","/tts_player.js","/dictate.js","/stt_rec.js","/manifest.webmanifest","/icon-192.png","/icon-512.png","/apple-touch-icon.png"];
const OURS=(k)=>k===CACHE||k.startsWith(CACHE + "-");
const REFRESH_EVERY=5 * 60 * 1000,REL="/release.json";
const pins=new Map();
let cur=null,refreshing=null,lastTry=0;
const stamp=(k)=>(k===CACHE?0:+k.slice(CACHE.length + 1)||0);
async function complete(name) {
try {const c=await caches.open(name),ks=await c.keys(),have=new Set(ks.map((r)=>new URL(r.url).pathname));return have.has(REL)&&SHELL.every((p)=>have.has(p));} catch (x) {return false;}
}
async function current() {
if (cur&&await caches.has(cur)) return cur;
cur=null;
const names=(await caches.keys()).filter(OURS).sort((a,b)=>stamp(b) - stamp(a));
for (const n of names) if (await complete(n)) {cur=n;break;}
return cur;
}
async function fetchOk(path,ms) {
const ctl=new AbortController(),t=setTimeout(()=>ctl.abort(),ms);
try {const r=await fetch(path,{cache:"no-cache",signal:ctl.signal});if (!r.ok) throw new Error("status " + r.status);return r;} finally {clearTimeout(t);}
}
async function release() {
const r=await fetchOk(REL,15000),d=await r.json();
if (!d||typeof d.id!=="string"||!d.id||!d.files||typeof d.files!=="object"||SHELL.some((p)=>!/^[0-9a-f]{64}$/.test(String(d.files[p])))) throw new Error("bad release record");
return d;
}
async function sha256(buf) {return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",buf))).map((b)=>b.toString(16).padStart(2,"0")).join("");}
async function download(name) {
const rel=await release(),c=await caches.open(name);
for (const p of SHELL) {
const r=await fetchOk(p,30000);
if ((await sha256(await r.clone().arrayBuffer()))!==rel.files[p]) throw new Error("not the same release: " + p);
await c.put(p,r);
}
if ((await release()).id!==rel.id) throw new Error("the release changed during the download");
await c.put(REL,new Response(JSON.stringify(rel),{headers:{"Content-Type":"application/json"}}));
}
function refresh(force) {
if (refreshing) return refreshing;
if (!force&&Date.now() - lastTry<REFRESH_EVERY) return Promise.resolve(false);
lastTry=Date.now();
refreshing=(async ()=>{
const name=CACHE + "-" + Date.now();
try {
await download(name);
if (!(await complete(name))) throw new Error("incomplete");
const old=cur;cur=name;
const keep=new Set([name,old,...pins.values()]);
for (const k of await caches.keys()) if (OURS(k)&&!keep.has(k)) await caches.delete(k);
return true;
} catch (x) {try {await caches.delete(name);} catch (y) {} return false;}
finally {refreshing=null;}
})();
return refreshing;
}
self.addEventListener("install",(e)=>{
e.waitUntil((async ()=>{
await caches.delete(CACHE);
try {await download(CACHE);} catch (x) {await caches.delete(CACHE);throw x;}
cur=null;await self.skipWaiting();
})());
});
self.addEventListener("activate",(e)=>{
e.waitUntil(caches.keys().then((ks)=>Promise.all(ks.filter((k)=>(k.startsWith("rt-shell-")||k.startsWith("rt2-shell-"))&&!OURS(k)).map((k)=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener("message",(e)=>{if (e.data&&e.data.rt==="refresh") e.waitUntil(refresh(e.data.force===true));});
self.addEventListener("fetch",(e)=>{
const u=new URL(e.request.url);
if (e.request.method!=="GET"||u.origin!==location.origin||!SHELL.includes(u.pathname)) return;
if (u.search) return;
const nav=e.request.mode==="navigate";
e.respondWith(shellResponse(e,u.pathname,nav));
if (nav) e.waitUntil(refresh(false));
});
async function shellResponse(e,path,nav) {
let name=nav?await current():(pins.get(e.clientId)||await current());
if (nav&&name&&e.resultingClientId) {pins.set(e.resultingClientId,name);if (pins.size>40) pins.delete(pins.keys().next().value);}
if (name) {const hit=await caches.match(path,{cacheName:name});if (hit) return hit;}
return netThenCache(e.request,path);
}
async function netThenCache(req,path) {
let res=null;
try {res=await fetch(req);if (res.ok) return res;} catch (x) {res=null;}
const name=await current(),hit=name?await caches.match(path,{cacheName:name}):null;
return hit||res||Response.error();
}
