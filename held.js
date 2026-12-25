"use strict";
(function () {
const RT=window.RT,$=RT.$,el=RT.el,box=$("box");
let burstDue=0,bpickSig="";
RT.css("send","#burstbar{display:none}#bpick{flex:1 1 100%;display:none;flex-wrap:wrap;gap:6px}#burstbar.picking #bpick{display:flex}#bpick button{min-height:44px}#bpick button.g{background:transparent;color:var(--txt);border:1px solid var(--line)}#bpick button.on{background:color-mix(in srgb,var(--acc) 22%,transparent);color:var(--txt);border-color:var(--acc)}#bpick .sep{flex:1 1 100%;height:0}#burstbar[data-state=hold]:not(.picking){flex-wrap:nowrap;gap:6px}#burstbar[data-state=hold]:not(.picking) #btxt{flex:1 1 0;min-width:0}#burstbar[data-state=hold]:not(.picking) button{min-width:44px;padding:0 9px;flex:0 0 auto}");
RT.heldDue=(t)=>{burstDue=t;};
const audLabel=(a,d)=>a==="one"?(d&&d.burst&&d.burst.next_one?d.burst.next_one + " (Rotate AI)":"one AI"):a==="all"?"all of them":Array.isArray(a)?a.join(" and "):String(a);
function renderBurst(d) {
const bb=$("burstbar"),b=d.burst;
if (!b||d.paused) {bb.style.display="none";bb.classList.remove("picking");RT.emit("layout");return;}
burstDue=Date.now() + (b.due_in||0) * 1000;
if (bb.style.display!=="flex") RT.emit("layout");
bb.style.display="flex";bb.dataset.state=b.tap_needed?"tap":b.hold?"hold":b.typing?"typing":"count";
burstButtons(b,d);tickBurst();
}
function burstButtons(b,d) {
const bb=$("burstbar");
if (!$("bchg")) {
const c=el("button","g","Change");c.id="bchg";c.setAttribute("aria-label","Change who this waiting message goes to");
const x=el("button","g","Cancel");x.id="bcan";x.setAttribute("aria-label","Cancel this message: it is not asked");
const pk=el("div");pk.id="bpick";pk.setAttribute("role","group");pk.setAttribute("aria-label","Send this waiting message to");
$("bsend").after(c,x);bb.append(pk);
c.onclick=()=>{bb.classList.toggle("picking");bpickSig="";const s=RT.state();if (s&&s.burst) burstButtons(s.burst,s);};
x.onclick=cancelBurst;RT.keep.wrap(c);RT.keep.wrap(x);
}
$("bchg").setAttribute("aria-expanded",String(bb.classList.contains("picking")));
const one1=Array.isArray(b.audience)&&b.audience.length===1,sig=JSON.stringify([b.id,b.audience,b.mode,bb.classList.contains("picking"),(d.seats||[]).map((s)=>s.name)]);
if (sig===bpickSig) return;bpickSig=sig;
const pk=$("bpick");pk.textContent="";
const mk=(label,aud,on)=>{const o=el("button","g",label);o.setAttribute("aria-pressed",String(on));if (on) o.classList.add("on");o.onclick=()=>changeBurst(b.id,{audience:aud});return o;};
const eq=(x)=>JSON.stringify(b.audience)===JSON.stringify(x);
pk.append(mk("Rotate AI","one",b.audience==="one"),mk("All","all",b.audience==="all"));
for (const s of (d.seats||[]).filter((x)=>x.enabled!==false)) pk.append(mk(s.name,[s.name],eq([s.name])));
if (!one1) {pk.append(el("span","sep"));for (const [m,lab] of [["turns","Turns"],["all","All at once"]]) {const o=el("button","g",lab);o.setAttribute("aria-pressed",String(b.mode===m));if (b.mode===m) o.classList.add("on");o.onclick=()=>changeBurst(b.id,{mode:m});pk.append(o);}}
}
async function changeBurst(id,o) {try {await RT.post("/api/burst/change",{id,...o});} catch (e) {RT.paintBanner(e.message,true);} bpickSig="";await RT.poll(false);}
async function cancelBurst() {
const b=RT.state()&&RT.state().burst;if (!b) return;
try {
const r=await RT.post("/api/burst/cancel",{id:b.id});
$("burstbar").classList.remove("picking");
if (r&&r.text&&!box.value.trim()&&!RT.pending()) {box.value=r.text;RT.compose.resize();RT.canSend();RT.saveDraft();}
else if (r&&r.text) RT.toast("Cancelled, not asked. Your text: " + RT.clip(r.text,80),5000);
else RT.toast("Cancelled, not asked.",3000);
} catch (e) {RT.paintBanner(e.message,true);}
bpickSig="";await RT.poll(false);
}
RT.cancelBurst=cancelBurst;
function tickBurst() {
const bb=$("burstbar"),st=RT.state();
if (!st||!st.burst||bb.style.display==="none") return;
const b=st.burst,s=Math.max(0,Math.ceil((burstDue - Date.now()) / 1000));
$("btxt").textContent=b.tap_needed?"No AI is free (gone, or only when you tap). Tap Change to pick one, then Send now.":(b.hold?"Held. Tap Send now.":"Sending to " + audLabel(b.audience,st) + (s>0?" in " + s + " s":" now")) + (box.value.trim()?" Your new draft stays in the box.":"");
}
setInterval(tickBurst,250);
$("bsend").onclick=()=>RT.act("/api/burst",{action:"send"});
RT.on("state",renderBurst);
})();
