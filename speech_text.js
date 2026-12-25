"use strict";
// Text helpers for read-aloud (pure functions, no page access, so a check page can test them).
(function (root) {
  const WIN_PATH = /\b[A-Za-z]:[\\/][^\s"'<>|*?]*/g;
  const UNIX_PATH = /(?:^|[\s(])((?:~|\.{1,2})?\/[\w.@-]+(?:\/[\w.@-]+)+\/?)/g;
  const URL = /\bhttps?:\/\/\S+/gi;
  // Long id and hash strings: a uuid, a hex hash of 12 or more characters with a digit and a letter, or a 20+ character id with a digit and a letter.
  const HEX_ID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b|\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{12,}\b/gi;
  const LONG_ID = /(?<!\w)(?=\w*\d)(?=\w*[A-Za-z])\w{20,}(?!\w|\.[A-Za-z])/g;
  // A folder or file path is read as just its last name (trailing punctuation stays where it was).
  function lastName(p) {
    const m = /^(.*?)([.,;:!?)\]]*)$/.exec(p), parts = m[1].split(/[\\/]+/).filter(Boolean);
    return " " + (parts.length ? parts[parts.length - 1] : "") + m[2] + " ";
  }
  // Speakable text: a code block or inline code is read as "code on screen", a path as its last name, a link and a long id are skipped.
  // Ordinary sentences are never touched (a result line such as "The update failed. Your old version is still running." is read in full).
  function clean(text) {
    let t = String(text == null ? "" : text).replace(/\r\n?/g, "\n");
    t = t.replace(/```[\s\S]*?(?:```|$)/g, " code on screen. ");
    t = t.replace(/`([^`\n]*)`/g, (m, inner) => (/[\\/]/.test(inner) && !/[(){};=\s]/.test(inner) ? lastName(inner) : /\.\w{1,5}$|[(){};=]/.test(inner) ? " code on screen " : inner));
    t = t.replace(URL, " link skipped ");
    t = t.replace(WIN_PATH, lastName);
    t = t.replace(UNIX_PATH, (m, p) => m.replace(p, lastName(p)));
    t = t.replace(HEX_ID, " ").replace(LONG_ID, " ");
    t = t.replace(/^\s{0,3}#{1,6}\s+/gm, "").replace(/(\*\*|__|\*|_{1,2}(?=\S))/g, "").replace(/^\s*[-*+]\s+/gm, "").replace(/^\s*>\s?/gm, "");
    t = t.replace(/\s*\n\s*/g, ". ").replace(/\.\s*\./g, ".").replace(/\s{2,}/g, " ").replace(/\s+([.,;:!?])/g, "$1").trim();
    t = t.replace(/(code on screen[ ,.]*){2,}/g, "code on screen. ");
    return t.trim();
  }
  // Sentence-sized pieces (long utterances cut out on some phones).
  function chunks(text, max) {
    const out = [];
    for (const sent of String(text).match(/[^.!?]+[.!?]*\s*/g) || []) {
      let s = sent.trim();
      while (s.length > max) { let i = s.lastIndexOf(" ", max); if (i < 20) i = max; out.push(s.slice(0, i)); s = s.slice(i).trim(); }
      if (s) out.push(s);
    }
    return out;
  }
  const COMMANDS = [
    [/^(?:skip my turn|skip turn|pass my turn)$/, "skip"],
    [/^(?:stop|stop reading|stop talking|be quiet)$/, "stop"],
  ];
  function command(transcript) {
    const t = String(transcript || "").toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
    for (const [re, name] of COMMANDS) if (re.test(t)) return name;
    return null;
  }
  root.RTSpeech = { clean, chunks, command };
})(typeof window !== "undefined" ? window : globalThis);
