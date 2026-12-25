"use strict";
// First start: asks for your name (default "You") and which AI seats you will use. It shows only on this PC's page, only until it has been done once.
(function () {
const RT=window.RT,el=RT.el;
let root=null,busy=false;
RT.css("setup","#firstrun{position:fixed;inset:0;z-index:60;display:none;overflow:auto;background:var(--bg);color:var(--txt);padding:20px 16px calc(24px + env(safe-area-inset-bottom))}#firstrun.on{display:block}#firstrun .in{max-width:520px;margin:0 auto;display:flex;flex-direction:column;gap:14px}#firstrun h2{margin:0;font-size:22px}#firstrun p{margin:0}#firstrun label.seat{display:flex;gap:10px;align-items:center;min-height:44px;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:var(--card)}#firstrun label.seat input{width:22px;height:22px;flex:none}#firstrun input[type=text]{min-height:44px;padding:8px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--txt);font:inherit;width:100%;box-sizing:border-box}#firstrun .fr-err{color:#c0392b;min-height:1.3em}#firstrun button{min-height:44px;font-weight:600}#firstrun small{color:var(--mut)}");
function build() {
root=el("section");root.id="firstrun";root.setAttribute("role","dialog");root.setAttribute("aria-label","First start");
const inn=el("div","in");
const nm=el("input");nm.type="text";nm.id="fr_name";nm.maxLength=24;nm.value="You";nm.setAttribute("aria-label","Your name");
const nl=el("label",null,"What should the table call you?");nl.htmlFor="fr_name";
const box=el("div");box.style.display="flex";box.style.flexDirection="column";box.style.gap="8px";
const checks=[];
for (const [w,on] of [["Claude",true],["Gemini",false],["GPT",false]]) {
const c=el("input");c.type="checkbox";c.checked=on;c.id="fr_seat_"+w;c.dataset.w=w;
const l=el("label","seat");l.append(c,el("span",null,w));checks.push(c);box.append(l);
}
const err=el("div","fr-err");err.setAttribute("role","status");err.setAttribute("aria-live","polite");
const go=el("button",null,"Start");
go.onclick=async ()=>{
if (busy) return;
const seats=checks.filter((c)=>c.checked).map((c)=>c.dataset.w);
if (!seats.length) {err.textContent="Pick at least one AI seat.";return;}
busy=true;go.disabled=true;err.textContent="";
try {await RT.post("/api/setup",{name:nm.value.trim()||"You",seats});root.classList.remove("on");await RT.poll(false);}
catch (e) {err.textContent=(e&&e.message)||"That did not work. Try again.";}
busy=false;go.disabled=false;
};
inn.append(el("h2",null,"Welcome to Round Table"),el("p",null,"A table where you and up to three AI assistants talk. Two quick choices. You can change both later in Settings."),nl,nm,el("p",null,"Which AIs will sit at your table?"),box,el("small",null,"Start with just one if you like. Each AI is a chat window that you open yourself and point at this table (see the README). Seats you leave out never show as offline."),err,go);
root.append(inn);document.body.append(root);
}
RT.on("state",(d)=>{
if (!d) return;
const need=d.setup_done===false&&d.loopback!==false;
if (need&&!root) build();
if (root) root.classList.toggle("on",need);
});
})();
