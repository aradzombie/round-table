"use strict";
(function () {
const RT=window.RT,$=RT.$,playbar=$("playbar");
let loadSeq=null,kept=null,lastPlay=null;
const whoOf=(seq)=>{const m=RT.msgOf&&RT.msgOf(seq);return m?m.author:"";};
function paintPlay() {
const P=window.RTPlayer;if (!P||!P.playing) {playbar.hidden=true;return;}
const seq=P.playing(),was=!playbar.hidden,pb=$("playpause"),sb=$("playstop");
document.body.classList.toggle("rt-playing",seq!=null);
if (seq!=null) {
kept=null;
const paused=P.paused&&P.paused(),ld=loadSeq!=null&&loadSeq===seq;
$("playtxt").textContent=(paused?"Paused ":ld?"Loading ":"Playing ") + (whoOf(seq)||"message " + seq);
pb.textContent=paused?"Resume":"Pause";pb.setAttribute("aria-label",paused?"Resume reading aloud":"Pause reading aloud");pb.dataset.mode="pause";
sb.textContent="Stop";sb.setAttribute("aria-label","Stop reading aloud");sb.dataset.mode="stop";playbar.hidden=false;
} else if (kept&&P.resumePoint&&P.resumePoint(kept.seq)>0) {
const k=P.resumePoint(kept.seq);
$("playtxt").textContent="Stopped " + (kept.who||"message " + kept.seq);
pb.textContent="Part " + (k + 1) + " ▶";pb.setAttribute("aria-label","Resume reading message " + kept.seq + " aloud from part " + (k + 1));pb.dataset.mode="resume";
sb.textContent="Close";sb.setAttribute("aria-label","Close");sb.dataset.mode="close";playbar.hidden=false;
} else {kept=null;playbar.hidden=true;}
if (was!==!playbar.hidden) requestAnimationFrame(()=>RT.emit("layout"));
}
if (window.RTPlayer&&RTPlayer.onChange) RTPlayer.onChange((seq,loading)=>{
loadSeq=loading!=null?loading:null;
if (seq==null&&lastPlay!=null) kept={seq:lastPlay,who:whoOf(lastPlay)};
lastPlay=seq;setTimeout(paintPlay,0);
});
if (window.RTPlayer&&RTPlayer.onPause) RTPlayer.onPause(()=>paintPlay());
$("playpause").onclick=()=>{
const P=window.RTPlayer;if (!P) return;
if ($("playpause").dataset.mode==="resume"&&kept) {const m=RT.msgOf(kept.seq),k=P.resumePoint(kept.seq);kept=null;if (m) P.read(m,k);return;}
if (P.paused&&P.paused()) P.resume();else P.pause();
};
$("playstop").onclick=()=>{
const P=window.RTPlayer;
if ($("playstop").dataset.mode==="close") {kept=null;paintPlay();return;}
if (P&&P.stop) P.stop();
setTimeout(paintPlay,0);
};
for (const id of ["playpause","playstop"]) {RT.keep.wrap($(id));$(id).addEventListener("click",()=>setTimeout(()=>RT.keep.back(),0));}
RT.on("state",paintPlay);
})();
