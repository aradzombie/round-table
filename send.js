"use strict";
(function () {
const RT=window.RT,$=RT.$,el=RT.el,box=$("box"),sendBtn=$("send");
const DKEY="rt2_draft",PKEY="rt2_pending",OKEXT=/\.(jpe?g|png|webp|pdf|txt|md|log|json|csv|py|js|ps1)$/i;
const S=()=>RT.settings.get(),C=()=>RT.compose;
const atts=[],inflight=new Set();
let deferOnce=null,unverified=null,pending=null,upBusy=false,draftReady=false,draftSaveT=null,draftStale=null,deferReply=null,needsPick=false,stateOk=false,restored=false,hooked=false,mine=false,hadFile=false,myT=0,lastInput=0,lastPing=0,trailT=null;
try {
if (!localStorage.getItem("rt2_mig")) {
localStorage.setItem("rt2_mig","1");
const t=localStorage.getItem("rt_draft");let m=null;try {m=JSON.parse(localStorage.getItem("rt_draft_meta")||"null");} catch (e) {}
if (t&&!localStorage.getItem(DKEY)) {const r=m&&m.v===2&&m.text===t?m:{};r.v=2;r.text=t;r.t=Date.now();r.files=localStorage.getItem("rt_draft_file")==="1"?["a file"]:[];localStorage.setItem(DKEY,JSON.stringify(r));}
const pd=localStorage.getItem("rt_pending");if (pd&&!localStorage.getItem(PKEY)) localStorage.setItem(PKEY,pd);
}
} catch (e) {}
try {hadFile=((stored()||{}).files||[]).length>0;} catch (e) {}
let replyTo=null;
RT.reply={
set(m,quiet) {
replyTo={seq:m.seq,author:m.author};
$("rptxt").textContent="Replying to " + m.author + " #" + m.seq + ": " + RT.clip((String(m.body||"").split("\n").find((l)=>l.trim()&&!/^DECIDE:/.test(l.trim()))||""),60);
$("replystrip").style.display="flex";
if (!quiet) {try {box.focus();} catch (e) {}}
saveDraftSoon();
},
clear(seq) {if (seq!=null&&replyTo&&replyTo.seq!==seq) return;replyTo=null;$("replystrip").style.display="none";saveDraftSoon();},
get:()=>(replyTo?replyTo.seq:null),full:()=>replyTo,
};
$("rpx").onclick=()=>{RT.reply.clear();RT.keep.back();};
RT.keep.wrap($("rpx"));
function stored() {try {return JSON.parse(localStorage.getItem(DKEY)||"null");} catch (e) {return null;}}
const route=()=>JSON.stringify([box.value,C().once()||null,S().aud,S().mode||"",replyTo?replyTo.seq:null,atts.map((a)=>a.file.name),needsPick]);
let lastW=null,adopting=false,declinedT=0;
function draftMeta() {return {v:2,t:myT,text:box.value,table:(!replyTo&&deferReply?deferReply.table:RT.table())||"",audOnce:C().once()||null,aud:S().aud,mode:S().mode||"",reply:replyTo||(deferReply?deferReply.reply:null),s:box.selectionStart,e:box.selectionEnd,files:atts.map((a)=>a.file.name),needsPick};}
function applyRecord(m) {
adopting=true;
try {
const s=S(),oldQ=replyTo?replyTo.seq:null;let ch=false;
if (["","turns","all"].includes(m.mode)&&s.mode!==m.mode) {s.mode=m.mode;ch=true;}
if (["one","all"].includes(m.aud)&&s.aud!==m.aud) {s.aud=m.aud;ch=true;}
if (ch) RT.settings.save();
const sd=m.audOnce&&((RT.state()&&RT.state().seats)||[]).find((x)=>x.name===m.audOnce);
mine=true;try {C().setOnce(sd&&sd.enabled!==false?m.audOnce:null);} finally {mine=false;}
needsPick=!!m.needsPick||!!(m.audOnce&&!(sd&&sd.enabled!==false));
box.value=m.text||"";replyTo=null;$("replystrip").style.display="none";
const t=m.reply&&m.reply.seq&&m.table&&m.table===RT.table()?RT.msgOf(m.reply.seq):null;
if (t) RT.reply.set(t,true);
C().render();C().resize();canSend();
if ((m.files||[]).length) staleShow("That draft had " + m.files.length + " file(s) (" + m.files.join(", ") + ") attached in another tab. The files stay there, so this one goes without them.",true);
else if (oldQ!==(replyTo?replyTo.seq:null)) staleShow("Your draft changed in another tab: it " + (replyTo?"now replies to " + replyTo.author + " #" + replyTo.seq:"no longer replies to anything") + ". Check it, then tap Send again.");
} finally {adopting=false;}
lastW=route();
}
function adoptNewer() {
const m=stored();if (!m||!(m.t>myT)||m.v!==2) return false;
if (declinedT===m.t) return false;
const prevT=myT;myT=m.t;
if ((m.text||"")===box.value&&m.aud===S().aud&&(m.mode||"")===(S().mode||"")&&(m.audOnce||null)===(C().once()||null)&&!!m.needsPick===needsPick&&((m.reply&&m.reply.seq)||null)===(replyTo?replyTo.seq:null)&&(m.files||[]).join("|")===atts.map((a)=>a.file.name).join("|")) {lastW=route();return false;}
if (atts.length) {myT=prevT;declinedT=m.t;staleShow("Another tab changed the draft. This tab keeps its own words, who it goes to and its files together.",true);return false;}
applyRecord(m);return true;
}
function saveDraft() {
if (adoptNewer()||adopting) return;
const sg=route();
if (sg!==lastW) {
try {
if (box.value||atts.length) {myT=Math.max(Date.now(),myT + 1);localStorage.setItem(DKEY,JSON.stringify(draftReady?draftMeta():Object.assign({},stored(),{v:2,t:myT,text:box.value,files:atts.map((a)=>a.file.name)})));}
else if (lastW!==null) {
const o=stored();if (o&&o.v===2&&o.t>myT) {lastW=sg;return;}
myT=Math.max(Date.now(),myT + 1);localStorage.setItem(DKEY,JSON.stringify({v:2,t:myT,text:"",table:RT.table()||"",audOnce:null,aud:S().aud,mode:S().mode||"",reply:null,s:0,e:0,files:[],needsPick:false}));}
} catch (e) {}
lastW=sg;
}
if (!box.value&&!atts.length) {$("filenote").style.display="none";needsPick=false;}
}
function saveDraftSoon() {if (adopting) return;clearTimeout(draftSaveT);draftSaveT=setTimeout(saveDraft,250);}
RT.saveDraft=saveDraft;RT.saveDraftSoon=saveDraftSoon;
window.addEventListener("storage",(e)=>{if (e.key===DKEY) adoptNewer();});
document.addEventListener("selectionchange",()=>{if (document.activeElement===box&&box.value) saveDraftSoon();});
window.addEventListener("pagehide",saveDraft);
document.addEventListener("visibilitychange",()=>{if (document.hidden) saveDraft();});
try {const m=stored();if (m&&m.v===2&&m.text&&!box.value) {box.value=m.text;if (m.t) myT=m.t;}} catch (e) {}
function staleShow(text,att) {draftStale={text,ack:false,att:!!att};$("draftnotetxt").textContent=text;$("draftnote").style.display="flex";}
function staleClear() {draftStale=null;$("draftnote").style.display="none";}
RT.staleShow=staleShow;
$("draftnotex").onclick=()=>{if (draftStale) draftStale.ack=true;$("draftnote").style.display="none";RT.keep.back();};
RT.keep.wrap($("draftnotex"));
function restoreDraftMeta() {
const m=stored();draftReady=true;
if (!m||m.v!==2||!box.value||m.text!==box.value) {saveDraft();return;}
if (m.t) myT=m.t;
const lost=[],d=RT.state()||{},c=C();if (m.needsPick) needsPick=true;
if (m.mode==="turns"||m.mode==="all") {if (S().mode!==m.mode) {S().mode=m.mode;RT.settings.save();}}
if (m.audOnce) {
const s=(d.seats||[]).find((x)=>x.name===m.audOnce);
if (!d.seats) {mine=true;try {c.setOnce(m.audOnce);} finally {mine=false;}deferOnce=m.audOnce;}
else if (s&&s.enabled!==false) {mine=true;try {c.setOnce(m.audOnce);} finally {mine=false;}} else {needsPick=true;lost.push("it was for " + m.audOnce + ", who is switched off");}
}
if (m.reply&&m.reply.seq&&!RT.table()) deferReply={reply:m.reply,table:m.table};// fix2: no state yet (first poll failed): decide once a table is known
else if (m.reply&&m.reply.seq) {
const t=RT.msgOf(m.reply.seq);
if (m.table&&m.table===RT.table()&&t) RT.reply.set(t,true);
else lost.push("it replied to " + (m.reply.author||"message") + " #" + m.reply.seq + (m.table&&m.table!==RT.table()?" on the old table":", which is not on this table"));
}
if (Number.isInteger(m.s)&&Number.isInteger(m.e)&&m.e<=box.value.length) {try {box.setSelectionRange(m.s,m.e);} catch (e) {}}
c.render();
if (lost.length) staleShow("Your saved draft changed: " + lost.join("; ") + ". It now goes to " + c.audText(c.aud()) + " (" + c.modeName(c.mode()) + ").");
saveDraft();
}
function savePending() {
try {
const p=pending;if (!p) {localStorage.removeItem(PKEY);return;}
localStorage.setItem(PKEY,JSON.stringify({id:p.id,text:p.text,table:p.table||RT.table(),aud:p.aud,mode:p.mode,redirect:!!p.redirect,voice:!!p.voice,disc:!!p.disc,rounds:p.rounds||1,reply:p.reply||null,
atts:(p.atts||[]).map((a)=>({key:a.key,rid:a.rid,id:a.id||"",name:a.file.name,size:a.file.size}))}));
} catch (e) {}
}
function restorePending() {
let sv=null;try {sv=JSON.parse(localStorage.getItem(PKEY)||"null");} catch (e) {}
if (!sv||pending||!sv.id) return;
if ((RT.table()&&sv.table!==RT.table())||box.value!==sv.text) {try {localStorage.removeItem(PKEY);} catch (e) {} return;}
if (!RT.table()) unverified=sv.table;
if (RT.hasRid(sv.id)) {// fix2: it already arrived: the same cleanup as a finished send
pending={id:sv.id,table:sv.table,text:sv.text,atts:atts.slice(),aud:sv.aud||S().aud,reply:sv.reply||null};
finishPending();return;}
const keep=[],lost=[];
for (const a of sv.atts||[]) (a.id?keep:lost).push(a);
for (const a of atts.slice()) dropAtt(a,false);
for (const a of keep) atts.push({key:a.key,file:{name:a.name,size:a.size},rid:a.rid,id:a.id,url:"",ctl:null,sent:true,restored:true});
renderAtts();
pending={id:sv.id,table:sv.table,text:sv.text,sig:keep.map((a)=>a.key).join(","),atts:atts.slice(),redirect:!!sv.redirect,voice:!!sv.voice,aud:sv.aud||S().aud,mode:sv.mode||C().mode(),disc:!!sv.disc,rounds:sv.rounds||1,reply:sv.reply||null,
failed:"The last send did not finish before the page closed." + (lost.length?" " + lost.length + " file(s) did not upload: pick them again.":"")};
RT.paintBanner();renderRetryTo();canSend();
}
function finishPending() {
if (!pending) return;
C().sent(pending.aud,box.value===pending.text);
if (box.value===pending.text) {box.value="";C().resize();if (window.RTStt) RTStt.clearVoice();}
for (const a of pending.atts||[]) dropAtt(a,false);
if (!box.value.trim()&&!atts.length) {RT.reply.clear();if (C().once()) {mine=true;try {C().setOnce(null);} finally {mine=false;}}}// fix8: nothing left in the draft: retire the reply and the one-time route
else if (pending.reply) RT.reply.clear(pending.reply);
pending=null;savePending();saveDraft();RT.place.toBottom();staleClear();renderRetryTo();RT.paintBanner();
}
RT.on("reset",()=>{
const rp=replyTo;deferReply=null;pending=null;savePending();RT.reply.clear();needsPick=false;
if (rp) staleShow("A new table started. Your reply to " + rp.author + " #" + rp.seq + " was on the old table, so it no longer applies. It now goes to " + C().audText(C().aud()) + ".");
if (box.value.trim()) RT.toast("A new table started. Your unsent text is still in the box.",5000);
});
RT.on("state",(d)=>{
if (deferReply&&RT.table()) {const q=deferReply;deferReply=null;const t=q.table===RT.table()?(RT.msgOf(q.reply.seq)||d.messages.find((x)=>x.seq===q.reply.seq)):null;
if (t&&!replyTo) RT.reply.set(t,true);else if (!t) {saveDraft();staleShow("Your saved draft changed: it replied to " + (q.reply.author||"message") + " #" + q.reply.seq + (q.table&&q.table!==RT.table()?" on the old table":", which is not on this table") + ". It now goes to " + C().audText(C().aud()) + " (" + C().modeName(C().mode()) + ").");}}
if (deferOnce&&d.seats) {const n=deferOnce,s=d.seats.find((x)=>x.name===n);deferOnce=null;if (C().once()===n&&!(s&&s.enabled!==false)) {needsPick=true;mine=true;try {C().setOnce(null);} finally {mine=false;}saveDraft();staleShow("Your saved draft changed: it was for " + n + ", who is switched off. It now goes to " + C().audText(C().aud()) + " (" + C().modeName(C().mode()) + ").");}}
if (unverified&&RT.table()) {const u=unverified;unverified=null;if (u!==RT.table()&&pending) {pending=null;savePending();canSend();}}
stateOk=true;for (const m of d.messages) if (pending&&m.rid===pending.id) finishPending();hookCompose();renderRetryTo();canSend();});
function dictBusy() {const m=$("mic");return!!(m&&(m.classList.contains("on")||m.classList.contains("work")||(window.RTDictate&&RTDictate.active())));}
function isReady() {return stateOk&&restored&&!deferOnce;}// fix1: a good first state, the draft and the pending all restored
function canSend() {
const has=!!(box.value.trim()||atts.length);
if (!has&&pending&&!upBusy) {pending=null;savePending();}
if (pending&&pending.failed&&!upBusy&&(pending.text!==box.value||pending.sig!==atts.map((a)=>a.key).join(","))) {pending=null;savePending();renderRetryTo();RT.paintBanner();}
sendBtn.disabled=upBusy||!has||dictBusy()||!isReady();
sendBtn.title=isReady()?"":"Loading…";
document.body.classList.toggle("hastext",has);
}
RT.canSend=canSend;
function badSeats(a) {const d=RT.state();if (!d||!Array.isArray(d.seats)||!Array.isArray(a)) return [];return a.filter((n)=>{const x=d.seats.find((y)=>y.name===n);return!x||x.enabled===false;});}
function hookCompose() {
if (hooked||!C()||!C().setOnce) return;hooked=true;
const o=C().setOnce;C().setOnce=function (a) {if (!a&&!mine&&C().once()) needsPick=true;const r=o.apply(this,arguments);saveDraftSoon();return r;};
$("aud").addEventListener("click",()=>{needsPick=false;saveDraftSoon();});
}
function refuse(bad) {RT.toast("Choose who this goes to" + (bad&&bad.length?": " + bad.join(" and ") + (bad.length>1?" are":" is") + " switched off or gone.":"."),4500);}
function snapNow() {const c=C();return JSON.stringify([box.value,atts.map((a)=>a.key).join(","),RT.reply.get()||null,c.aud(),c.mode(),RT.table()]);}
async function checkArrived(oid) {// fix5: a state read that STARTS now, on the same table; true = arrived, false = it did not, null = no good answer
if (RT.hasRid(oid)) return true;
let tm=0;
try {
const ctl=window.AbortController?new AbortController():null;if (ctl) tm=setTimeout(()=>ctl.abort(),5000);
const r=await fetch("/api/state?after=0",{cache:"no-store",headers:RT.device()?{"X-RT-Device":RT.device()}:{},signal:ctl?ctl.signal:undefined});
if (!r.ok) return null;
const j=await r.json();
if (RT.table()&&j.table!==RT.table()) return null;
return (j.messages||[]).some((m)=>m.rid===oid);
} catch (e) {return null;} finally {clearTimeout(tm);}
}
function doSend(force,retry) {const run=sendOnce(force,retry);inflight.add(run);const done=()=>inflight.delete(run);run.then(done,done);return run;}
async function sendOnce(force,retry) {
if (!isReady()) {RT.toast("Still loading, try again in a moment.",3000);return false;}
if (dictBusy()) return false;// fix10:Enter and "Send now" too:never stop (and discard) a recording by sending
if (window.RTDictate) RTDictate.stop();
if (sendBtn.disabled||upBusy) return false;
hookCompose();
if (needsPick) {refuse();return false;}
if (draftStale&&!draftStale.ack&&!force) {draftStale.ack=true;RT.toast("Check who it goes to (above the box), then tap Send again.",3500);return false;}
if (!box.value.trim()&&!atts.length) {pending=null;savePending();canSend();return false;}
const sig=atts.map((a)=>a.key).join(","),c=C();
if (!retry&&pending&&pending.failed&&pending.text===box.value&&pending.sig===sig&&((pending.reply||null)!==(RT.reply.get()||null)||JSON.stringify(pending.aud)!==JSON.stringify(c.aud())||(pending.mode||c.mode())!==c.mode())) {
// fix2: an ordinary Send of a changed quote or recipient is a new send: first settle the failed original (never both)
const oid=pending.id,snap=snapNow();upBusy=true;sendBtn.disabled=true;let got=null;// fix6: the draft at the tap
try {got=await checkArrived(oid);} finally {upBusy=false;}
if (got===null) {RT.toast("Your first message may have arrived. Checking…",4500);RT.poll(false);canSend();return false;}
const same=snapNow()===snap;
if (got||RT.hasRid(oid)) {
if (!pending||pending.id!==oid) {if (!box.value.trim()&&!atts.length) {RT.reply.clear();mine=true;try {c.setOnce(null);} finally {mine=false;}saveDraft();}RT.toast("Your earlier message had already arrived.",3500);canSend();return true;}
finishPending();
if (same||(!box.value.trim()&&!atts.length)) {// arrived and nothing real left in the box: retire the reply and the one-time route
RT.reply.clear();mine=true;try {c.setOnce(null);} finally {mine=false;}saveDraft();RT.toast("Your earlier message had already arrived.",3500);canSend();return true;}
RT.toast("Your draft changed while checking. Tap Send again.",4500);canSend();return false;}
if (!pending||pending.id!==oid) {canSend();return true;}
if (!same) {RT.toast("Your draft changed while checking. Tap Send again.",4500);canSend();return false;}
pending=null;savePending();renderRetryTo();RT.paintBanner();RT.toast("Your earlier message was not sent; sending the new one.",3500);
}
const fresh=!pending||pending.text!==box.value||pending.sig!==sig;
if (fresh) {
pending={id:RT.uid(),table:RT.table(),text:box.value,sig,atts:atts.slice(),redirect:false,voice:!!(window.RTStt&&RTStt.voiceNow()),aud:c.aud(),mode:c.mode(),disc:!!S().disc,rounds:S().talk,reply:RT.reply.get()};
}
{const bad=badSeats(pending.aud);if (bad.length) {if (fresh) pending=null;refuse(bad);renderRetryTo();canSend();return false;}}
if (!pending.text.trim()&&!pending.atts.length) {pending=null;savePending();canSend();return false;}// never post empty text
upBusy=true;sendBtn.disabled=true;
try {
if (pending.failed) {
await RT.poll(false);
if (!pending) return true;
if (RT.hasRid(pending.id)) {finishPending();return true;}
}
pending.failed=null;
const p=pending;savePending();RT.paintBanner();
try {
for (const a of p.atts) if (!a.id) {typingPing({active:true,force:true});a.id=await uploadAtt(a);savePending();}
await RT.post("/api/post",{author:"Owner",body:p.text,request_id:p.id,redirect:p.redirect,...(p.voice?{voice:true}:{}),audience:p.aud,mode:p.mode||c.mode(),files:p.atts.map((a)=>a.id),...(p.disc?{discuss_after:true,rounds:p.rounds||1}:{}),...(p.reply?{reply_to:p.reply}:{})});
if (pending===p) finishPending();
unsignedNote();
} catch (e) {if (pending===p) {p.failed=e.message;savePending();}}
} finally {upBusy=false;canSend();}
await RT.poll(false);renderRetryTo();RT.paintBanner();canSend();
return!pending;
}
// audit: a browser with no enrolled key gets no [own post] tag on its posts: say so once, in one small line
function unsignedNote() {try {const st=RT.state();if (!(st&&st.settings&&st.settings.act)||RT.device()||localStorage.getItem("rt_unsigned_told")) return;localStorage.setItem("rt_unsigned_told","1");if (RT.toast) RT.toast("This browser is not signed in yet, so seats will not treat your posts as instructions. To sign in: Settings, New phone link, open the link here.",8000);} catch (e) {}}
RT.doSend=doSend;
RT.pending=()=>pending;
sendBtn.onclick=()=>doSend();
RT.addBanner(()=>(pending&&pending.failed?{text:"Not sent: " + pending.failed + " Retry sends the same message, so it can never post twice.",err:true,retry:()=>doSend(false,true)}:null));
RT.answerDecision=async (seq,k,di,ctx)=>{
const m=RT.msgOf(seq);
if (ctx) {
const y=m&&(m.decide||[]).find((z)=>z.i===ctx.i);
if (ctx.table!==RT.table()||!m||(ctx.id!=null?String(m.id)!==String(ctx.id):!y||y.q!==ctx.q||!(y.o||[]).includes(ctx.opt))) throw new Error("That question is from an earlier table, so nothing was sent.");
return RT.post("/api/post",{author:"Owner",body:ctx.q + ": " + ctx.opt,request_id:"decide-" + seq + "-" + ctx.i,audience:C().aud(),mode:C().mode(),decides:seq,decides_i:ctx.i});
}
const x=m&&(m.decide||[]).find((y)=>y.i===(di||0));if (!x) throw new Error("That question is gone.");
return RT.post("/api/post",{author:"Owner",body:x.q + ": " + x.o[k],request_id:"decide-" + seq + "-" + x.i,audience:C().aud(),mode:C().mode(),decides:seq,decides_i:x.i});
};
function renderRetryTo() {
const r=$("retryto"),c=C();
if (!pending||!pending.failed) {if (r.style.display!=="none") {r.style.display="none";RT.emit("layout");} return;}
if (r.style.display!=="flex") {r.style.display="flex";RT.emit("layout");}
$("retrytxt").textContent="Retry to: " + c.audText(pending.aud) + " (" + c.modeName(pending.mode) + ")";
const chg=$("retrychg"),diff=JSON.stringify(c.aud())!==JSON.stringify(pending.aud)||(pending.mode||c.mode())!==c.mode();
chg.style.display=diff?"":"none";chg.textContent="Send to " + c.audText(c.aud()) + " (" + c.modeName(c.mode()) + ") instead";
}
RT.renderRetryTo=renderRetryTo;
$("retrychg").onclick=async ()=>{
if (!pending) return;await RT.poll(false);if (!pending) return;
if (RT.hasRid(pending.id)) {finishPending();RT.toast("That message had already arrived.",3000);canSend();return;}
pending=null;needsPick=false;savePending();saveDraftSoon();renderRetryTo();RT.paintBanner();canSend();
};
function attMsg(t) {RT.paintBanner(t,true);setTimeout(()=>{if ($("bantxt").textContent===t) RT.paintBanner("");},5000);}
const MAXF=5,ALLACC=$("filein").accept,FILEACC="application/pdf,text/plain,.pdf,.txt,.md,.log,.json,.csv,.py,.js,.ps1";   // 5 = the server's MAX_FILES
function addFiles(list) {
const notes=[],left=[];
for (const f of list) {
if (atts.length>=MAXF) {left.push(f.name);continue;}
if (!OKEXT.test(f.name)) {notes.push("Only a jpg, png or webp picture, a PDF, or a text file can be attached.");continue;}
if (f.size>10 * 1024 * 1024) {notes.push(f.name + " is over 10 MB.");continue;}
if (!f.size) {notes.push(f.name + " is empty.");continue;}
const key=RT.uid();atts.push({key,file:f,rid:"u" + key,id:"",url:/^image\//.test(f.type)?URL.createObjectURL(f):"",ctl:null});
}
if (left.length) notes.unshift("At most " + MAXF + " files on one message. Left out: " + left.join(", ") + ".");
if (notes.length) {const t=notes.filter((x,i)=>notes.indexOf(x)===i).join(" ");attMsg(t);if (left.length&&RT.toast) RT.toast(t,7000);}
renderAtts();canSend();
}
// Phones: the paperclip asks Photos (the phone's own multi-pick screen) or Files. A computer opens the file window as before.
const am=$("attmenu"),asc=$("attscrim");
function attClose(back) {
if (am.hidden) return false;
am.hidden=true;asc.style.display="none";$("attach").setAttribute("aria-expanded","false");
if (back!==false) {try {$("attach").focus({preventScroll:true});} catch (e) {}}
return true;
}
function attOpen() {
const r=$("attach").getBoundingClientRect();
am.style.bottom=Math.max(8,window.innerHeight - r.top + 8) + "px";
am.hidden=false;asc.style.display="block";$("attach").setAttribute("aria-expanded","true");
try {$("attpic").focus({preventScroll:true});} catch (e) {}
}
RT.onBack(()=>attClose());
asc.onclick=()=>attClose();
$("attach").setAttribute("aria-haspopup","menu");$("attach").setAttribute("aria-expanded","false");
$("attach").onclick=()=>{
if (!RT.touch) {$("filein").accept=ALLACC;$("filein").click();return;}
if (am.hidden) attOpen();else attClose();
};
$("attpic").onclick=()=>{attClose();$("filepic").click();};
$("attfile").onclick=()=>{attClose();$("filein").accept=FILEACC;$("filein").click();};
am.addEventListener("keydown",(e)=>{
const b=[$("attpic"),$("attfile")],i=b.indexOf(document.activeElement);
if (e.key==="ArrowDown"||e.key==="ArrowUp") {e.preventDefault();b[(i+(e.key==="ArrowDown"?1:b.length - 1)) % b.length].focus();}
else if (e.key==="Tab") {attClose(false);}
});
$("filein").onchange=()=>{const l=Array.from($("filein").files);$("filein").value="";addFiles(l);};
$("filepic").onchange=()=>{const l=Array.from($("filepic").files);$("filepic").value="";addFiles(l);};
function renderAtts() {
const row=$("attrow");row.textContent="";row.style.display=atts.length?"flex":"none";if (atts.length) $("filenote").style.display="none";saveDraftSoon();
for (const a of atts) {
const c=el("div","att");
if (a.url) {const im=el("img");im.src=a.url;im.alt="Preview of " + a.file.name;c.append(im);}
c.append(el("span","nm",a.file.name + " (" + RT.size(a.file.size) + ")"));
const x=el("button","g","✕");x.setAttribute("aria-label","Remove " + a.file.name);x.onclick=()=>dropAtt(a,true);c.append(x);row.append(c);
}
RT.emit("layout");
}
function dropAtt(a,cancel) {
const i=atts.indexOf(a);if (i>=0) atts.splice(i,1);
if (a.ctl) {try {a.ctl.abort();} catch (e) {}}
if (a.url) {URL.revokeObjectURL(a.url);a.url="";}
a.removed=true;
if (cancel) RT.post("/api/upload-cancel",{rid:a.rid}).catch(()=>{});
renderAtts();canSend();
}
async function uploadAtt(a) {
if (a.removed) throw new Error("A file was removed; tap Send again.");
a.ctl=window.AbortController?new AbortController():null;
const h={"Content-Type":"application/octet-stream","X-RT-Upload-Name":encodeURIComponent(a.file.name),"X-RT-Upload-Rid":a.rid};
if (RT.device()) h["X-RT-Device"]=RT.device();
let r;
try {r=await fetch("/api/upload",{method:"POST",headers:h,body:a.file,signal:a.ctl?a.ctl.signal:undefined});}
catch (e) {throw new Error(a.removed?"The file was cancelled.":"Upload did not finish (" + a.file.name + ").");}
finally {a.ctl=null;}
if (r.status===401) throw new Error("This phone is not enrolled.");
const j=await r.json().catch(()=>({}));
if (!r.ok) throw new Error(j.error||("Upload failed (" + r.status + ")."));
a.sent=true;return j.id;
}
function typingPing(o) {
const st=RT.state();if (!st||!st.burst) return;
o=o===true?{active:true}:(o||{});
const n=Date.now(),win=(Number.isFinite(st.settings&&st.settings.window_sec)?st.settings.window_sec:10) * 1000;
if (o.input!==false) {lastInput=n;if (RT.heldDue) RT.heldDue(n + win);}
const send=()=>{trailT=null;lastPing=Date.now();const doc={on:true,age_ms:lastInput?Date.now() - lastInput:win};if (o.active!==undefined) doc.active=!!o.active;RT.post("/api/typing",doc).catch(()=>{});};
const wait=lastPing + 1000 - n;
if (o.force||wait<=0) {if (trailT) {clearTimeout(trailT);trailT=null;} send();} else if (!trailT) trailT=setTimeout(send,wait);
}
const micEl=$("mic");let micWas=false;
setInterval(()=>{const on=micEl.classList.contains("on")||atts.some((a)=>a.ctl);if (on) typingPing({active:true,input:false});},1000);
if (window.MutationObserver) new MutationObserver(()=>{
const on=micEl.classList.contains("on");
if (micWas&&!on) typingPing({active:false,force:true,input:false});
micWas=on;canSend();
}).observe(micEl,{attributes:true,attributeFilter:["class"]});
box.addEventListener("input",()=>{if (draftStale&&draftStale.att) staleClear();if (!box.value&&window.RTStt) RTStt.clearVoice();canSend();saveDraft();typingPing();});
RT.on("first",()=>{try {restoreDraftMeta();} catch (e) {} try {restorePending();} catch (e) {} restored=true;if (hadFile&&!atts.length) $("filenote").style.display="block";hadFile=false;canSend();});
canSend();
})();
