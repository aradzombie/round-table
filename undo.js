"use strict";
(function () {
const RT=window.RT,$=RT.$;
let toastT=null,cur=null,held=null,wait=null;
const q=[];
function show(text,ms,onTap,undo) {
const t=$("toast"),u=$("toastundo");
$("toasttxt").textContent=text;t.style.display="block";t.style.pointerEvents=onTap||undo?"auto":"";t.onclick=onTap||null;
u.style.display=undo?"":"none";u.onclick=(e)=>{e.stopPropagation();clearTimeout(toastT);t.style.display="none";if (undo) undo();};
clearTimeout(toastT);toastT=setTimeout(()=>{t.style.display="none";},ms||2000);
}
RT.toast=function (text,ms,onTap,undo) {
if (cur&&!undo) {held=[text,ms,onTap];return;}
show(text,ms,onTap,undo);
};
function next() {
if (cur||wait||!q.length) return;
const u=cur=q.shift(),ms=window.RTUNDO_MS||5000;
show(u.text,ms,null,()=>{
clearTimeout(u.t);cur=null;held=null;
show("Cancelled. Nothing changed.",2000);
if (q.length) wait=setTimeout(()=>{wait=null;next();},1500);
});
u.t=setTimeout(()=>{
cur=null;
try {u.go();} catch (e) {console.error("undoable",e);}
const h=held;held=null;
if (h) show(h[0],h[1],h[2]);
if (q.length) wait=setTimeout(()=>{wait=null;next();},h?1500:0);
},ms);
}
window.RTUNDO_MS=window.RTUNDO_MS||5000;
RT.undoable=function (text,go) {q.push({text,go,t:null});next();};
})();
