"use strict";
(function () {
const RT=window.RT,$=RT.$,el=RT.el,log=$("log"),newmsg=$("newmsg");
const seen=new Set(),ridSeen=new Set(),msgIndex=new Map(),lastBy={};
let unseen=0,huHidden=0,audioCtx=null;
RT.msgOf=(seq)=>msgIndex.get(seq);
RT.hasRid=(id)=>ridSeen.has(id);
RT.readLast=(who)=>{const m=lastBy[who];if (m&&window.RTPlayer&&RTPlayer.canSpeak) RTPlayer.read(m);else RT.toast("No message from " + who + " yet to read.");};
RT.css("chat",".ansgrp .m.late{border-left:3px solid var(--mut)}.m.cancelled>*:not(.mh){text-decoration:line-through;opacity:.6}.m.cancelled .more{display:none!important}.cancelmark{display:none!important}.tag.asked{background:transparent}");
let pinned=true,readAnc=null,seenCH=log.clientHeight,tallHold=false,progTop=-1;
const nearBottom=()=>log.scrollHeight - log.scrollTop - log.clientHeight<60;
function takeAnchor() {const lt=log.getBoundingClientRect().top;for (const n of log.querySelectorAll(".m")) {const r=n.getBoundingClientRect();if (r.bottom>lt + 4) return {n,off:r.top - lt};} return null;}
function restoreAnchor(a) {if (!a||!a.n.isConnected) return;log.scrollTop +=a.n.getBoundingClientRect().top - log.getBoundingClientRect().top - a.off;}
function keepPlace() {if (pinned) log.scrollTop=log.scrollHeight;else if (readAnc) restoreAnchor(readAnc);seenCH=log.clientHeight;}
function toBottom() {pinned=true;readAnc=null;log.scrollTop=log.scrollHeight;seenCH=log.clientHeight;}
function updateDown() {
const far=log.scrollHeight - log.scrollTop - log.clientHeight>150,show=unseen>0||far;
newmsg.style.display=show?"flex":"none";
newmsg.textContent=unseen>0?"↓ " + unseen + " new":"↓";
newmsg.setAttribute("aria-label",unseen>0?unseen + " new message" + (unseen>1?"s":"") + ", jump to the newest":"Jump to the newest message");
}
newmsg.onclick=()=>{log.scrollTop=log.scrollHeight;pinned=true;readAnc=null;unseen=0;updateDown();};
log.addEventListener("scroll",()=>{
if (log.clientHeight!==seenCH) keepPlace();
else if (progTop>=0&&Math.abs(log.scrollTop - progTop)<2) progTop=-1;
else {progTop=-1;pinned=nearBottom();readAnc=pinned?null:takeAnchor();tallHold=false;}
if (pinned) unseen=0;
updateDown();
});
if (window.ResizeObserver) new ResizeObserver(()=>keepPlace()).observe(log);
window.addEventListener("resize",keepPlace);
RT.on("layout",()=>setTimeout(keepPlace,0));
RT.place={
keep:keepPlace,toBottom,pinned:()=>pinned,
state:()=>({pinned,seq:readAnc&&readAnc.n.isConnected?+readAnc.n.dataset.seq:null,off:readAnc?readAnc.off:null}),
keyboard(on,changed) {
if (!changed) return;
const wasBottom=pinned;keepPlace();
if (wasBottom&&on) {
const all=log.querySelectorAll(".m"),last=all[all.length - 1];
if (last&&last.offsetHeight>log.clientHeight - 8) {log.scrollTop +=last.getBoundingClientRect().top - log.getBoundingClientRect().top - 8;pinned=false;readAnc={n:last,off:8};seenCH=log.clientHeight;tallHold=true;progTop=log.scrollTop;}
} else if (!on&&tallHold) {tallHold=false;toBottom();}
},
};
window.RTPlace=RT.place;
RT.jump=function (seq) {
const n=log.querySelector('.m[data-seq="' + seq + '"]');
if (!n) {RT.toast("That message is not on this screen.",2500);return;}
n.scrollIntoView({block:"center"});n.classList.add("flash");setTimeout(()=>n.classList.remove("flash"),1800);
};
const huStats={tone:0,buzz:0,landed:0};
window.RTHU={stats:huStats,hidden:()=>huHidden};
const pageTitle=()=>{document.title=(huHidden?"(" + huHidden + ") ":"") + "Round table";};
function huTone() {
huStats.tone++;
try {
const AC=window.AudioContext||window.webkitAudioContext;if (!AC) return;
audioCtx=audioCtx||new AC();if (audioCtx.state==="suspended") audioCtx.resume();
const t=audioCtx.currentTime;
for (const [fq,dl] of [[880,0],[1175,0.16]]) {
const o=audioCtx.createOscillator(),g=audioCtx.createGain();o.type="sine";o.frequency.value=fq;
g.gain.setValueAtTime(0.0001,t + dl);g.gain.exponentialRampToValueAtTime(0.18,t + dl + 0.02);g.gain.exponentialRampToValueAtTime(0.0001,t + dl + 0.14);
o.connect(g);g.connect(audioCtx.destination);o.start(t + dl);o.stop(t + dl + 0.16);
}
} catch (e) {}
}
function huLanded(m) {
huStats.landed++;
if (document.hidden) {huHidden++;pageTitle();}
if (!RT.settings.get().quiet) {huTone();huStats.buzz++;try {if (navigator.vibrate) navigator.vibrate([120,70,120]);} catch (e) {}}
RT.toast("Heads-up from " + m.author,3500);
}
document.addEventListener("visibilitychange",()=>{if (!document.hidden) {huHidden=0;pageTitle();}});
document.addEventListener("pointerdown",()=>{try {const AC=window.AudioContext||window.webkitAudioContext;if (AC&&!audioCtx) {audioCtx=new AC();if (audioCtx.resume) audioCtx.resume();}} catch (e) {}},{once:true,passive:true});
function mergePass(m) {
const n=log.querySelector('.m.passline[data-pk="' + (m.reply_to||0) + ":" + (m.round||0) + '"]');if (!n) return false;
const names=(n.dataset.names||"").split(", ").filter(Boolean);if (!names.includes(m.author)) names.push(m.author);
n.dataset.names=names.join(", ");n.textContent=names.join(", ") + " passed";return true;
}
function groupFor(host,q,make) {
let g=host.querySelector('.ansgrp[data-q="' + q + '"]');
if (g||make===false) return g;
const qn=host.querySelector('.m[data-seq="' + q + '"]');if (!qn) return null;
g=el("div","ansgrp");g.dataset.q=q;const f=el("div","gfoot");f.style.display="none";g.append(f);qn.after(g);return g;
}
function placeMsg(host,m,node,idx) {
const index=idx||msgIndex;
if (m.reply_to) {
const g=groupFor(host,m.reply_to,true);
if (g) {
let late=false;
for (const [k,x] of index) if (k>m.reply_to&&k<m.seq&&x.author==="Owner"&&x.kind!=="system") {late=true;break;}
if (late) {const qm=index.get(m.reply_to);node.classList.add("late");node.prepend(el("div","lateline","Late answer to your earlier message" + (qm?": “" + RT.clip(qm.body,70) + "”":" #" + m.reply_to)));}
else if (m.late) {node.classList.add("late");node.prepend(el("div","lateline","Late answer: it came after the table had moved on to the next AI"));}
g.insertBefore(node,g.querySelector(".gfoot"));return;
}
}
host.appendChild(node);
}
RT.placeMsg=placeMsg;
function markCancelled(c) {
const seqs=Array.isArray(c.seqs)?c.seqs:Array.from({length:Math.max(0,c.last - c.first + 1)},(_,i)=>c.first + i);
let changed=false;
for (const q of seqs) {
const n=log.querySelector('.m[data-seq="' + q + '"]');if (!n||n.classList.contains("cancelled")||!n.classList.contains("Owner")||n.classList.contains("system")) continue;
n.classList.add("cancelled");const h=n.querySelector(".mh");if (h) h.append(el("span","tag cancelled","Cancelled, not asked"));changed=true;
}
if (changed) for (const bx of log.querySelectorAll(".dec[data-state='answered']")) {delete bx.dataset.busy;delete bx.dataset.state;}
}
const joinNames=(a)=>a.length<2?a.join(""):a.slice(0,-1).join(", ") + " and " + a[a.length - 1];
RT.joinNames=joinNames;
function renderAsked(d) {// "Asked Gemini" on the message;a message still waiting says so
const byQ=new Map();
for (const a of d.asks||[]) if (a.kind==="burst"&&a.question_seq) {const l=byQ.get(a.question_seq)||[];for (const sl of a.slots) if (!l.includes(sl.who)) l.push(sl.who);byQ.set(a.question_seq,l);}
const waiting=d.burst&&!d.paused?[d.burst.first_seq,d.burst.last_seq]:null;
for (const [seq,mm] of msgIndex) {
if (mm.author!=="Owner"||mm.kind==="system") continue;
const n=log.querySelector('.m[data-seq="' + seq + '"]');if (!n) continue;
const h=n.querySelector(".mh");if (!h) continue;
let t=h.querySelector(".tag.asked");
const lab=waiting&&seq>=waiting[0]&&seq<=waiting[1]?"Not asked yet":byQ.has(seq)?"Asked " + joinNames(byQ.get(seq)):"";
if (!lab||n.classList.contains("cancelled")) {if (t) t.remove();continue;}
if (!t) {t=el("span","tag asked");const ok=h.querySelector(".sent");if (ok) h.insertBefore(t,ok);else h.append(t);}
if (t.textContent!==lab) t.textContent=lab;
}
}
const seatBy=(d,n)=>(Array.isArray(d.seats)?d.seats:[]).find((s)=>s.name===n||s.id===n);
function renderGroups(d) {
const S=RT.settings.get(),byQ=new Map();
for (const a of d.asks) if ((a.kind==="burst"||a.kind==="check")&&a.question_seq) {if (!byQ.has(a.question_seq)) byQ.set(a.question_seq,[]);byQ.get(a.question_seq).push(a);}
for (const q of byQ.keys()) groupFor(log,q,true);
for (const [k,x] of msgIndex) if (x.flags&&x.flags.includes("question")) groupFor(log,k,true);
for (const g of log.querySelectorAll(".ansgrp")) {
const q=+g.dataset.q,f0=g.querySelector(".gfoot"),f=document.createElement("div"),list=byQ.get(q)||[];
for (const a of list) {
for (const s of a.slots) {
const pre=a.kind==="check"?"Cross-check, ":"",sd=seatBy(d,s.who);
let lab="",cls=s.state;
if (s.state==="dropped") {lab=s.who + " dropped out (no heartbeat); the turns moved on";cls="noreply";}
else if (s.state==="waiting"||s.state==="thinking"||s.state==="failed") {
if (a.noreply&&a.kind==="check") continue;
if (a.turn&&!a.noreply&&s.state!=="failed"&&(d.turns||[]).some((x)=>x.q===q&&x.state==="running")) continue;
if (a.noreply) {lab=s.who + ": No reply yet" + (a.turn?" (the turns moved on; a late answer still lands here)":"");cls="noreply";}
else if (a.turn&&s.state==="waiting") lab=s.who + " is up (turn " + a.turn.pos + " of " + a.turn.of + ")";
else if (s.state==="failed") lab=s.who + ": did not finish" + (s.note?" (" + s.note + ")":"");
else lab=s.who + (s.state==="thinking"||(sd&&sd.status==="thinking")?" is thinking...":" is asked");
} else if (s.state==="sealed") lab=s.who + ": answered (shows with the others)";
else if (s.state==="superseded"&&a.turn&&s.note) {lab=s.who + ": skipped";cls="noreply";}
else if (s.state==="superseded") {lab=s.who + (a.noreply?": No reply yet (now on your newer message)":" moved to your newer message");cls="noreply";}
if (!lab) continue;
f.append(el("span","chip " + cls,pre + lab));
if (s.state==="failed"||(a.noreply&&s.state!=="superseded"&&sd&&sd.mode==="auto")) {const r=el("button","g s","Retry " + s.who);r.onclick=()=>RT.act("/api/retry",{ref:a.ref,who:s.who});f.append(r);}
}
}
const trun=(d.turns||[]).find((x)=>x.q===q&&x.state==="running");
const pend=list.find((a)=>a.kind==="burst"&&a.slots.some((s)=>["waiting","thinking","failed"].includes(s.state)));
if (pend&&d.burst&&d.burst.first_seq>q&&!d.paused) {
const u=el("button","g s uselatest","Use my latest message");u.title="Send your newer message now to the AI still working on this one. A late answer to this question still shows here.";
u.onclick=()=>RT.act("/api/use-latest",{ref:pend.ref});f.append(u);
}
const nAns=g.querySelectorAll(".m:not(.check):not(.passline)").length;
const busy=!!trun||list.some((a)=>a.kind==="burst"&&!a.noreply&&a.slots.some((s)=>s.state==="waiting"||s.state==="thinking"));
const solo=Array.isArray(d.seats)&&d.seats.filter((s)=>s.enabled!==false).length<2;   // one AI at the table: nobody else to check or discuss
if (nAns&&!d.paused&&!busy&&!solo) {
if ((d.xchecked||[]).includes(q)) f.append(el("small","xdone","Cross-checked"));
else {const c=el("button","g s xcheck","Cross-check");c.title="The other AIs look once: each cites a flaw, a check it ran, or a source, or stays silent.";c.onclick=()=>RT.act("/api/crosscheck",{q});f.append(c);}
}
renderTalk(d,g,q,f,nAns,busy);
const sig=f.textContent + "|" + [...f.querySelectorAll("button,select")].map((b)=>b.textContent + (b.disabled?"!":"")).join(",") + "|" + S.talk;
if (g.dataset.sig!==sig) {g.dataset.sig=sig;f0.textContent="";while (f.firstChild) f0.append(f.firstChild);}
f0.style.display=f0.childNodes.length?"":"none";
}
}
function renderTalk(d,g,q,f,nAns,busy) {
const S=RT.settings.get(),tk=(d.talks||{})[q],tks=Object.values(d.talks||{});
const running=tk&&(tk.state==="running"||tk.state==="summarizing"),anyRun=tks.some((t)=>t.state==="running"||t.state==="summarizing");
const qm=msgIndex.get(q),blind=!!(qm&&qm.flags&&(qm.flags.includes("blind")||qm.flags.includes("question")))||d.asks.some((a)=>a.kind==="blind");
if (running) {
f.append(el("span","chip thinking talkrun",tk.state==="summarizing"?"Talking: writing the summary":"Talking: round " + tk.round + " of " + tk.rounds));
for (const x of tk.dropped||[]) f.append(el("small","xdone talkdrop",x.who + " dropped out in round " + x.round + "."));
const sb=el("button","g s talkstop","Stop");sb.title="Stop the talk. No new round starts; answers already on the way still show.";sb.onclick=()=>RT.act("/api/talk-stop",{});f.append(sb);return;
}
if (busy||(!blind&&!nAns)||(Array.isArray(d.seats)&&d.seats.filter((s)=>s.enabled!==false).length<2)) return;
const wrap=el("span","talkbox"),sel=el("select","talkpick");sel.setAttribute("aria-label","Rounds for Then discuss");
for (let i=1;i<=5;i++) {const o=el("option",null,i + (i===1?" round":" rounds"));o.value=String(i);sel.append(o);}
sel.value=String(S.talk);
sel.onchange=()=>{S.talk=+sel.value;RT.settings.save();};
const b=el("button","g s talkgo","Then discuss");b.title="The AIs answer each other for the rounds you pick (what changed my mind), then one writes a 2-line summary. Anything you type stops it.";
if (blind||d.paused||anyRun) {b.disabled=true;sel.disabled=true;b.title=blind?"Let them talk is off for blind rounds.":d.paused?"The table is stopped.":"Another talk is running. Stop it first.";}
b.onclick=()=>RT.act("/api/talk",{q,rounds:+sel.value});
wrap.append(sel,b);f.append(wrap);
if (tk&&(tk.state==="done"||tk.state==="stopped")) {
for (const x of tk.dropped||[]) f.append(el("small","xdone talkdrop",x.who + " dropped out in round " + x.round + "."));
f.append(el("small","xdone talkend",tk.state==="stopped"?"Talk stopped after round " + (tk.stopped_round||tk.round||0) + ".":tk.early?"Talk ended early after round " + tk.round + " of " + tk.rounds + ": " + (tk.why||"done") + ".":"Talk ended: " + (tk.why||"done") + "."));
}
}
function reset() {
log.textContent="";seen.clear();ridSeen.clear();msgIndex.clear();unseen=0;for (const k of Object.keys(lastBy)) delete lastBy[k];
if (window.RTPlayer&&RTPlayer.stop) RTPlayer.stop();if (window.RTPlayer&&RTPlayer.reset) RTPlayer.reset();
}
RT.on("tablechange",()=>{reset();RT.emit("reset");});
let synced=false;
function cnHide() {synced=true;const n=$("connnote");if (n) n.style.display="none";}
setTimeout(()=>{const n=$("connnote");if (!synced&&n) n.textContent="Can't reach the table, retrying";},10000);
function render(d,first) {
const stick=first||pinned;let added=0;
for (const m of d.messages) {
if (seen.has(m.seq)) continue;
seen.add(m.seq);if (m.rid) ridSeen.add(m.rid);
if (m.kind!=="system") lastBy[m.author]=m;msgIndex.set(m.seq,m);
if (!(RT.isPass(m)&&mergePass(m))) placeMsg(log,m,RT.bubble(m));
if (!RT.isPass(m)) added++;
if (!first&&m.author!=="Owner"&&(m.flags||[]).includes("heads-up")) huLanded(m);
if (m.cancels) markCancelled(m.cancels);
}
if (window.RTPlayer&&RTPlayer.prefetch) for (const w of Object.keys(lastBy)) if (w!=="Owner") RTPlayer.prefetch(lastBy[w]);
if (added) {if (stick) {toBottom();unseen=0;} else {unseen +=added;keepPlace();}}
updateDown();
cnHide();
$("empty").style.display=(d.count||0)===0&&!log.querySelector(".m")?"block":"none";
renderAsked(d);renderGroups(d);
RT.paintDecisions();
}
RT.on("state",render);
})();
