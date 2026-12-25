"use strict";
// Build 15w: the page records the voice itself and the PC's Whisper turns it into text (POST /api/stt). Shared by the mic button (dictate.js) (Drive mode was removed in build 17a).
// The page records with getUserMedia + an AudioContext, then makes a 16 kHz mono 16-bit WAV in the page, so the server needs no converter.
// Nothing is sent until the recording is stopped. The recording is never saved anywhere but this page (see build 15j below). A five-minute cap stops it by itself (onAuto).
// build 15h: if the upload fails (or is cancelled) the clip stays in the page's memory until the text arrives or the user taps Discard: retry() sends it again, once per tap.
// build 15j: the held clip is also kept in this page's IndexedDB (this phone only; one clip; deleted on a good transcript, on Discard and after 24 hours), so a reload does not lose it.
// It is only called "saved" after the write worked (saved()). It is never sent anywhere but /api/stt.
// Drive block 2: begin({owner:"live"}) marks a Live clip: it is never saved, never held, never offered as a main kept clip, and a main held clip is left as it was.
// begin({onFirst()}) is called once, when the first real samples arrive; begin({gate()}) drops samples while gate() is false (Live drops its own start tone).
// Tests: window.__rtFakeMic = { rate, onStart(push), onStop() } replaces the microphone (push(Float32Array) delivers samples).
(function () {
  const RATE = 16000, CAP = 300;   // build 15h: five minutes
  const KEEP_MS = 24 * 3600 * 1000;
  let held = null, heldAt = 0, heldId = "", savedOk = false, savingP = null;   // build 15h: the last clip whose text has not arrived yet; build 15j: also saved in IndexedDB (savedOk after the write worked)
  function idb() {
    return new Promise((res, rej) => {
      try {
        const q = indexedDB.open("rt_stt_clip", 1);
        q.onupgradeneeded = () => { q.result.createObjectStore("clip"); };
        q.onsuccess = () => res(q.result);
        q.onerror = () => rej(q.error || new Error("idb"));
        q.onblocked = () => rej(new Error("idb blocked"));
      } catch (e) { rej(e); }
    });
  }
  async function idbDo(mode, fn) {
    const db = await idb();
    try {
      return await new Promise((res, rej) => {
        const tx = db.transaction("clip", mode), st = tx.objectStore("clip");
        let out; try { out = fn(st); } catch (e) { rej(e); return; }
        tx.oncomplete = () => res(out && "result" in out ? out.result : undefined);
        tx.onerror = () => rej(tx.error || new Error("idb"));
        tx.onabort = () => rej(tx.error || new Error("idb abort"));
      });
    } finally { try { db.close(); } catch (e) {} }
  }
  function newId() { return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10); }
  // build 15j fix: the new clip REPLACES the old record in one write (the old one stays until the new one is committed); true only when the write has completed
  // build 16a.5: the owner mark says a Main recording made the clip; start-up discards a clip without it
  async function saveClip(wav, at, id) {
    try { await idbDo("readwrite", (st) => { st.put({ blob: wav, at: at, id: id, owner: "main" }, "last"); return null; }); return true; } catch (e) { return false; }
  }
  // build 15j fix: a delete names the clip (by id) it means; a newer clip saved by another tab is never touched. No id = only a record with no id (an old one).
  async function dropClip(id) {
    try {
      await idbDo("readwrite", (st) => {
        const g = st.get("last");
        g.onsuccess = () => { const rec = g.result; if (rec && (rec.id || "") === (id || "")) st.delete("last"); };
        return null;
      });
    } catch (e) {}
  }
  function expired() { return held && heldAt && Date.now() - heldAt > KEEP_MS; }
  function drop() { const id = heldId; held = null; heldAt = 0; heldId = ""; savedOk = false; return dropClip(id); }
  // after a reload: take the saved clip back (not older than 24 hours)
  const ready = (async () => {
    try {
      const rec = await idbDo("readonly", (st) => st.get("last"));
      if (!rec || !rec.blob || !(rec.at > 0)) { if (rec) await dropClip(rec.id); return; }
      if (rec.owner !== "main") { await dropClip(rec.id); return; }   // build 16a.5: no owner mark (an old clip, or one a practice recording left): never offered, never sent
      if (Date.now() - rec.at > KEEP_MS || rec.blob.size < 44) { await dropClip(rec.id); return; }
      if (!held) { held = rec.blob; heldAt = rec.at; heldId = rec.id || ""; savedOk = true; }
    } catch (e) {}
  })();
  const TM = (f) => { try { const x = window.RTTiming; if (x) f(x); } catch (e) {} };   // Drive block 1: marks for the timing line (timing.js); a missing timing.js changes nothing
  let lastLoud = 0;
  let liveWav = null;   // audit F3: the last Live clip, kept in memory only until its text arrives (one automatic retry); never saved, never held
  let owner = "main";   // drive block 2: who made the clip being recorded ("main" or "live")
  let cancelled = false, voice = false, ctl = null, cap = null, chunks = [], srcRate = RATE, t0 = 0, tick = null, capTimer = null, opts = null, state = "idle", startSeq = 0;   // fix11: startSeq gives each start an identity; Stop/abort invalidates it

  function setting() { try { return (JSON.parse(localStorage.getItem("rt_settings") || "{}").stt) === "whisper" ? "whisper" : "chrome"; } catch (e) { return "chrome"; } }
  function secure() { return window.isSecureContext !== false; }
  function micOk() { return !!window.__rtFakeMic || (secure() && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && !!(window.AudioContext || window.webkitAudioContext)); }
  function method() { return setting() === "chrome" ? "chrome" : "whisper"; }

  function clearTimers() { if (tick) { clearInterval(tick); tick = null; } if (capTimer) { clearTimeout(capTimer); capTimer = null; } }
  async function closeCap() {
    clearTimers();
    const c = cap; cap = null;
    if (c) { try { await c.close(); } catch (e) {} }
  }

  // fix12: everything openReal acquires (stream, audio context) is registered in `setup` the moment it exists, so Stop/abort can close it at once, even while
  // the setup is still waiting (a suspended AudioContext that never starts running) and on every error path. The cleanup is idempotent. Tracks are never stopped "after it starts".
  let setup = null;
  async function openReal(onData, live) {
    let stream = null, ctx = null;
    const shutNow = () => {   // synchronous and idempotent (each thing is released once, whenever it exists): tracks first, then the context (its close() promise is not waited for)
      const st = stream, cx = ctx; stream = null; ctx = null;
      try { if (st) st.getTracks().forEach((t) => { try { t.stop(); } catch (e) {} }); } catch (e) {}
      try { if (cx) { const p = cx.close(); if (p && p.catch) p.catch(() => {}); } } catch (e) {}
    };
    const mine = { stop: shutNow };
    setup = mine;
    const gone = () => { if (setup === mine) setup = null; };
    try {
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }); }
      catch (e) {
        const n = e && e.name;
        if (n === "NotAllowedError" || n === "SecurityError") throw new Error("Microphone not allowed. Allow it in the browser's site settings, then tap the mic again.");
        if (n === "NotFoundError" || n === "OverconstrainedError") throw new Error("No microphone was found.");
        throw new Error("The microphone could not start.");
      }
      if (!live()) { shutNow(); throw new Error("Cancelled."); }   // Stop came first: every track of the late stream is stopped before anything else happens
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      if (ctx.state === "suspended") { try { await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 1500))]); } catch (e) {} }   // a resume that never answers cannot hold the setup (or the tracks) open
      if (!live()) { shutNow(); throw new Error("Cancelled."); }
      const src = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      const mute = ctx.createGain(); mute.gain.value = 0;   // the processor must be connected to run; nothing is played back
      proc.onaudioprocess = (e) => onData(new Float32Array(e.inputBuffer.getChannelData(0)));
      src.connect(proc); proc.connect(mute); mute.connect(ctx.destination);
      if (!live()) { shutNow(); throw new Error("Cancelled."); }
      const c = ctx, st = stream;
      return {
        rate: c.sampleRate,
        close: async () => {
          gone(); stream = null; ctx = null;
          try { proc.onaudioprocess = null; src.disconnect(); proc.disconnect(); mute.disconnect(); } catch (e) {}
          try { st.getTracks().forEach((t) => t.stop()); } catch (e) {}
          try { await c.close(); } catch (e) {}
        },
      };
    } catch (e) {
      shutNow(); gone();   // any failure after the microphone was granted (a throw, a stall that timed out, a cancel) closes every track
      if (e && e.message === "Cancelled.") throw e;
      if (e && /^(Microphone not allowed|No microphone|The microphone could not start)/.test(e.message || "")) throw e;
      throw new Error("The microphone could not start.");
    }
  }
  async function openFake(onData) {
    const f = window.__rtFakeMic;
    if (f.deny) throw new Error("Microphone not allowed. Allow it in the browser's site settings, then tap the mic again.");
    if (f.onStart) f.onStart(onData);
    return { rate: f.rate || 48000, close: async () => { if (f.onStop) f.onStop(); } };
  }

  // Averages each group of source samples into one 16 kHz sample (a simple low-pass), then 16-bit little-endian PCM with a 44-byte WAV header.
  function toWav(parts, rate) {
    let n = 0; for (const p of parts) n += p.length;
    const all = new Float32Array(n); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
    // trim leading and trailing silence (quiet = under about -46 dB), keeping 0.25 s around the speech; an all-quiet recording is kept whole
    let lo = 0, hi = n; const TH = 0.005, PAD = Math.round(rate * 0.25), W = Math.max(1, Math.round(rate / 100));
    let first = -1, last = -1;
    for (let i = 0; i < n; i += W) { let m = 0; for (let j = i; j < Math.min(n, i + W); j++) { const v = Math.abs(all[j]); if (v > m) m = v; } if (m > TH) { if (first < 0) first = i; last = i + W; } }
    if (first >= 0) { lo = Math.max(0, first - PAD); hi = Math.min(n, last + PAD); }
    const src = all.subarray(lo, hi), N = src.length;
    const ratio = rate / RATE, outN = Math.max(0, Math.floor(N / ratio));
    const pcm = new Int16Array(outN);
    for (let i = 0; i < outN; i++) {
      const a = Math.floor(i * ratio), b = Math.min(N, Math.max(a + 1, Math.floor((i + 1) * ratio)));
      let s = 0; for (let j = a; j < b; j++) s += src[j];
      let v = s / (b - a); v = v < -1 ? -1 : v > 1 ? 1 : v;
      pcm[i] = v < 0 ? Math.round(v * 32768) : Math.round(v * 32767);
    }
    const buf = new ArrayBuffer(44 + pcm.length * 2), dv = new DataView(buf);
    const w = (off, str) => { for (let i = 0; i < str.length; i++) dv.setUint8(off + i, str.charCodeAt(i)); };
    w(0, "RIFF"); dv.setUint32(4, 36 + pcm.length * 2, true); w(8, "WAVE"); w(12, "fmt "); dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, RATE, true); dv.setUint32(28, RATE * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    w(36, "data"); dv.setUint32(40, pcm.length * 2, true);
    new Int16Array(buf, 44).set(pcm);
    return new Blob([buf], { type: "audio/wav" });
  }

  // begin({onTick(seconds), onAuto()}): starts recording. Rejects with an Error whose message is plain words for the user.
  async function begin(o) {
    if (state !== "idle") throw new Error("Already recording.");
    if (!secure()) throw new Error("The microphone needs the https address.");
    if (!micOk()) throw new Error("This browser cannot record.");
    opts = o || {}; owner = opts.owner === "live" ? "live" : "main"; chunks = []; liveWav = null; state = "starting"; cancelled = false; lastLoud = 0; TM((x) => x.begin());
    const my = ++startSeq; let c, first = false;
    try {
      c = await (window.__rtFakeMic ? openFake : openReal)((d) => { if (state === "rec" && my === startSeq) { if (!first) { first = true; if (opts.onFirst) { try { opts.onFirst(); } catch (e) {} } } if (opts.gate && !opts.gate()) return; chunks.push(d); if (window.RTTiming) { let pk = 0; for (let i = 0; i < d.length; i += 16) { const v = d[i] < 0 ? -d[i] : d[i]; if (v > pk) pk = v; } if (pk > 0.02) lastLoud = window.RTTiming.now(); } } }, () => my === startSeq && state === "starting");
    } catch (e) { if (my === startSeq && state === "starting") { state = "idle"; cap = null; } throw e; }
    // fix11: Stop (abort) came while the microphone was still starting: the stream that arrives late is closed at once, never attached
    if (my !== startSeq || state !== "starting") { try { await c.close(); } catch (e) {} throw new Error("Cancelled."); }
    cap = c; srcRate = cap.rate; t0 = Date.now(); state = "rec";
    if (opts.onTick) { opts.onTick(0); tick = setInterval(() => opts.onTick(Math.min(CAP, Math.floor((Date.now() - t0) / 1000))), 250); }
    capTimer = setTimeout(() => { if (state === "rec" && opts.onAuto) opts.onAuto(); }, CAP * 1000);
  }
  // finish(): stops the microphone and returns the text. Rejects with plain words. The page puts the text in the box; nothing is sent.
  async function finish() {
    if (state !== "rec") throw new Error("Not recording.");
    state = "sending";
    TM((x) => { x.mark("micstop"); if (lastLoud) x.mark("loud", lastLoud); });
    const parts = chunks, rate = srcRate; chunks = [];
    await closeCap();
    let wav;
    try { wav = toWav(parts, rate); } catch (e) { state = "idle"; throw new Error("The recording could not be made."); }
    parts.length = 0;
    if (wav.size < 44 + RATE / 5 * 2) { state = "idle"; throw new Error("I heard nothing."); }
    // build 15j fix: the upload starts only after the save has committed (a reload in between can no longer lose the clip). The old held clip stays until this one is committed.
    if (owner === "live") { liveWav = wav; return send(wav); }   // drive block 2: a Live clip is never saved or held (the main held clip, if any, is untouched)
    const at = Date.now(), id = newId();
    const ok = await saveClip(wav, at, id);
    held = wav; heldAt = at; heldId = id; savedOk = ok;
    savingP = Promise.resolve();
    return send(wav);
  }
  // build 15h: one upload of a clip. On success the held clip is dropped; on a failure it stays for retry() or discard().
  async function send(wav) {
    state = "sending";
    try {
      const h = { "Content-Type": "audio/wav", "X-RT-Local": "1" };
      let dev = ""; try { dev = localStorage.getItem("rt_device") || ""; } catch (e) {}
      if (dev) h["X-RT-Device"] = dev;
      let r;
      if (cancelled) throw new Error("Cancelled.");   // build 16a.5: Cancel came before the upload started: nothing is sent
      ctl = new AbortController();
      try { r = await fetch("/api/stt", { method: "POST", headers: h, body: wav, cache: "no-store", signal: ctl.signal }); }
      catch (e) { throw new Error(e && e.name === "AbortError" ? "Cancelled." : "Could not reach the PC."); }
      if (r.status === 429) throw new Error("Voice input is busy. Try again in a moment.");
      if (r.status === 401) throw new Error("This phone is not enrolled (or was revoked).");
      if (!r.ok) { let m = "Voice input failed."; try { m = (await r.json()).error || m; } catch (e) {} throw new Error(m); }
      const d = await r.json();
      const text = String(d.text || "").trim();
      if (!text) throw new Error("Didn't catch anything. Your clip is kept.");   // build 15j fix: an empty transcript is not a success: the clip stays
      if (held === wav) { const id = heldId; held = null; heldAt = 0; heldId = ""; savedOk = false; dropClip(id); }   // the text is here: the clip is no longer needed (only this clip's record is deleted)
      if (liveWav === wav) liveWav = null;
      TM((x) => x.mark("textback"));
      return text;
    } catch (e) { if (held === wav) { e.kept = true; try { await savingP; } catch (x) {} } throw e; }   // wait for the save so the page can say "saved" truthfully   // e.kept: Retry and Discard can be offered
    finally { state = "idle"; ctl = null; cancelled = false; }
  }
  async function retry() { if (state !== "idle") throw new Error("Busy."); if (expired()) drop(); if (!held) throw new Error("Nothing to send again."); TM((x) => { x.begin(); x.mark("micstop"); }); return send(held); }
  async function retryLive() { if (state !== "idle") throw new Error("Busy."); if (!liveWav) throw new Error("Nothing to send again."); return send(liveWav); }   // audit F3: Live sends its kept clip once more
  function discard(id) {   // build 15j fix: Discard deletes only the clip the page is showing (by id), never "the current one"
    if (!id || id === heldId) return drop();
    return dropClip(id);
  }
  function cancelSend() { if (state === "sending") cancelled = true; if (ctl) { try { ctl.abort(); } catch (e) {} } }   // build 16a.5: also before the upload starts
  async function abort() { chunks = []; if (state === "starting") { startSeq++; if (setup) setup.stop(); } if (state === "rec" || state === "starting") { state = "idle"; await closeCap(); } }   // fix11: a start in flight is invalidated

  window.RTStt = { markVoice: () => { voice = true; }, clearVoice: () => { voice = false; }, voiceNow: () => voice, begin, finish, retry, retryLive, dropLive: () => { liveWav = null; }, discard, heldId: () => heldId, held: () => { if (expired()) drop(); return !!held; }, saved: () => !!held && savedOk, ready: () => ready, heldSec: () => (held ? Math.round((held.size - 44) / (RATE * 2)) : 0), abort, cancelSend, sending: () => state === "sending", starting: () => state === "starting", micOk, method, secure, recording: () => state === "rec", busy: () => state !== "idle", owner: () => owner, toWav, cap: CAP,
    // same plain wording everywhere
    needHttps: "Voice input needs the https address (the mic does not work on plain http)." };
})();
