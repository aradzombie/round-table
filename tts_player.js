"use strict";
// Natural-voice player for the Read aloud buttons, Read Claude/Gemini/GPT and long press (build 5). It also holds the plain browser-voice fallback (read, canSpeak), moved here from the deleted Drive screen (build 17a).
// Server audio (/api/tts, one Kokoro voice per AI, part by part: the first part is short so it starts fast); if that fails, the browser voice.
(function () {
function firstParaBrief(S, body) {   // build 15j fix: same rule as the server's first_para (the server picks the text it speaks; this is for the browser-voice fallback)
  let t = String(body == null ? "" : body).replace(/\r\n?/g, "\n");
  t = t.replace(/```[\s\S]*?(?:```|$)/g, (m) => "\n\n" + m.replace(/\n/g, " ") + "\n\n");
  const paras = t.split(/\n[ \t]*\n/).filter((p) => S.clean(p));
  const real = (p) => !p.split("\n").every((l) => /^\s*#{1,6}(\s|$)/.test(l) || !l.trim()) && /[A-Za-z]{2}|\b[AIai]\b/.test(S.clean(p).replace(/(code|link|path) skipped/gi, " "));
  const cap = (s) => {
    if (s.length <= 400) return s;
    let out = ""; for (const x of s.match(/[^.!?]+[.!?]*\s*/g) || []) { if (out.length + x.replace(/\s+$/, "").length > 400) break; out += x; }
    if (out.trim()) return out.trim();
    const i = s.lastIndexOf(" ", 400); return s.slice(0, i > 20 ? i : 400).replace(/[ ,;:]+$/, "") + ".";
  };
  for (const p of paras) if (real(p)) return cap(S.clean(p.replace(/^\s{0,3}#{1,6}\s+.*\n?/gm, "")));
  return paras.length ? cap(S.clean(paras[0])) : "";
}
  const S = window.RTSpeech;
  const synth = window.speechSynthesis;
  const audioEl = window.Audio ? new Audio() : null;
  const AIS = ["Claude", "Gemini", "GPT"];
  const unlockWav = "data:audio/wav;base64,UklGRuQSAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YcASAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";
  const TM = (f) => { try { const x = window.RTTiming; if (x) f(x); } catch (e) {} };   // Drive block 1: marks for the timing line
  let curSeq = null;
  let unlocked = false, gen = 0, curStop = null, downUntil = 0, cur = null, paused = false, pauseWait = [];
  function pauseRelease() { const w = pauseWait; pauseWait = []; for (const f of w) { try { f(); } catch (e) {} } }   // build 16c.1: the browser voice waits here while paused
  const psubs = [];   // build 16c: who hears pause and resume (the read-aloud bar above the box)
  function setPaused(v) { v = !!v; if (paused === v) return; paused = v; for (const f of psubs) { try { f(paused); } catch (e) {} } }
  const subs = [];   // build 6: who hears which message is playing (the message's own Read aloud button turns into Stop)
  function setLoading(seq, on) { for (const f of subs) { try { f(cur, on ? seq : null); } catch (e) {} } }
  function setCur(v) { if (cur === v) return; cur = v; for (const f of subs) { try { f(cur); } catch (e) {} } }
  const parts = new Map();   // "seq:k" -> promise of {blob, n} or null
  function mine() { try { return JSON.parse(localStorage.getItem("rt_settings") || "{}"); } catch (e) { return {}; } }   // build 8: this phone's own voice and speed for each AI
  function voiceOf(who) { const v = (mine().voice || {})[who]; return /^[a-z]{2}_[a-z]{2,12}$/.test(v || "") ? v : ""; }
  function rate(who) {
    const sp = parseFloat((mine().vspeed || {})[who]);   // build 9: one speed control only (Settings); the old menu slider no longer multiplies
    return Math.min(2.5, Math.max(0.4, sp > 0 ? sp : 1));
  }
  function unlock() {   // inside a tap: lets the one audio element play later without another tap (phones insist)
    if (unlocked || !audioEl) return;
    unlocked = true;
    try { audioEl.src = unlockWav; const p = audioEl.play(); if (p && p.catch) p.catch(() => { unlocked = false; }); } catch (e) { unlocked = false; }
  }
  function up() { return !!audioEl && Date.now() >= downUntil; }
  function fetchPart(seq, k, who, quiet, brief) {
    const vo = voiceOf(who);
    const tbl = window.RT && window.RT.table ? window.RT.table() : "";   // build 9: message numbers restart on a new table, so the cache is keyed by table
    const key = tbl + ":" + seq + ":" + k + ":" + vo + (brief ? ":b" : "");
    if (parts.has(key)) return parts.get(key);
    const dev = window.RT && window.RT.device ? window.RT.device() : "";
    const pr = fetch("/api/tts?seq=" + seq + "&part=" + k + (vo ? "&voice=" + vo : "") + (quiet ? "&bg=1" : "") + (brief ? "&brief=1" : ""), { headers: dev ? { "X-RT-Device": dev } : {} })
      .then(async (r) => (r.ok ? { blob: await r.blob(), n: parseInt(r.headers.get("X-TTS-Parts") || "1", 10) || 1 } : null))
      .catch(() => null)
      .then((v) => { const now = window.RT && window.RT.table ? window.RT.table() : ""; if (v && now !== tbl) v = null; if (!v) parts.delete(key); return v; });   // a reply that lands after a table switch is dropped
    parts.set(key, pr);
    if (parts.size > 24) parts.delete(parts.keys().next().value);
    return pr;
  }
  function prefetch(m) { if (cur != null) return; if (m && AIS.includes(m.author) && m.kind !== "system" && up()) fetchPart(m.seq, 0, m.author, true); }   // build 15h: nothing else is asked for while a message plays   // build 13c: quiet, so a tap always goes first on the server
  function playBlob(blob, who) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(blob);
      let done = false;
      const end = () => { if (done) return; done = true; if (curStop === end) { audioEl.onended = audioEl.onerror = null; curStop = null; } URL.revokeObjectURL(url); resolve(); };
      curStop = end;
      audioEl.onended = end; audioEl.onerror = end;
      audioEl.src = url; audioEl.playbackRate = rate(who); audioEl.defaultPlaybackRate = rate(who);
      if (paused) return;   // build 16c: paused between two parts: the next part waits; Resume plays it
      const p = audioEl.play();
      if (p && p.catch) p.catch(end);
      if (p && p.then) { const sq = curSeq; p.then(() => TM((x) => x.playing(sq)), () => {}); }
    });
  }
  // false only if the first part could not be had (then the browser voice takes over)
  const RKEY = "rt_resume";   // build 15c: the last part played of each message, on this phone only ("table:seq" -> part number)
  function rtbl() { return window.RT && window.RT.table ? window.RT.table() : ""; }
  function rload() { try { const v = JSON.parse(localStorage.getItem(RKEY) || "{}"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } }
  function rsave(seq, k) {
    try {
      const o = rload(), key = rtbl() + ":" + seq;
      delete o[key];
      if (k > 0) o[key] = k;
      const ks = Object.keys(o); if (ks.length > 60) for (const x of ks.slice(0, ks.length - 60)) delete o[x];
      localStorage.setItem(RKEY, JSON.stringify(o));
    } catch (e) {}
  }
  function resumePoint(seq) { const k = rload()[rtbl() + ":" + seq]; return Number.isInteger(k) && k > 0 ? k : 0; }
  const AHEAD = 3;
  function ahead(m, k, n, brief) {
    let p = Promise.resolve();
    for (let j = k + 1; j < Math.min(n, k + 1 + AHEAD); j++) { const jj = j; p = p.then(() => fetchPart(m.seq, jj, m.author, false, brief)); }
  }
  async function playMsg(m, my, start, brief) {
    start = Number.isInteger(start) && start > 0 ? start : 0;
    const pr0 = fetchPart(m.seq, start, m.author, false, brief);
    let r = await Promise.race([pr0, new Promise((res) => setTimeout(() => res(undefined), 250))]);   // build 13c: a ready part starts at once; only a part that is not ready shows Loading...
    if (r === undefined) { setLoading(m.seq, true); try { r = await pr0; } finally { setLoading(m.seq, false); } }
    if (!r) return false;
    if (start >= r.n) { start = 0; r = await fetchPart(m.seq, 0, m.author, false, brief); if (!r) return false; }
    if (rate(m.author) > 1.15 && start + 1 < r.n) {   // faster than the PC can make speech: hold the start until the next part is ready too
      const nx = fetchPart(m.seq, start + 1, m.author, false, brief);
      const ready = await Promise.race([nx, new Promise((res) => setTimeout(() => res(undefined), 50))]);
      if (ready === undefined) { setLoading(m.seq, true); try { await nx; } finally { setLoading(m.seq, false); } }
      if (my !== gen) return true;
    }
    for (let k = start; k < r.n; k++) {
      if (my !== gen) return true;
      if (!brief) rsave(m.seq, k);   // part k is the one playing now: if he stops here, "Resume from part k+1" starts it again
      ahead(m, k, r.n, brief);   // build 15h: the next THREE parts are asked for while this one plays (one after another: the PC makes one at a time)
      await playBlob(r.blob, m.author);
      if (my !== gen) return true;
      if (k + 1 >= r.n) { if (!brief) rsave(m.seq, 0); return true; }   // played to the end: nothing to resume
      r = await fetchPart(m.seq, k + 1, m.author, false, brief);
      if (!r) return true;
    }
    return true;
  }
  function browserSpeak(text, who, my) {
    if (!synth || !S) return Promise.resolve();
    let finish = null, last = null;
    const done = new Promise((r) => { finish = r; });
    const i = AIS.indexOf(who);
    const vs = synth.getVoices().filter((v) => /^en/i.test(v.lang)).sort((a, b) => a.name.localeCompare(b.name));
    for (const piece of S.chunks(text, 180)) {
      const u = new SpeechSynthesisUtterance(piece);
      u.lang = "en-US"; u.rate = rate(who);
      if (i >= 0 && vs.length) u.voice = vs[i % vs.length];
      u.pitch = vs.length >= 3 ? 1 : [1, 1.3, 0.75][i < 0 ? 0 : i];
      last = u; u.onend = u.onerror = () => { if (u === last) finish(); };
      synth.speak(u);
    }
    if (!last) finish();
    return done;
  }
  function pause() {   // build 16c: pause and resume for the read-aloud bar (the same message, the same place)
    if (cur == null || paused) return false;
    if (curStop && audioEl && audioEl.src && !audioEl.ended) { try { audioEl.pause(); } catch (e) {} }   // build 16c.1: only a real clip (the unlock wav is not one)
    else if (synth && synth.speaking) { try { synth.pause(); } catch (e) {} }
    setPaused(true); return true;
  }
  function resume() {
    if (!paused) return false;
    setPaused(false); pauseRelease();
    if (synth && synth.paused) { try { synth.resume(); } catch (e) {} }
    if (audioEl && audioEl.src && audioEl.paused && curStop) { try { const p = audioEl.play(); if (p && p.catch) p.catch(() => { if (curStop) curStop(); }); } catch (e) {} }
    return true;
  }
  function stop() {
    gen++; setCur(null); setPaused(false); pauseRelease();
    if (synth) synth.cancel();
    if (audioEl) { try { audioEl.pause(); } catch (e) {} }
    if (curStop) curStop();
    if (audioEl) { try { audioEl.removeAttribute("src"); audioEl.load(); } catch (e) {} }   // no media left loaded, so Android's media pill goes away
    try { if (navigator.mediaSession) navigator.mediaSession.playbackState = "none"; } catch (e) {}
  }
    function firstPara(body) { return firstParaBrief(S, body); }   // build 15j fix: the same rule as the server's Brief text
  async function read(m, start, brief) {
    if (!m || !S) return;
    const text = m.author + " says: " + S.clean(brief ? firstPara(m.body) : m.body);
    stop();
    const my = gen;
    setCur(m.seq);
    curSeq = m.seq; TM((x) => x.readStart(m.seq));
    unlock();
    try {
      if (up() && AIS.includes(m.author)) {
        if (await playMsg(m, my, start, brief)) return;
        downUntil = Date.now() + 5e4;   // the server voice is down: browser voice for a while
      }
      if (my === gen && paused) await new Promise((r) => { pauseWait.push(r); });   // build 16c.1: paused while loading: the browser voice does not start until Resume
      if (my === gen) await browserSpeak(text, m.author, my);
    } finally { if (my === gen) { setCur(null); setPaused(false); } }
  }
  window.RTPlayer = { read, stop, reset: () => { parts.clear(); }, prefetch, unlock, resumePoint, canSpeak: !!audioEl || !!synth, playing: () => cur, onChange: (f) => { subs.push(f); }, pause, resume, paused: () => paused, onPause: (f) => { psubs.push(f); } };
})();
