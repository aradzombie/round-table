"use strict";
(function () {
const RT=window.RT,$=RT.$,el=RT.el;
let tok=0;
RT.css("tables","#tfind,#tvfind{width:100%;min-height:44px;padding:8px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--txt);font:inherit}#tlist button.tb{display:block;width:100%;text-align:left;margin:4px 0}");
const tname=(name)=>{const m=/table-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)/.exec(name||"");return m?RT.shortTime(m[1] + "-" + m[2] + "-" + m[3] + " " + m[4] + ":" + m[5]):name;};
const oldOpen=()=>$("tables").classList.contains("on")&&$("tlist").style.display==="none";
async function openList() {
RT.sheet.open("tables");tok++;
const list=$("tlist");list.style.display="";list.textContent="";$("tview").textContent="";$("thead").textContent="Old tables";$("tx").textContent="Close";
try {
const j=await RT.get("/api/tables");
if (!j.tables.length) list.append(el("small",null,"No old tables yet. A table you finish with New table is kept here, whole."));
const btns=[];
for (const t of j.tables) {const b=el("button","g tb");b.append(el("b",null,t.title||"(no question yet)"),el("small",null,tname(t.name) + "  (" + t.messages + " messages)"));b.dataset.find=((t.title||"") + " " + tname(t.name)).toLowerCase();b.onclick=()=>view(t.name);btns.push(b);}
if (j.tables.length>5) {const q=el("input");q.type="search";q.placeholder="Find a table";q.setAttribute("aria-label","Find an old table");q.id="tfind";q.oninput=()=>{const v=q.value.trim().toLowerCase();for (const b of btns) b.style.display=!v||b.dataset.find.includes(v)?"":"none";};list.append(q);}
for (const b of btns) list.append(b);
} catch (e) {list.append(el("small",null,"Could not load the list: " + e.message + " "));const rb=el("button","g s","Retry");rb.onclick=()=>openList();list.append(rb);}
}
async function view(name) {
const list=$("tlist"),vw=$("tview"),my=++tok;list.style.display="none";vw.textContent="Loading...";$("tx").textContent="Back";$("thead").textContent=tname(name) + " (read only)";
try {
const j=await RT.get("/api/table?name=" + encodeURIComponent(name));if (my!==tok) return;
vw.textContent="";const idx=new Map(j.messages.map((m)=>[m.seq,m]));
const bar=el("div","rowb"),qf=el("input");qf.type="search";qf.id="tvfind";qf.placeholder="Find in this table";qf.setAttribute("aria-label","Find in this table");
const jb=el("button","g s","Jump to newest");jb.onclick=()=>{const t=$("tables");t.scrollTop=t.scrollHeight;};
qf.oninput=()=>{const v=qf.value.trim().toLowerCase();for (const n of vw.querySelectorAll(".m")) n.style.display=!v||n.textContent.toLowerCase().includes(v)?"":"none";};
bar.append(qf,jb);vw.append(bar);
for (const m of j.messages) RT.placeMsg(vw,m,RT.bubble(m,true),idx);
} catch (e) {if (my===tok) {vw.textContent="Could not load: " + e.message + " ";const rb=el("button","g s","Retry");rb.onclick=()=>view(name);vw.append(rb);}}
}
function openOld(name) {if (!name) {openList();return;} RT.sheet.open("tables");$("tview").textContent="";view(name);}
async function runNew() {
RT.clearAct();let j=null;
try {j=await RT.post("/api/newtable",{});} catch (e) {RT.paintBanner(e.message,true,runNew);}
await RT.poll(false);
if (j) RT.toast("New table started. Tap here to open the old one.",6000,()=>{$("toast").style.display="none";openOld(j.archived);});
}
RT.tables={newTable:()=>RT.undoable("New table in 5 seconds. The old one is kept whole.",runNew),openOld};
RT.onBack(()=>{if (oldOpen()) {openList();return true;} return false;});
$("tx").onclick=()=>{if (oldOpen()) openList();else RT.sheet.close("tables");};
})();
