"use strict";
(function () {
const RT=window.RT,$=RT.$,el=RT.el;
const seatsOf=(d)=>(d&&Array.isArray(d.seats)?d.seats:[]);
const seatBy=(d,n)=>seatsOf(d).find((s)=>s.id===n||s.name===n);
const names=(d)=>seatsOf(d).filter((s)=>s.enabled!==false).map((s)=>s.name);
RT.seatNames=()=>names(RT.state());
RT.css("status","#dots{cursor:pointer;min-height:44px;display:inline-flex;align-items:center;gap:6px;padding:0 2px}.dot.off{background:transparent!important;box-shadow:inset 0 0 0 2px var(--mut)}body.isoffline #turn{opacity:.7}header{gap:6px;padding:6px 10px}header h1{font-size:15px;flex:1 0 auto;min-width:0}header button{padding:0 7px;min-height:44px;flex:none}#gear{min-width:44px;padding:0}#turn{font-size:12px;padding:3px 7px;max-width:34vw}");
let tmp=null;
const bn=$("banner");
function showBanner(text,isErr,retry) {
$("bantxt").textContent=text||"";
bn.className=isErr?"err":"";
bn.style.display=text?"block":"none";
const rb=$("banretry");rb.style.display=text&&retry?"":"none";rb.onclick=retry?(e)=>{e.stopPropagation();retry();}:null;
}
RT.showBanner=showBanner;
RT.addBanner(()=>{
const d=RT.state();if (!d) return null;
if (d.corrupt) return {text:"The table log is damaged: " + d.corrupt + " Nothing more is saved until it is repaired.",err:true};
if (d.mirror_error||d.derived_error) return {text:d.mirror_error||d.derived_error,err:true};
if (d.alert) return {text:d.alert + "  (tap to dismiss)",err:false};
return null;
});
RT.paintBanner=function (text,isErr,retry) {
if (text!==undefined) {tmp=text?{text,err:!!isErr,retry}:null;if (tmp) {showBanner(tmp.text,tmp.err,tmp.retry);return;}}
tmp=null;
for (const f of RT.banners) {const b=f();if (b) {showBanner(b.text,b.err,b.retry);return;}}
const d=RT.state(),n=d&&d.notes&&d.notes.table;
showBanner(n||"",false);
};
bn.onclick=async ()=>{const d=RT.state();if (d&&d.alert) {try {await RT.post("/api/alert-clear");} catch (e) {}} RT.clearAct();showBanner("");RT.poll(false);};
function thinkingNames(d) {return seatsOf(d).filter((s)=>s.enabled!==false&&s.status==="thinking").map((s)=>s.name);}
function headerState(d) {
if (d.paused) return {text:"STOPPED",title:"",cls:"stop"};
if (d.burst) return {text:d.burst.hold?"Held":"Sending...",title:"",cls:"me"};
const ALL=names(d),think=thinkingNames(d),wait=[];
const run=(d.turns||[]).find((x)=>x.state==="running");
if (run&&ALL.includes(run.up)) (think.includes(run.up)?think:wait).push(run.up);
for (const a of d.asks||[]) {
if (a.noreply||!(a.kind==="burst"||a.kind==="check"||a.kind==="talk")) continue;
for (const sl of a.slots||[]) {
if (sl.state==="thinking") {if (!think.includes(sl.who)) think.push(sl.who);}
else if (sl.state==="waiting") {if (!wait.includes(sl.who)) wait.push(sl.who);}
}
}
const only=wait.filter((w)=>!think.includes(w)),srt=(a)=>ALL.filter((w)=>a.includes(w));
const talking=Object.values(d.talks||{}).some((t)=>t.state==="running"||t.state==="summarizing");
const who=srt(think).length?"Thinking: " + srt(think).join(", "):only.length?"Waiting: " + srt(only).join(", "):"";
if (talking) return {text:"Discussing",title:"The AIs are discussing" + (who?" (" + who + ")":""),cls:"busy"};
if (who) return {text:window.innerWidth<400?who.split(":")[0]:who,title:who.replace(/^Thinking: /,"").replace(/^Waiting: /,"") + (srt(think).length?(think.length>1?" are thinking":" is thinking"):" asked, not started"),cls:"busy"};
return {text:"Ready",title:"",cls:"idle"};
}
RT.headerState=headerState;
function renderDots(d) {
const host=$("dots"),list=seatsOf(d),sig=list.map((s)=>s.id).join("|");
if (host.dataset.sig!==sig) {
host.dataset.sig=sig;host.textContent="";
for (const s of list) {const t=el("span","dot");t.dataset.w=s.name;if (s.colour) t.style.setProperty("--dc",s.colour);host.append(t);}
}
const off=!RT.online();
for (const dt of host.querySelectorAll(".dot")) {
const s=seatBy(d,dt.dataset.w),stt=s?s.status:"unknown";
dt.className="dot " + dt.dataset.w + " " + stt + (s&&s.enabled===false?" seat-off":"") + (off?" off":"");
const txt=dt.dataset.w + ": " + (off?"offline, last known ":"") + (stt==="unknown"?"no heartbeat yet":stt) + (s&&s.tap_only?", only when you tap its name":"");
dt.title=txt;dt.setAttribute("aria-label",txt);
}
host.setAttribute("role","button");host.tabIndex=0;host.setAttribute("aria-label","Seats: tap to open Settings");
}
$("dots").onclick=()=>RT.sheet.open("settings");
$("dots").onkeydown=(e)=>{if (e.key==="Enter"||e.key===" ") {e.preventDefault();RT.sheet.open("settings");}};
$("gear").onclick=()=>RT.sheet.open("settings");
const runbar=$("runbar");
let runKind="",armT=null,armN=0;
function runState(d) {
if (!d) return null;
if (d.paused) return {kind:"paused",text:"The table is stopped"};
const tk=Object.values(d.talks||{}).find((t)=>t.state==="running"||t.state==="summarizing");
if (tk) return {kind:"talk",text:tk.state==="summarizing"?"Discussing: writing the summary":"Discussing round " + (tk.round||1) + " of " + (tk.rounds||1)};
const th=thinkingNames(d);
for (const a of d.asks||[]) if (!a.noreply&&(a.kind==="burst"||a.kind==="check"||a.kind==="talk")) for (const s of a.slots||[]) if (s.state==="thinking"&&!th.includes(s.who)) th.push(s.who);
const ord=names(d);
return th.length?{kind:"think",text:"Thinking: " + th.sort((a,b)=>ord.indexOf(a) - ord.indexOf(b)).join(", ")}:null;
}
RT.runState=()=>runState(RT.state());
function disarm() {clearTimeout(armT);armT=null;armN=0;const b=$("runstop"),t=$("runtxt");if (runKind==="paused") b.textContent="Resume";else b.textContent="Stop";t.classList.remove("arm");if (t.dataset.base) {t.textContent=t.dataset.base;t.title=t.dataset.base;}}
function paintRun(d) {
const rs=runState(d);
runbar.hidden=!rs;
if (!rs) {runKind="";disarm();return;}
if (rs.kind!==runKind) {runKind=rs.kind;disarm();}
$("runtxt").dataset.base=rs.text;
if (!armT) {$("runtxt").textContent=rs.text;$("runtxt").title=rs.text;}
$("runstop").setAttribute("aria-label",rs.kind==="talk"?"Stop the discussion":rs.kind==="paused"?"Resume the table":"Stop the table");
if (!armT) $("runstop").textContent=rs.kind==="paused"?"Resume":"Stop";
}
$("runstop").onclick=async ()=>{
try {
if (runKind==="paused") await RT.post("/api/resume",{});
else if (runKind==="talk") await RT.post("/api/talk-stop",{});
else {
armN++;clearTimeout(armT);
if (armN>=3) {disarm();await RT.post("/api/stop",{});}
else {const m="Tap " + (3 - armN) + " more to pause the whole table";$("runstop").textContent="Tap " + (3 - armN) + " more";const t=$("runtxt");t.classList.add("arm");t.textContent=m;t.title=m;armT=setTimeout(disarm,3000);return;}
}
} catch (e) {RT.toast("Could not stop: " + e.message,3500);}
try {await RT.poll(false);} catch (e) {}
};
RT.keep.wrap($("runstop"));$("runstop").addEventListener("click",()=>setTimeout(()=>RT.keep.back(),0));
RT.on("state",(d)=>{
const hs=headerState(d),t=$("turn");
t.textContent=hs.text;t.title=hs.title;t.className=hs.cls;
renderDots(d);paintRun(d);
RT.emit("layout");
});
RT.on("online",()=>{const d=RT.state();if (d) renderDots(d);RT.paintBanner();});
})();
