"use strict";
// First-time browser-tab tip suggesting installing Round Table as an app for more chat room.
(function () {
const RT=window.RT,$=RT.$,el=RT.el;
const KEY="rt_install_tip_dismissed";
let dismissedMem=false,deferredPrompt=null,installBusy=false,howOpen=false;
let bar=null,scrim=null,dlg=null,nativeWrap=null,installBtn=null,tabsWrap=null,pHead=null,stepsList=null;
let prevFocus=null,prevBoxSel=null;

RT.css("install_tip",
"#installtip{display:none;align-items:center;gap:8px 10px;flex-wrap:wrap;padding:8px 12px;background:var(--card);border-bottom:1px solid var(--line);font-size:max(14px,0.92em);line-height:1.35;color:var(--txt);flex:none}" +
"#installtip.on{display:flex}" +
"body.typing #installtip{display:none!important}" +
"#installtip .it-txt{flex:1 1 180px;min-width:0;overflow-wrap:anywhere}" +
"#installtip .it-act{display:flex;flex-wrap:wrap;gap:8px;align-items:center;flex:none;max-width:100%}" +
"#installtip button{min-height:44px;padding:8px 12px;border-radius:10px;font-size:inherit;font-weight:600;white-space:normal;max-width:100%}" +
"#installtip #it_how{background:var(--acc);color:var(--onacc);border:1px solid var(--acc)}" +
"#installtip #it_no{background:transparent;color:var(--txt);border:1px solid var(--line)}" +
"#installscrim{display:none;position:fixed;inset:0;z-index:84;background:#0007}" +
"#installscrim.on{display:block}" +
"#installhow{display:none;position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:85;width:min(440px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;background:var(--card);color:var(--txt);border:1px solid var(--line);border-radius:16px;padding:14px 16px calc(14px + env(safe-area-inset-bottom));box-shadow:0 12px 36px #0008;flex-direction:column;gap:12px}" +
"#installhow.on{display:flex}" +
"#installhow .ih-top{display:flex;align-items:center;gap:8px}" +
"#installhow .ih-top h2{margin:0;flex:1;min-width:0;font-size:max(18px,1.08em);overflow-wrap:anywhere}" +
"#installhow .ih-sub{margin:0;color:var(--mut);font-size:max(14px,0.9em);line-height:1.4}" +
"#installhow #ih_native{display:none;flex-direction:column;gap:6px}" +
"#installhow #ih_native.on{display:flex}" +
"#installhow #ih_install{width:100%;min-height:44px;background:var(--acc);color:var(--onacc);border:1px solid var(--acc);border-radius:12px}" +
"#installhow .ih-or{color:var(--mut);font-size:max(13px,0.85em)}" +
"#installhow #ih_tabs{display:flex;flex-wrap:wrap;gap:6px}" +
"#installhow #ih_tabs button{flex:1 1 auto;min-height:44px;padding:6px 10px;border-radius:10px;font-size:max(13px,0.88em);font-weight:600;background:transparent;color:var(--txt);border:1px solid var(--line);white-space:normal}" +
"#installhow #ih_tabs button.on{background:var(--acc);color:var(--onacc);border-color:var(--acc)}" +
"#installhow #ih_panel{padding:10px 12px;border-radius:12px;border:1px solid var(--line);background:var(--bg)}" +
"#installhow #ih_phead{margin:0 0 8px;font-size:max(15px,0.95em)}" +
"#installhow #ih_steps{margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px;line-height:1.45}" +
"#installhow #ih_steps li{overflow-wrap:anywhere}" +
"#installhow .ih-foot{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end}" +
"#installhow .ih-foot button,#installhow #ih_x{min-height:44px;padding:8px 14px;border-radius:10px;font-weight:600}" +
"#installhow #ih_ok{background:var(--acc);color:var(--onacc);border:1px solid var(--acc)}" +
"#installhow #ih_x,#installhow #ih_never{background:transparent;color:var(--txt);border:1px solid var(--line)}"
);

const PLATFORMS={
android:{
tab:"Android",
title:"Android (Chrome or Edge)",
steps:[
["Open the browser menu (",["b","\u22ee"],")."],
["Tap ",["b","Add to Home screen"]," or ",["b","Install app"],"."],
["Open Round Table from its home-screen icon."],
],
},
ios:{
tab:"iPhone / iPad",
title:"iPhone / iPad (Safari)",
steps:[
["Tap the ",["b","Share"]," button."],
["Tap ",["b","Add to Home Screen"],"."],
["Open Round Table from its icon."],
],
},
pc:{
tab:"PC",
title:"PC (Chrome or Edge)",
steps:[
["Click the ",["b","Install"]," icon in the address bar."],
["Or open the browser menu and choose ",["b","Install Round Table"]," (or ",["b","Apps \u2192 Install this site as an app"],")."],
["Open Round Table from its icon for its own window."],
],
},
};

function isStandalone() {
try {
if (window.navigator&&window.navigator.standalone===true) return true;
if (window.matchMedia) {
if (window.matchMedia("(display-mode: standalone)").matches) return true;
if (window.matchMedia("(display-mode: window-controls-overlay)").matches) return true;
}
} catch (e) {}
return false;
}

function isDismissed() {
if (dismissedMem) return true;
try {return localStorage.getItem(KEY)==="1";} catch (e) {return false;}
}

function dismiss() {
dismissedMem=true;
try {localStorage.setItem(KEY,"1");} catch (e) {}
syncBar();
}

function detectPlatform() {
const ua=(navigator&&navigator.userAgent)||"";
const plat=(navigator&&navigator.platform)||"";
if (/Android/i.test(ua)) return "android";
if (/iPhone|iPad|iPod/i.test(ua)||(plat==="MacIntel"&&navigator.maxTouchPoints>1)) return "ios";
return "pc";
}

function canShow(d) {
if (isDismissed()||isStandalone()) return false;
if (!d) return false;
if (d.setup_done===false&&d.loopback!==false) return false;
const fr=$("firstrun");
if (fr&&fr.classList.contains("on")) return false;
return true;
}

function setBgInert(on) {
if (on) {
for (const n of [document.querySelector("header"),document.querySelector("footer"),$("banner"),$("wrap"),bar]) {
if (n&&!n.inert) n.inert=true;
}
} else {
if (RT.sheet&&RT.sheet.inert) RT.sheet.inert();
if (bar) bar.inert=!!(RT.sheet&&RT.sheet.top());
}
}

function syncNative() {
if (!nativeWrap) return;
nativeWrap.classList.toggle("on",!!deferredPrompt);
if (installBtn) installBtn.disabled=installBusy||!deferredPrompt;
}

function renderPlatform(p) {
const key=PLATFORMS[p]?p:"pc";
const info=PLATFORMS[key];
if (tabsWrap) {
for (const b of tabsWrap.querySelectorAll("button[data-p]")) {
const on=b.dataset.p===key;
b.classList.toggle("on",on);
b.setAttribute("aria-selected",String(on));
b.tabIndex=on?0:-1;
}
}
if (pHead) pHead.textContent=info.title;
if (stepsList) {
stepsList.textContent="";
for (const parts of info.steps) {
const li=el("li");
for (const part of parts) {
if (Array.isArray(part)) li.append(el("strong",null,part[1]));
else li.append(document.createTextNode(part));
}
stepsList.append(li);
}
}
if (dlg) dlg.dataset.platform=key;
}

function buildBar() {
if (bar) return;
bar=el("div");
bar.id="installtip";
bar.setAttribute("role","region");
bar.setAttribute("aria-label","Install as an app");
const txt=el("span","it-txt","Tip: install this as an app. You get more room for the chat.");
const act=el("span","it-act");
const how=el("button",null,"Show me how");
how.type="button";how.id="it_how";
how.onclick=()=>openHow();
const no=el("button","g","Not now");
no.type="button";no.id="it_no";
RT.keep.wrap(no);
no.onclick=()=>{dismiss();RT.keep.back();};
RT.keep.wrap(how);
act.append(how,no);
bar.append(txt,act);
const wrap=$("wrap");
if (wrap&&wrap.parentNode) wrap.before(bar);
else document.body.append(bar);
}

function buildHow() {
if (dlg) return;
scrim=el("div");
scrim.id="installscrim";
scrim.onclick=()=>closeHow();
dlg=el("section");
dlg.id="installhow";
dlg.setAttribute("role","dialog");
dlg.setAttribute("aria-modal","true");
dlg.setAttribute("aria-labelledby","ih_title");

const top=el("div","ih-top");
const h=el("h2",null,"Install as an app");
h.id="ih_title";h.tabIndex=-1;
const x=el("button","g","Close");
x.type="button";x.id="ih_x";
x.onclick=()=>closeHow();
top.append(h,x);

const sub=el("p","ih-sub","Open Round Table from its own icon for more room in the chat. Same page, same data.");

nativeWrap=el("div");
nativeWrap.id="ih_native";
installBtn=el("button",null,"Install now");
installBtn.type="button";installBtn.id="ih_install";
installBtn.onclick=async ()=>{
const p=deferredPrompt;
if (!p||installBusy) return;
installBusy=true;installBtn.disabled=true;deferredPrompt=null;
try {
if (typeof p.prompt==="function") await p.prompt();
const ch=p.userChoice?await p.userChoice:null;
if (ch&&ch.outcome==="accepted") {
closeHow();
dismiss();
if (RT.toast) RT.toast("Installed.",3000);
}
} catch (e) {
} finally {
installBusy=false;
syncNative();
}
};
nativeWrap.append(installBtn,el("small","ih-or","Or follow the steps for your device:"));

tabsWrap=el("div");
tabsWrap.id="ih_tabs";
tabsWrap.setAttribute("role","tablist");
tabsWrap.setAttribute("aria-label","Device");
const order=["android","ios","pc"];
for (const k of order) {
const tb=el("button",null,PLATFORMS[k].tab);
tb.type="button";tb.dataset.p=k;tb.setAttribute("role","tab");tb.setAttribute("aria-controls","ih_panel");
tb.onclick=()=>renderPlatform(k);
tb.onkeydown=(e)=>{
if (e.key!=="ArrowLeft"&&e.key!=="ArrowRight") return;
e.preventDefault();
const i=order.indexOf(k),next=order[(i + (e.key==="ArrowRight"?1:order.length - 1)) % order.length];
renderPlatform(next);
const nb=tabsWrap.querySelector('button[data-p="' + next + '"]');
if (nb) nb.focus();
};
tabsWrap.append(tb);
}

const panel=el("div");
panel.id="ih_panel";panel.setAttribute("role","tabpanel");
pHead=el("h3");pHead.id="ih_phead";
stepsList=el("ol");stepsList.id="ih_steps";
panel.append(pHead,stepsList);

const foot=el("div","ih-foot");
const never=el("button","g","Don't show again");
never.type="button";never.id="ih_never";
never.onclick=()=>{closeHow();dismiss();};
const ok=el("button",null,"Got it");
ok.type="button";ok.id="ih_ok";
ok.onclick=()=>closeHow();
foot.append(never,ok);

dlg.append(top,sub,nativeWrap,tabsWrap,panel,foot);
document.body.append(scrim,dlg);
}

function openHow() {
buildHow();
if (howOpen) return;
const cap=RT.keep&&RT.keep.captured?RT.keep.captured():null;
const box=$("box");
if (cap&&cap.el===box) {prevFocus=box;prevBoxSel=[cap.s,cap.e];}
else if (document.activeElement===box) {prevFocus=box;prevBoxSel=[box.selectionStart,box.selectionEnd];}
else {prevFocus=document.activeElement;prevBoxSel=null;}
renderPlatform(detectPlatform());
syncNative();
howOpen=true;
scrim.classList.add("on");
dlg.classList.add("on");
dlg.scrollTop=0;
setBgInert(true);
const h=$("ih_title");
if (h) {try {h.focus({preventScroll:true});} catch (e) {}}
}

function closeHow() {
if (!howOpen) return;
howOpen=false;
if (scrim) scrim.classList.remove("on");
if (dlg) dlg.classList.remove("on");
setBgInert(false);
const f=prevFocus,sel=prevBoxSel,box=$("box");
prevFocus=null;prevBoxSel=null;
if (f===box&&box) {
try {box.focus({preventScroll:true});if (sel) box.setSelectionRange(sel[0],sel[1]);} catch (e) {}
} else if (f&&f.isConnected&&f.offsetParent!==null) {
try {f.focus({preventScroll:true});} catch (e) {}
} else if (box&&box.offsetParent!==null) {
try {box.focus({preventScroll:true});} catch (e) {}
}
}

function syncBar(d) {
const show=canShow(d!==undefined?d:RT.state());
if (show&&!bar) buildBar();
if (bar) {
bar.classList.toggle("on",show);
if (!howOpen) bar.inert=!!(RT.sheet&&RT.sheet.top());
}
}

RT.onBack(()=>{if (!howOpen) return false;closeHow();return true;});
RT.on("state",(d)=>syncBar(d));
RT.on("sheet",()=>{if (bar&&!howOpen) bar.inert=!!(RT.sheet&&RT.sheet.top());});

window.addEventListener("beforeinstallprompt",(e)=>{
try {e.preventDefault();} catch (err) {}
deferredPrompt=e;
syncNative();
});
window.addEventListener("appinstalled",()=>{
deferredPrompt=null;
syncNative();
closeHow();
dismiss();
});
try {
for (const q of ["(display-mode: standalone)","(display-mode: window-controls-overlay)"]) {
const mq=window.matchMedia&&window.matchMedia(q);
if (mq&&mq.addEventListener) mq.addEventListener("change",()=>{if (isStandalone()) {closeHow();syncBar();}});
}
} catch (e) {}
})();
