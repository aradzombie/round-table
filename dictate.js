"use strict";
// Mic button beside the message box: speak and the words appear in the box as you talk. Nothing is posted by this file; tap again to stop, then edit the words and use the normal button.
// Keeps listening through long pauses (restarts the recognizer when the browser ends it by itself). Hidden if the browser has no speech recognition.
// Build 6: dictation ends when the box is edited by hand, cleared by the page, or when Send is tapped (window.RTDictate.stop()); late results never refill the box; errors show next to the box.
(function () {
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  const btn = document.getElementById("mic");
  const box = document.getElementById("box");
  const note = document.getElementById("micnote");
  const live = document.getElementById("interim");
  if (!btn || !box) return;
  const ST = window.RTStt;   // build 15w: stt_rec.js (the PC's Whisper); Chrome's recognizer stays as the fallback in Settings
  if (!Rec && !ST) { btn.style.display = "none"; return; }
  let wsess = 0, rec = null, on = false, base = "", finalText = "", fails = 0, shown = "", mine = false;
  function say(t) {
    btn.title = t || "";
    if (note) { note.textContent = t || ""; note.style.display = t ? "block" : "none"; }
  }
  // Build 7: only SETTLED words go into the box. The unsettled guess shows in lighter text in the line above the box.
  function guess(t) {
    if (!live) return;
    live.textContent = t ? t.trim() : "";
    live.style.display = t && t.trim() ? "block" : "none";
  }
  function show(interim) {
    const sep = base && !/\s$/.test(base) ? " " : "";
    shown = base + sep + finalText.trim();
    mine = true;
    box.value = shown;
    box.dispatchEvent(new Event("input"));
    mine = false;
    guess(interim);
  }
  function begin() {
    rec = new Rec();
    rec.lang = "en-US"; rec.interimResults = true; rec.continuous = true; rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      if (!on) return;
      if (box.value !== shown) { off(); return; }   // the box was edited or cleared since the last words: never overwrite it
      fails = 0;
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (window.RTStt) window.RTStt.markVoice();
        if (e.results[i].isFinal) finalText = (finalText + " " + t).trim(); else interim += t;
      }
      show(interim);
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") { off("Microphone not allowed. Allow it in the browser's site settings, then tap the mic again."); return; }
      if (e.error === "audio-capture") { off("No microphone was found."); return; }
      if (e.error !== "no-speech" && e.error !== "aborted" && ++fails > 5) off("Voice typing stopped. Tap the mic to try again.");
    };
    rec.onend = () => { if (on) { try { begin(); } catch (e) { off("Voice typing could not restart. Tap the mic to try again."); } } };   // the browser ended it by itself: listen again
    try { rec.start(); } catch (e) { off("Voice typing could not start. Tap the mic to try again."); }
  }
  function off(msg) {
    on = false;
    if (rec) { rec.onend = null; rec.onresult = null; rec.onerror = null; try { rec.stop(); } catch (e) {} rec = null; }
    btn.classList.remove("on"); btn.setAttribute("aria-pressed", "false");
    btn.setAttribute("aria-label", "Speak your message into the box");
    guess("");
    say(msg || "");
    keptRow();
  }
  box.addEventListener("input", () => { if (on && !mine) off(); });   // typed or cleared by hand: dictation is over
  // ----- build 15w: voice input on this PC (Whisper). Tap to start, tap to stop; the text lands in the box, never sent. -----
  let w = "idle";   // idle | rec | work
  function mmss(sec) { return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0"); }
  function wOff(msg) {
    w = "idle";
    if (!on) { btn.classList.remove("on"); btn.setAttribute("aria-pressed", "false"); btn.setAttribute("aria-label", "Speak your message into the box"); }   // fix11: never clear the indicator while Chrome's recognizer is the live one
    btn.disabled = false;
    say(msg || "");
    keptRow();
  }
  // a clip whose upload failed is kept (memory only) with Retry and Discard, until the text arrives or it is discarded
  function keptRow() {
    let row = document.getElementById("micKept");
    const has = !!(ST && ST.held && ST.held());
    if (!has) { if (row) row.style.display = "none"; return; }
    if (!row) {
      row = document.createElement("div"); row.id = "micKept"; row.setAttribute("role", "group"); row.setAttribute("aria-label", "Your recording");
      const t = document.createElement("span"); t.id = "micKeptTxt";
      const r = document.createElement("button"); r.id = "micRetry"; r.className = "g"; r.textContent = "Retry";
      const d = document.createElement("button"); d.id = "micDiscard"; d.className = "g"; d.textContent = "Discard";
      r.onclick = () => wRetry(); r.disabled = !!on; d.onclick = () => { ST.discard(row.dataset.id || ""); say(""); keptRow(); };
      row.append(t, r, d); (note && note.parentNode ? note.parentNode.insertBefore(row, note.nextSibling) : btn.parentNode.insertBefore(row, btn.nextSibling));   // build 16a.5: never document.body
    }
    const rb = document.getElementById("micRetry"); if (rb) rb.disabled = !!on || w !== "idle";   // fix11: no Retry while Chrome listens
    row.dataset.id = ST.heldId ? ST.heldId() : "";   // build 15j: Discard names this clip
    document.getElementById("micKeptTxt").textContent = ST.saved && ST.saved()   // build 15j: "saved" only after the IndexedDB write worked
      ? "Recording saved on this phone (" + mmss(ST.heldSec()) + ")."
      : "Your recording (" + mmss(ST.heldSec()) + ") is kept until you send it again or discard it.";
    row.style.display = "flex";
  }
  async function wRetry() {
    if (w !== "idle" || on || !ST.held()) return;   // fix11: not while Chrome is listening
    w = "work"; watchTmo(); btn.classList.add("work"); btn.setAttribute("aria-label", "Cancel: stop turning your voice into text");
    const row = document.getElementById("micKept"); if (row) row.style.display = "none";
    say("Transcribing... Tap the mic to cancel.");
    try { const t = await ST.retry(); btn.classList.remove("work"); if (!t) { wOff("I heard nothing."); return; } putText(t); wOff(""); }
    catch (e) { btn.classList.remove("work"); wOff(tmoMsg(e)); }
  }
  function putText(t) {
    const cur = box.value, sep = cur && !/\s$/.test(cur) ? " " : "";
    box.value = cur + sep + t;
    ST.markVoice();   // build 15w: the message will carry a small (voice) tag
    box.dispatchEvent(new Event("input"));
    try { box.focus(); } catch (e) {}
  }
  // build 16a: Transcribing... that runs past 20 s for a clip under 5 s is stopped; the clip is kept with Retry and Discard (never an endless wait)
  // build 16a.1: the exact length of the clip is read from the audio the page uploads (the bytes of the wav), not from heldSec(), which rounds (4.50 s showed as 5)
  let wjob = 0, tmoHit = 0, wavBytes = 0;
  (function () {
    const f0 = window.fetch; if (typeof f0 !== "function" || f0.__rtWav) return;
    const f1 = function (u, o) { try { const bd = o && o.body; if (bd && typeof Blob !== "undefined" && bd instanceof Blob && /audio\/wav/i.test(bd.type)) wavBytes = bd.size; } catch (e) {} return f0.apply(this, arguments); };
    f1.__rtWav = 1; window.fetch = f1;
  })();
  const clipSec = () => (wavBytes > 44 ? (wavBytes - 44) / 32000 : ST.heldSec());
  const TMO = () => +window.__rtSttTimeoutMs || 20000;
  function watchTmo() {
    const my = ++wjob; tmoHit = 0; wavBytes = 0;
    setTimeout(() => { if (my !== wjob || w !== "work" || !ST.held || !ST.held() || clipSec() >= 5) return; tmoHit = my; ST.cancelSend(); }, TMO());
  }
  function tmoMsg(e) { return tmoHit && tmoHit === wjob ? "Transcribing is taking too long. Your recording is kept: tap Retry or Discard." : (e.message || "Voice input failed."); }
  async function wStop() {
    if (w !== "rec") return;
    if (ST.starting && ST.starting()) { wsess++; ST.abort(); wOff(""); return; }   // fix11: Stop before the mic finished starting = cancel the start (a late stream is closed by stt_rec)
    w = "work"; watchTmo(); btn.classList.remove("on"); btn.classList.add("work"); btn.setAttribute("aria-label", "Cancel: stop turning your voice into text");
    say("Transcribing... Tap the mic to cancel.");
    try {
      const t = await ST.finish();
      btn.classList.remove("work");
      if (!t) { wOff("I heard nothing."); return; }
      putText(t); wOff("");
    } catch (e) { btn.classList.remove("work"); wOff(tmoMsg(e)); }
  }
  async function wStart() {
    if (w !== "idle") return;
    // build 15j fix: a kept clip stays until the new recording is committed (a refused microphone must not lose it)
    if (!ST.secure()) { say(ST.needHttps); return; }
    if (!ST.micOk()) { say("This browser cannot record. Switch Voice input to Chrome's built-in in Settings."); return; }
    if (window.RTPlayer) RTPlayer.stop();
    w = "rec";
    btn.classList.add("on"); btn.setAttribute("aria-pressed", "true"); btn.setAttribute("aria-label", "Stop the microphone");
    say("Recording 0:00. Tap to stop.");
    const sess = ++wsess;
    try {
      await ST.begin({ onTick: (sec) => { if (w === "rec") say("Recording " + mmss(sec) + " of " + mmss(ST.cap) + ". Tap to stop."); }, onAuto: () => { wStop(); } });
    } catch (e) { if (sess !== wsess) return; wOff(e.message || "The microphone could not start."); }   // fix11: a cancelled or replaced start never changes a newer session
  }
  // build 15j: after a reload the saved clip comes back from this phone's storage: show Retry and Discard
  if (ST && ST.ready) ST.ready().then(() => { if (w === "idle") keptRow(); });
  btn.onclick = () => {
    // fix10: a tap always acts on the recorder that is actually live (never on "the selected engine"), so Stop cannot start the other one
    if (w !== "idle") { if (w === "rec") wStop(); else ST.cancelSend(); return; }
    if (on) { off(); return; }
    if (ST && ST.method() === "whisper") { wStart(); return; }
    if (!Rec) { say("Chrome's built-in voice typing is not in this browser. Switch Voice input to On this PC in Settings."); return; }
    if (on) { off(); return; }
    if (window.RTPlayer) RTPlayer.stop();
    on = true; fails = 0; base = box.value; finalText = ""; shown = box.value;
    btn.classList.add("on"); btn.setAttribute("aria-pressed", "true"); btn.setAttribute("aria-label", "Stop the microphone");
    say("");
    keptRow();
    begin();
  };
  // build 16a: the orange line ("Recording ... Tap to stop.") does what it says: a tap on it is a tap on the mic button (only while recording or turning voice into text)
  if (note) { note.style.cursor = "pointer"; note.addEventListener("click", () => { if (w === "rec" || w === "work" || on) btn.onclick(); }); }
  window.RTDictate = { refresh: () => { if (w === "idle") keptRow(); }, stop: () => { if (on) off(); if (w === "rec") { wsess++; ST.abort(); wOff(""); } }, active: () => on || w !== "idle" };
})();
