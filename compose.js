"use strict";
(function () {
const RT=window.RT,$=RT.$,el=RT.el,box=$("box");
const S=()=>RT.settings.get(),seats=()=>{const d=RT.state();return d&&Array.isArray(d.seats)?d.seats:[];};
let audOnce=null,composing=false;
RT.css("compose","#modeseg.one1{display:none!important}#folddonerow{display:none}body.foldopen #folddonerow{display:flex;justify-content:flex-end;margin:4px 0}#folddonerow button{min-height:44px;min-width:88px}");
const aud=()=>audOnce?[audOnce]:S().aud;
const mode=()=>S().mode||(RT.state()&&RT.state().settings&&RT.state().settings.mode)||"turns";
const audText=(a)=>a==="one"?"one AI (rotating)":a==="all"?"all of them":Array.isArray(a)?a.join(" and "):String(a);
const modeName=(m)=>m==="all"?"All at once":"Turns";
function resize() {
const draft=document.activeElement===box||box.value.length>0;
if (draft!==document.body.classList.contains("draft")) {document.body.classList.toggle("draft",draft);setTimeout(RT.place.keep,0);}
const vv=window.visualViewport,H=vv?vv.height:window.innerHeight,cs=getComputedStyle(box),typing=document.body.classList.contains("typing");
const line=parseFloat(cs.lineHeight)||(parseFloat(cs.fontSize)||16) * 1.45,four=Math.ceil(line * (typing?3:4) + (parseFloat(cs.paddingTop)||0) + (parseFloat(cs.paddingBottom)||0) + 2);
const cap=Math.min(four,H * (typing?0.3:0.4));
box.style.height="auto";const sh=box.scrollHeight;
box.style.height=Math.min(sh,cap) + "px";box.style.overflowY=sh>cap + 1?"auto":"hidden";
}
function renderFold() {
const f=$("foldbtn"),s=S(),au=audOnce?audOnce:s.aud==="all"?"All":s.aud==="one"?"Rotate AI":String(s.aud),open=document.body.classList.contains("foldopen");
f.textContent=(audOnce?"Ask " + audOnce + " · on table":"To: " + au + " · " + modeName(mode())) + (s.disc&&!audOnce?" · Discuss after":"") + (open?" ▴":" ▾");
f.setAttribute("aria-expanded",String(open));f.classList.toggle("named",!!audOnce);
}
function foldSet(on) {document.body.classList.toggle("foldopen",!!on);renderFold();setTimeout(RT.place.keep,0);}
function renderMode() {
const m=mode();
for (const b of $("modeseg").querySelectorAll("button")) {const on=b.dataset.m===m;b.classList.toggle("on",on);b.setAttribute("aria-pressed",String(on));}
$("modeseg").classList.toggle("one1",!!audOnce);renderFold();
}
function renderDisc() {const b=$("discbtn"),on=!!S().disc;b.classList.toggle("on",on);b.setAttribute("aria-pressed",String(on));b.textContent="Discuss after: " + (on?"on":"off");renderFold();}
function renderAud() {
const host=$("aud"),list=seats(),sig=list.map((s)=>s.id + s.name).join("|");
if (host.dataset.sig!==sig) {
host.dataset.sig=sig;host.textContent="";
const mk=(a,label,title)=>{const b=el("button",null,label);b.dataset.a=a;b.title=title;b.setAttribute("aria-pressed","false");b.onclick=()=>pick(a);RT.keep.wrap(b);host.append(b);};
mk("one","Rotate AI","One AI answers, a different one each question");mk("all","All","All of them answer at once");
host.append(el("span","sep"));
for (const s of list) mk(s.name,s.name,s.name);
}
const s0=S();
for (const b of host.querySelectorAll("button")) {
const a=b.dataset.a,on=audOnce?a===audOnce:a===s0.aud;
b.classList.toggle("on",on);b.setAttribute("aria-pressed",String(on));
const sd=list.find((x)=>x.name===a);
if (sd) {b.classList.toggle("seat-off",sd.enabled===false);b.classList.toggle("gone",sd.status==="gone");b.classList.toggle("tap",!!sd.tap_only);b.title=a + ": " + (sd.status==="unknown"?"no heartbeat yet":sd.status) + (sd.tap_only?" (only when you tap its name)":"") + ". Tap to ask only " + a + " for your next message.";}
}
if (RT.renderRetryTo) RT.renderRetryTo();renderFold();
}
function pick(a) {
if (a==="one"||a==="all") {audOnce=null;S().aud=a;RT.settings.save();}
else audOnce=audOnce===a?null:a;
renderAud();renderMode();RT.saveDraft();RT.keep.back();
}
for (const b of $("modeseg").querySelectorAll("button")) {RT.keep.wrap(b);b.onclick=()=>{S().mode=b.dataset.m;RT.settings.save();renderMode();if (RT.renderRetryTo) RT.renderRetryTo();RT.saveDraft();RT.keep.back();};}
$("discbtn").onclick=()=>{S().disc=!S().disc;RT.settings.save();renderDisc();RT.keep.back();};
$("foldbtn").onclick=()=>{foldSet(!document.body.classList.contains("foldopen"));RT.keep.back();};
{const dn=el("div");dn.id="folddonerow";const db=el("button","g","Done");db.id="folddone";db.onclick=()=>{foldSet(false);RT.keep.back();};dn.append(db);RT.keep.wrap(db);$("aud").after(dn);}
RT.keep.wrap($("foldbtn"));RT.keep.wrap($("discbtn"));
RT.compose={
aud,mode,audText,modeName,resize,
once:()=>audOnce,setOnce(a) {audOnce=a;renderAud();renderMode();},
sent(a,same) {if (audOnce&&JSON.stringify(a)===JSON.stringify([audOnce])&&same) {audOnce=null;renderAud();renderMode();}},
render() {renderAud();renderMode();renderDisc();},
};
box.placeholder="Message";
box.addEventListener("input",()=>{resize();});
box.addEventListener("compositionstart",()=>{composing=true;});
box.addEventListener("compositionend",()=>{setTimeout(()=>{composing=false;},30);});
box.addEventListener("keydown",(e)=>{if (e.key==="Enter"&&!e.shiftKey&&!e.isComposing&&!composing&&e.keyCode!==229&&!RT.touch) {e.preventDefault();RT.doSend();}});
box.addEventListener("focus",()=>{resize();});
box.addEventListener("blur",()=>resize());
RT.on("state",()=>{renderAud();renderMode();renderDisc();});
RT.on("settings",()=>{renderAud();renderMode();renderDisc();});
if (window.ResizeObserver) new ResizeObserver(()=>document.documentElement.style.setProperty("--footh",document.querySelector("footer").getBoundingClientRect().height + "px")).observe(document.querySelector("footer"));
(function () {
if (!matchMedia("(pointer:coarse)").matches) return;
const vv=window.visualViewport;let tallest=vv?vv.height:window.innerHeight,t=null;
const kbOpen=()=>!vv||vv.height<tallest - 120;
const update=()=>{
const on=S().typing&&document.activeElement===box&&kbOpen(),was=document.body.classList.contains("typing");
document.body.classList.toggle("typing",on);
const root=document.documentElement.style,bs=document.body.style;
if (on) {const h=vv?vv.height:window.innerHeight;root.setProperty("--vvh",h + "px");bs.height=h + "px";bs.transform=vv&&vv.offsetTop?"translateY(" + vv.offsetTop + "px)":"";}
else {root.removeProperty("--vvh");bs.height="";bs.transform="";}
if (on!==was) {resize();RT.place.keyboard(on,true);}
};
box.addEventListener("focus",()=>{clearTimeout(t);setTimeout(update,300);});
box.addEventListener("blur",()=>{t=setTimeout(update,250);});
if (vv) {
vv.addEventListener("resize",()=>{if (document.activeElement!==box) tallest=Math.max(tallest,vv.height);if (vv.height>tallest) tallest=vv.height;update();});
vv.addEventListener("scroll",()=>{if (document.body.classList.contains("typing")) update();});
}
window.addEventListener("orientationchange",()=>{tallest=0;setTimeout(()=>{tallest=vv?vv.height:window.innerHeight;update();},400);});
})();
if (!box.value) box.value="";
resize();
})();
