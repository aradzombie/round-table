"use strict";
(function () {
const RT=window.RT,$=RT.$,el=RT.el,toast=RT.toast,copyText=RT.copy;
const {body:fmtBody,spk:spkIcon}=RT.fmt;
RT.css("bubble",".dec{margin-top:8px;padding:8px;border:1px solid var(--line);border-radius:10px;background:var(--card)}.dec .dq{font-weight:600;margin-bottom:6px}.dopts{display:flex;flex-wrap:wrap;gap:6px}.dopts button{min-height:44px}button.dopt.picked{background:var(--acc);color:var(--onacc)}button.dopt.grey{opacity:.55}.dnote{display:block;margin-top:4px}button.qt{display:block;width:100%;text-align:left;margin:2px 0 6px;font-size:13px;min-height:44px}#msgmenu{display:none;position:fixed;z-index:95;left:8px;right:8px;bottom:calc(8px + env(safe-area-inset-bottom));flex-direction:column;gap:8px;padding:12px;border-radius:14px;background:var(--card);border:1px solid var(--line);box-shadow:0 6px 24px #0007}#msgmenu button{min-height:44px}#mmt{font-size:13px;color:var(--mut)}#mmscrim{display:none;position:fixed;inset:0;z-index:94;background:#0006}#fview{white-space:pre-wrap}#fview pre{white-space:pre-wrap;overflow-wrap:anywhere;padding:12px;margin:0}");
const isPass=(m)=>m.kind==="system"&&(m.flags||[]).includes("pass");
RT.isPass=isPass;
const decon=()=>RT.addon("decisions"),box=()=>$("box");
function firstLine(body) {for (const l of String(body||"").split("\n")) {const t=l.trim();if (t&&!/^DECIDE:/.test(t)) return t;} return "";}
function cleanBody(m) {
if (!m.decide||!m.decide.length||!decon()) return m.body;
const hide=new Set(m.decide.map((x)=>x.ln));
return String(m.body).split("\n").filter((_,i)=>!hide.has(i)).join("\n");
}
const blobs=new Map(),blobObj=new Map();
function fetchBlob(id) {
if (!blobs.has(id)) {
const dv=RT.device();
const pr=fetch("/api/file?id=" + encodeURIComponent(id),{headers:dv?{"X-RT-Device":dv}:{}})
.then((r)=>{if (!r.ok) throw new Error("http " + r.status);return r.blob();}).then((b)=>{blobObj.set(id,b);return URL.createObjectURL(b);});
pr.catch(()=>{if (blobs.get(id)===pr) blobs.delete(id);});
blobs.set(id,pr);
}
return blobs.get(id);
}
RT.on("tablechange",()=>{for (const u of blobs.values()) u.then((x)=>URL.revokeObjectURL(x),()=>{});blobs.clear();blobObj.clear();});
const TEXTEXT=/\.(txt|md|log|json|csv|py|js|ps1)$/i;
function saveBlobAs(u,name) {const a=el("a");a.href=u;a.download=name;a.rel="noopener";document.body.append(a);a.click();a.remove();}
function closeFile() {const f=$("fview");if (!f.classList.contains("on")) return false;f.classList.remove("on");$("ftext").textContent="";RT.sheet.inert();return true;}
function openFile(f) {
fetchBlob(f.id).then(async (u)=>{
if (f.kind==="pdf"||/\.pdf$/i.test(f.name)||!TEXTEXT.test(f.name)) {saveBlobAs(u,f.name);return;}
const t=await blobObj.get(f.id).text();
$("fname").textContent=f.name;$("ftext").textContent=t.length>400000?t.slice(0,400000) + "\n\n[Shown up to here; the file is longer.]":t;
$("fview").classList.add("on");$("fview").scrollTop=0;RT.sheet.inert();
}).catch(()=>toast("Could not open " + f.name + ". Tap it again to retry.",3500));
}
function closeViewer() {const v=$("viewer");if (!v.classList.contains("on")) return false;v.classList.remove("on");$("vimg").removeAttribute("src");return true;}
$("vx").onclick=closeViewer;$("fx").onclick=closeFile;
$("viewer").onclick=(e)=>{if (e.target===$("viewer")) closeViewer();};
RT.onBack(()=>closeMenuBox()||closeFile()||closeViewer());
function fileRow(files) {
const row=el("div","files");
for (const f of files) {
if (f.kind==="image") {
const b=el("button","thumb"),im=el("img");im.alt=f.name;
let ok=false;
const load=()=>{
b.classList.remove("bad");b.textContent="";b.append(im);b.setAttribute("aria-label","Open picture " + f.name);
fetchBlob(f.id).then((u)=>{im.src=u;ok=true;}).catch(()=>{ok=false;b.classList.add("bad");b.textContent="Could not load " + f.name + ". Tap to retry.";b.setAttribute("aria-label","Retry loading picture " + f.name);});
};
b.onclick=()=>{if (!ok) {load();return;} fetchBlob(f.id).then((u)=>{$("vimg").src=u;$("vimg").alt=f.name;$("viewer").classList.add("on");}).catch(()=>load());};
load();row.append(b);
} else {
const b=el("button","fl",(f.kind==="pdf"?"PDF: ":"File: ") + f.name + " (" + RT.size(f.size) + ")");
b.onclick=()=>openFile(f);row.append(b);
}
}
return row;
}
function paintDecisions() {
const decs=(RT.state()&&RT.state().decisions)||[];
for (const bx of document.querySelectorAll("#log .dec")) {
const d=decs.find((x)=>x.id===bx.dataset.did);if (!d) continue;
const note=bx.querySelector(".dnote");bx.dataset.state=d.state;bx.querySelector(".ddis").hidden=d.state!=="open";
if (d.state==="answered") {
for (const b of bx.querySelectorAll("button")) {b.disabled=true;b.classList.toggle("picked",+b.dataset.k===d.pick);b.classList.toggle("grey",+b.dataset.k!==d.pick);}
note.textContent="You picked: " + (d.o[d.pick]||"");
} else if (bx.dataset.busy!=="1") {
for (const b of bx.querySelectorAll("button")) {b.disabled=false;b.classList.remove("picked","grey");}
note.textContent=d.state==="dismissed"?"Dismissed. You can still pick.":"";
}
}
}
RT.paintDecisions=paintDecisions;
function buildDecBox(m,x) {
const bx=el("div","dec");bx.dataset.did=m.seq + "." + x.i;bx.dataset.table=RT.table();bx.dataset.mid=m.id;bx.setAttribute("role","group");bx.setAttribute("aria-label","A pick for you: " + x.q);
bx.append(el("div","dq",x.q));
const row=el("div","dopts");
x.o.forEach((opt,k)=>{
const b=el("button","g dopt",opt);b.dataset.k=k;
b.onclick=async ()=>{
if (bx.dataset.busy==="1"||bx.dataset.state==="answered") return;
bx.dataset.busy="1";for (const o of bx.querySelectorAll("button")) {o.disabled=true;if (+o.dataset.k===k) o.classList.add("picked");}
const ctx={table:bx.dataset.table,id:bx.dataset.mid,q:x.q,opt:x.o[k],i:x.i};
try {await RT.answerDecision(m.seq,k,x.i,ctx);if (RT.table()!==ctx.table||!bx.isConnected) return;await RT.poll(false);delete bx.dataset.busy;paintDecisions();}
catch (e) {if (RT.table()!==ctx.table||!bx.isConnected) return;toast(e.message,3500);delete bx.dataset.busy;for (const o of bx.querySelectorAll("button")) {o.disabled=false;o.classList.remove("picked");} await RT.poll(false);}
};
row.append(b);
});
const dis=el("button","g ddis","Dismiss");dis.setAttribute("aria-label","Dismiss this pick");
dis.onclick=async ()=>{dis.disabled=true;try {await RT.act("/api/decision-dismiss",{seq:m.seq,i:x.i});await RT.poll(false);} catch (e) {toast(e.message,3500);} dis.disabled=false;};
bx.append(row,dis,el("small","dnote",""));return bx;
}
let menuFor=null,menuPrev=null,menuWriter=null,lpDown=false,lpUntil=0,lpSafe=null;
function openMenu(m,opener) {
const c=RT.keep.captured(),bx=box(),had=c?c.el:document.activeElement;
menuWriter=had===bx?{s:c?c.s:bx.selectionStart,e:c?c.e:bx.selectionEnd}:null;
menuPrev=menuWriter?bx:(opener||(had!==document.body?had:null));
menuFor=m;$("mmt").textContent=RT.nameOf(m.author) + " #" + m.seq + ": " + RT.clip(firstLine(m.body),60);
const cp=$("mmcopy");cp.textContent="Copy message";clearTimeout(cp._t);
if (window.RTAskLocal) window.RTAskLocal.menu(m);
const mm=$("msgmenu");mm.dataset.writer=menuWriter?"1":"";mm.style.display="flex";$("mmscrim").style.display="block";RT.sheet.inert();
if (menuWriter) {if (document.activeElement!==bx) {try {bx.focus({preventScroll:true});bx.setSelectionRange(menuWriter.s,menuWriter.e);} catch (e) {}}}
else {try {$("mmreply").focus();} catch (e) {}}
}
function closeMenuBox(noFocus) {
const mm=$("msgmenu"),was=mm.style.display==="flex",prev=menuPrev,w=menuWriter,bx=box();
mm.style.display="none";$("mmscrim").style.display="none";mm.dataset.writer="";menuFor=null;menuPrev=null;menuWriter=null;RT.sheet.inert();
if (!was) return false;
if (noFocus===true) return true;
if (w) {try {if (document.activeElement!==bx) bx.focus({preventScroll:true});bx.setSelectionRange(w.s,w.e);} catch (e) {} return true;}
if (prev&&prev!==document.body&&prev.isConnected&&prev.focus) {try {prev.focus({preventScroll:true});} catch (e) {}}
return true;
}
RT.on("sheet",(id,on)=>{if (on) closeMenuBox(true);});
for (const n of [$("msgmenu"),$("mmscrim")]) {
n.addEventListener("mousedown",(e)=>{if (menuWriter&&document.activeElement===box()) e.preventDefault();});
n.addEventListener("click",(e)=>{if (lpDown||Date.now()<lpUntil) {e.preventDefault();e.stopImmediatePropagation();}},true);// the opening long press's own release never closes the sheet
}
function lpHold() { lpDown = true; clearTimeout(lpSafe); lpSafe = setTimeout(() => { lpDown = false; lpUntil = Date.now() + 450; }, 4000); }
function lpEnd() { if (!lpDown) return; lpDown = false; clearTimeout(lpSafe); lpUntil = Date.now() + 450; }
for (const e of ["pointerup", "pointercancel", "touchend", "touchcancel", "mouseup"]) document.addEventListener(e, lpEnd, true);
$("mmscrim").onclick = () => { if (lpDown || Date.now() < lpUntil) return; closeMenuBox(); };
$("mmreply").onclick = () => { const m = menuFor; closeMenuBox(); if (m) RT.reply.set(m); };
$("mmx").onclick = () => closeMenuBox();
$("mmcopy").onclick = () => {
const m = menuFor, b = $("mmcopy"); if (!m) return;
copyText(String(m.body == null ? "" : m.body)).then((ok) => {
clearTimeout(b._t); b.textContent = ok ? "Copied" : "Not copied";
if (!ok) toast("Could not copy. Select the text to copy it.", 3000);
b._t = setTimeout(() => { b.textContent = "Copy message"; if (ok && menuFor === m) closeMenuBox(); }, ok ? 900 : 2500);
});
};
function quoteStrip(m) {
const targetSeq = m.quote || (m.decides && m.decides.seq); if (!targetSeq) return null;
const t = RT.msgOf(targetSeq), label = m.quote ? "Replying to " : "Decides on ";
const b = el("button", "qt", label + (t ? t.author + " #" + targetSeq + ": " + RT.clip(firstLine(t.body), 70) : "#" + targetSeq));
b.setAttribute("aria-label", label + "message " + targetSeq + ". Tap to jump to it."); b.onclick = () => RT.jump(targetSeq); return b;
}
function bubble(m, ro) {
const f = m.flags || [];
const d = el("div", "m " + m.author + (m.kind === "system" ? " system" : "") + (!m.turn && m.kind !== "system" ? " comment" : "") + (f.includes("check") ? " check" : "") + (f.includes("talk") ? " talk" : "") + (f.includes("summary") ? " summary" : "") + (f.includes("heads-up") ? " hu" : "") + (f.includes("peer") ? " peer" : ""));
d.dataset.seq = m.seq;
if (m.kind === "system") {
d.textContent = m.body;
if (m.cancels) d.classList.add("cancelmark");
if (f.includes("pass")) { d.classList.add("passline"); d.dataset.pk = (m.reply_to || 0) + ":" + (m.round || 0); d.dataset.names = m.author; }
const mt = f.includes("newtable") && /(table-\d{8}-\d{6}(?:-[0-9a-f]{4})?\.jsonl)/.exec(m.body);
if (mt && !ro) {   // the "old table is kept" notice opens that table
d.classList.add("link"); d.style.cursor = "pointer"; d.setAttribute("role", "button"); d.tabIndex = 0; d.append(el("small", null, " Tap to open the old table."));
const go = () => RT.tables && RT.tables.openOld && RT.tables.openOld(mt[1]);
d.onclick = go; d.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } };
}
return d;
}
const h = el("div", "mh");
h.append(el("span", "who", RT.nameOf(m.author)), el("span", "when", RT.shortTime(m.time)));
if (f.includes("heads-up")) h.append(el("span", "tag hu", "Heads-up"));
if (f.includes("peer")) h.append(el("span", "tag peer", "Peer view, not an order"));
if (f.includes("redirect")) h.append(el("span", "tag", "redirect"));
if (m.voice) h.append(el("span", "tag", "(voice)"));
if (f.includes("held")) h.append(el("span", "tag", "held"));
if (f.includes("check")) h.append(el("span", "tag", "cross-check"));
if (f.includes("summary")) h.append(el("span", "tag", "Summary")); else if (f.includes("talk")) h.append(el("span", "tag", "Round " + (m.round || "?")));
if (!m.turn) h.append(el("span", "tag", "comment"));
if (m.author === "Owner" && !ro) { const ok = el("span", "sent", "✓"); ok.title = "Sent: the table has it"; ok.setAttribute("aria-label", "Sent: the table has it"); h.append(ok); }
if (!ro && window.RTPlayer && RTPlayer.canSpeak && m.author !== "Owner") {
const sp = el("button", "g spk", ""); spkIcon(sp, false); sp.dataset.st = "idle"; sp.dataset.seq = m.seq; sp.setAttribute("aria-label", "Read aloud"); sp.title = "Read aloud";
sp.onclick = () => { if (RTPlayer.playing && RTPlayer.playing() === m.seq) RTPlayer.stop(); else RTPlayer.read(m); };
h.append(sp);
}
d.append(h, fmtBody(ro ? m.body : cleanBody(m)));
if (m.files && m.files.length) d.append(fileRow(m.files));
if (ro) { d.dataset.ro = "1"; return d; }
if (m.author === "Owner" && (m.quote || m.decides)) { const q = quoteStrip(m); if (q) h.after(q); }
if (m.decide && m.decide.length && decon()) for (const x of m.decide) d.append(buildDecBox(m, x));
const more = el("button", "g more", "…"); more.setAttribute("aria-label", "More for message " + m.seq); more.title = "Reply, copy and more";
RT.keep.wrap(more); more.onclick = () => openMenu(m, more); h.append(more);
let t = null, x0 = 0, y0 = 0;
const stop = () => { if (t) { clearTimeout(t); t = null; } };
d.addEventListener("pointerdown", (e) => {
if (e.pointerType !== "touch" || (e.target.closest && e.target.closest("button, a"))) return;
RT.keep.capture(); x0 = e.clientX; y0 = e.clientY; stop();
t = setTimeout(() => { t = null; let sel = ""; try { sel = String(window.getSelection()); } catch (er) {} if (!sel) { try { if (navigator.vibrate) navigator.vibrate(25); } catch (er) {} lpHold(); openMenu(m); } }, 550);
}, { passive: true });
d.addEventListener("pointermove", (e) => { if (t && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) stop(); }, { passive: true });
for (const e of ["pointerup", "pointercancel", "pointerleave"]) d.addEventListener(e, stop, { passive: true });
return d;
}
RT.bubble = bubble;
if (window.RTPlayer && RTPlayer.onChange) RTPlayer.onChange((seq, loading) => {
for (const b of document.querySelectorAll("#log button.spk")) {
const on = seq != null && +b.dataset.seq === seq, ld = loading != null && +b.dataset.seq === loading;
spkIcon(b, on && !ld); b.dataset.st = ld ? "loading" : on ? "playing" : "idle"; b.classList.toggle("pl", on);
b.setAttribute("aria-label", ld ? "Loading" : on ? "Stop reading" : "Read aloud"); b.title = b.getAttribute("aria-label");
if (b.parentNode && b.parentNode.parentNode) b.parentNode.parentNode.classList.toggle("playing", on);
}
});
})();
