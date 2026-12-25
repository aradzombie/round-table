"use strict";
(function () {
const RT=window.RT,el=RT.el,toast=RT.toast,copyText=RT.copy;
const KW=(s)=>new Set(s.split(" "));
const LANG={
py:{line:["#"],q:"\"'",triple:true,kw:KW("and as assert async await break class continue def del elif else except finally for from global if import in is lambda None nonlocal not or pass raise return True False try while with yield"),ty:KW("int str float bool list dict set tuple bytes object Exception")},
cpp:{line:["//"],block:["/*","*/"],q:"\"'",pre:true,kw:KW("auto break case catch class const constexpr continue default delete do else enum explicit extern false for if inline namespace new nullptr private protected public return sizeof static struct switch template this throw true try typedef typename union using virtual void while override final"),ty:KW("int long short char bool float double unsigned size_t string vector map set array pair unique_ptr shared_ptr uint8_t uint16_t uint32_t uint64_t int32_t int64_t")},
js:{line:["//"],block:["/*","*/"],q:"\"'`",ml:"`",kw:KW("async await break case catch class const continue default delete do else export extends false finally for from function if import in instanceof let new null of return static super switch this throw true try typeof undefined var void while yield"),ty:KW("Array Object String Number Boolean Map Set Promise Date Error JSON Math")},
ps:{line:["#"],block:["<#","#>"],q:"\"'",ps:true,ci:true,kw:KW("if else elseif foreach for while do until switch function filter param begin process end return break continue try catch finally throw trap in exit"),ty:KW("string int bool array hashtable pscustomobject datetime")},
gen:{line:["#","//"],block:["/*","*/"],q:"\"'",kw:new Set(),ty:new Set()},
};
const LANG_NAMES={python:"py",py:"py",python3:"py",c:"cpp","c++":"cpp",cpp:"cpp",cc:"cpp",cxx:"cpp",h:"cpp",hpp:"cpp",cs:"cpp",java:"cpp",js:"js",javascript:"js",ts:"js",typescript:"js",jsx:"js",tsx:"js",json:"js",node:"js",ps:"ps",ps1:"ps",pwsh:"ps",powershell:"ps"};
const PS_OPS=KW("-eq -ne -gt -lt -ge -le -like -notlike -match -notmatch -contains -notcontains -in -notin -and -or -not -xor -is -isnot -as -replace -split -join -f");
function guessLang(code) {
if (/#include\s*[<"]|\bstd::|\bint\s+main\s*\(|\bnullptr\b|::\w/.test(code)) return "cpp";
if (/\$\w+\s*=|\bGet-\w+|\bWrite-Host\b|\bparam\s*\(|-eq\b|\|\s*Where-Object/.test(code)) return "ps";
if (/^\s*(def |import \w+|from \w+ import|class \w+.*:\s*$|elif |print\()/m.test(code)) return "py";
if (/\b(function\s*\w*\s*\(|const |let |=>|console\.|require\()/.test(code)) return "js";
return "gen";
}
function tokenize(code,L) {
const out=[],n=code.length;
let i=0,plain="";
const flush=()=>{if (plain) {out.push(["",plain]);plain="";}};
const push=(c,t)=>{flush();out.push([c,t]);};
const numRe=/0[xX][0-9a-fA-F_]+|\d[\d_]*\.?\d*(?:[eE][+-]?\d+)?[uUlLfFdD]*/y;
const idRe=L.ps?/[A-Za-z_][\w]*(?:-[A-Za-z][\w]*)*/y:/[A-Za-z_][\w]*/y;
const psVar=/\$(?:\{[^}\n]*\}|[\w:?^]+)/y,psOp=/-[A-Za-z]+/y,preRe=/#\s*\w+/y;
while (i<n) {
const ch=code[i];
if (L.block&&code.startsWith(L.block[0],i)) {
let e=code.indexOf(L.block[1],i + L.block[0].length);
e=e<0?n:e + L.block[1].length;
push("cm",code.slice(i,e));i=e;continue;
}
if (L.pre&&ch==="#"&&/^[ \t]*$/.test(code.slice(code.lastIndexOf("\n",i - 1) + 1,i))) {
preRe.lastIndex=i;const m=preRe.exec(code);
if (m) {push("kw",m[0]);i +=m[0].length;continue;}
}
if (L.line.some((p)=>code.startsWith(p,i))) {
let e=code.indexOf("\n",i);if (e<0) e=n;
push("cm",code.slice(i,e));i=e;continue;
}
if (L.q.includes(ch)) {
let j=i + 1;
if (L.triple&&code.startsWith(ch.repeat(3),i)) {
j=code.indexOf(ch.repeat(3),i + 3);j=j<0?n:j + 3;
} else {
while (j<n) {
const c=code[j];
if (c==="\\"&&!L.ps) {j +=2;continue;}
if (c===ch) {j++;break;}
if (c==="\n"&&!(L.ml&&L.ml.includes(ch))) break;
j++;
}
if (j>n) j=n;
}
push("st",code.slice(i,j));i=j;continue;
}
const prev=i?code[i - 1]:"";
if (L.ps&&ch==="$") {psVar.lastIndex=i;const m=psVar.exec(code);if (m) {push("ty",m[0]);i +=m[0].length;continue;}}
if (L.ps&&ch==="-"&&/[\s(]/.test(prev||" ")) {psOp.lastIndex=i;const m=psOp.exec(code);if (m) {push(PS_OPS.has(m[0].toLowerCase())?"kw":"",m[0]);i +=m[0].length;continue;}}
if ((/\d/.test(ch)||(ch==="."&&/\d/.test(code[i + 1]||"")))&&!/[\w$]/.test(prev)) {
numRe.lastIndex=i;const m=numRe.exec(code);
if (m&&m[0]) {push("nu",m[0]);i +=m[0].length;continue;}
}
if (/[A-Za-z_]/.test(ch)&&!/[\w$]/.test(prev)) {
idRe.lastIndex=i;const m=idRe.exec(code);
if (m) {
const w=L.ci?m[0].toLowerCase():m[0];
const c=L.kw.has(w)?"kw":L.ty.has(w)?"ty":(L.ps&&/^[A-Z][a-z]+-[A-Za-z]/.test(m[0]))?"kw":"";
if (c) push(c,m[0]);else plain +=m[0];
i +=m[0].length;continue;
}
}
plain +=ch;i++;
}
flush();
return out;
}
function codeBlock(code,lang) {
const key=LANG_NAMES[(lang||"").toLowerCase()]||(lang?"gen":guessLang(code));
const wrap=el("div","cb");
const head=el("div","cbh",lang||(key==="gen"?"code":key));
const cp=el("button","g cp","Copy");
cp.setAttribute("aria-label","Copy this code");
cp.onclick=()=>{
copyText(code).then((ok)=>{
if (ok) {cp.textContent="Copied";setTimeout(()=>{cp.textContent="Copy";},1500);return;}
try {const r=document.createRange();r.selectNodeContents(cd);const sel=window.getSelection();sel.removeAllRanges();sel.addRange(r);} catch (e) {}
cp.textContent="Not copied";toast("Select the code to copy.",3000);setTimeout(()=>{cp.textContent="Copy";},3000);
});
};
head.append(cp);
const pre=el("pre"),cd=el("code");
for (const [c,t] of tokenize(code,LANG[key])) {if (c) cd.append(el("span","t-" + c,t));else cd.append(document.createTextNode(t));}
pre.append(cd);wrap.append(head,pre);
return wrap;
}
const RE_FULL=/`([^`\n]+)`|\*\*(\S(?:[^\n]*?\S)?)\*\*|\[([^\]\n]{1,200})\]\((https:\/\/[^\s)]{1,500})\)|(?<![\w*])\*(?!\s)([^*\n]{1,300}?)(?<!\s)\*(?![\w*])|(?<u>https?:\/\/[^\s<>"]{1,2000})/g;
const RE_PLAIN=/`([^`\n]+)`|(?<u>https?:\/\/[^\s<>"]{1,2000})/g;
function trimUrl(u) {// fix6:trailing .,;:!?' ] are never part of the link; a closing ) only if it has no opening ( in the link
for (;;) {
const c = u[u.length - 1];
if (c && ".,;:!?'’”]}".includes(c)) { u = u.slice(0, -1); continue; }
if (c === ")" && u.split(")").length > u.split("(").length) { u = u.slice(0, -1); continue; }
return u;
}
}
function linkNode(url, label) {   // only http and https; built with DOM calls; this table's own enrol link opens in the same tab
let ok = false, same = false;
try { const U = new URL(url); ok = U.protocol === "https:" || U.protocol === "http:"; same = ok && U.origin === location.origin && /^#enrol=/.test(U.hash); } catch (e) {}
if (!ok) return document.createTextNode(label == null ? url : label);
const a = el("a", "ln", label == null ? url : label); a.href = url;
if (!same) a.target = "_blank";
a.rel = "noopener noreferrer"; return a;
}
function fmtInline(parent, text, noBold) {   // build 14: also [text](https://...) links and *italic*; fix6: plain http(s) links too
const re = noBold ? RE_PLAIN : RE_FULL; re.lastIndex = 0;
let last = 0, m;
while ((m = re.exec(text))) {
let end = m.index + m[0].length;
if (m.groups.u != null) {
const u = trimUrl(m.groups.u);
if (!/^https?:\/\/[^\s]/.test(u)) { re.lastIndex = m.index + 1; continue; }
if (m.index > last) parent.append(document.createTextNode(text.slice(last, m.index)));
parent.append(linkNode(u)); end = m.index + u.length; re.lastIndex = end; last = end; continue;
}
if (m.index > last) parent.append(document.createTextNode(text.slice(last, m.index)));
if (m[1] != null) parent.append(el("code", "ic", m[1]));
else if (m[2] != null) { const b = el("strong"); fmtInline(b, m[2], true); parent.append(b); }
else if (m[4] != null) parent.append(linkNode(m[4], m[3]));
else { const i = el("em"); i.textContent = m[5]; parent.append(i); }
last = end;
}
if (last < text.length) parent.append(document.createTextNode(text.slice(last)));
}
function fmtBody(text) {
const root = el("div", "mb"), lines = String(text == null ? "" : text).replace(/\r\n?/g, "\n").split("\n");
let buf = [], i = 0;
const flushText = () => {
while (buf.length && !buf[0].trim()) buf.shift(); while (buf.length && !buf[buf.length - 1].trim()) buf.pop();
let run = [];
const flushRun = () => { if (run.length) fmtInline(root, run.join("\n") + "\n"); run = []; };
for (const ln of buf) {   // build 14: a "- " or "* " line is a tidy bullet with a hanging indent
const bm = /^(\s*)[-*\u2022]\s+(\S.*)$/.exec(ln);
if (bm) { flushRun(); const li = el("span", "bl"); li.append(document.createTextNode("\u2022 ")); fmtInline(li, bm[2]); root.append(li); }
else run.push(ln);
}
flushRun();
buf = [];
};
while (i < lines.length) {
const mo = /^\s*```\s*([\w+#.-]*)\s*$/.exec(lines[i]);
if (mo) {
flushText();
const code = []; i++;
while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) { code.push(lines[i]); i++; }
i++;
root.append(codeBlock(code.join("\n"), mo[1]));
continue;
}
buf.push(lines[i]); i++;
}
flushText();
return root;
}
const SPK_PATH = "M3 9v6h4l5 4V5L7 9H3zm13.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z";
function spkIcon(b, stop) {
const NS = "http://www.w3.org/2000/svg", sv = document.createElementNS(NS, "svg"); sv.setAttribute("viewBox", "0 0 24 24"); sv.setAttribute("aria-hidden", "true");
let n;
if (stop) { n = document.createElementNS(NS, "rect"); n.setAttribute("x", "6"); n.setAttribute("y", "6"); n.setAttribute("width", "12"); n.setAttribute("height", "12"); n.setAttribute("rx", "2"); }
else { n = document.createElementNS(NS, "path"); n.setAttribute("d", SPK_PATH); }
sv.append(n); b.textContent = ""; b.append(sv);
}
RT.fmt = { body: fmtBody, spk: spkIcon, tokenize, LANG, copyText };
window.RTFormat = RT.fmt;
})();
