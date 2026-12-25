"""Server side speech for the round table (build 5). Standard library only: the neural engine (Kokoro, tts_engine.py) runs as a child
process inside tts-venv, one job at a time, started on first use. If anything about it is missing or fails, tts_part() raises TTSUnavailable
and the page falls back to the browser's own voice."""
import collections, hashlib, json, os, re, subprocess, sys, threading, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
VOICES_FILE = Path(os.environ.get("RT_TTS_VOICES", str(HERE / "tts-voices.json")))
DEFAULT_PY = str(HERE / "tts-venv" / "Scripts" / "python.exe")
PY = os.environ.get("RT_TTS_PY", DEFAULT_PY)
ENGINE = os.environ.get("RT_TTS_ENGINE", str(HERE / "tts_engine.py"))
JOB_TIMEOUT = float(os.environ.get("RT_TTS_TIMEOUT", "120"))
DEFAULT = {"Claude": {"voice": "bf_emma", "lang": "en-gb"}, "Gemini": {"voice": "am_michael", "lang": "en-us"}, "GPT": {"voice": "af_heart", "lang": "en-us"}}


class TTSUnavailable(Exception):
    pass


def voices():
    try:
        v = json.loads(VOICES_FILE.read_text(encoding="utf-8")).get("voices", {})
        out = dict(DEFAULT)
        out.update({k: x for k, x in v.items() if isinstance(x, dict) and x.get("voice")})
        return out
    except (OSError, ValueError):
        return dict(DEFAULT)


AVAILABLE = ["af_heart", "af_bella", "af_nicole", "af_sarah", "af_sky", "af_nova", "af_river", "af_aoede", "af_kore", "af_jessica", "af_alloy",
             "am_michael", "am_adam", "am_eric", "am_liam", "am_onyx", "am_puck", "am_echo", "am_fenrir",
             "bf_emma", "bf_isabella", "bf_alice", "bf_lily", "bm_george", "bm_lewis", "bm_daniel", "bm_fable"]


def available():
    """Voice ids the phone may choose from (the English Kokoro voices); tts-voices.json may add an "available" list."""
    try:
        extra = json.loads(VOICES_FILE.read_text(encoding="utf-8")).get("available")
    except (OSError, ValueError):
        extra = None
    ok = [v for v in (extra or []) if isinstance(v, str) and re.fullmatch(r"[a-z]{2}_[a-z]{2,12}", v)]
    return ok or list(AVAILABLE)


def speed():
    try:
        return float(json.loads(VOICES_FILE.read_text(encoding="utf-8")).get("speed", 1.0))
    except (OSError, ValueError, TypeError):
        return 1.0


# ---- the same rules as speech_text.js ----
WIN_PATH = re.compile(r"\b[A-Za-z]:[\/][^\s\"'<>|*?]*")
UNIX_PATH = re.compile(r"(?:^|[\s(])((?:~|\.{1,2})?/[\w.@-]+(?:/[\w.@-]+)+/?)")
FILE_NAME = re.compile(r"\b[\w-]+\.(?:md|py|js|json|txt|jsonl|html|css|cmd|ps1|log|png|yml|yaml)\b", re.I)
URL = re.compile(r"\bhttps?://\S+", re.I)


def clean(text):
    t = str(text or "").replace("\r\n", "\n").replace("\r", "\n")
    t = re.sub(r"```[\s\S]*?(?:```|$)", " code skipped. ", t)
    t = re.sub(r"`([^`\n]*)`", lambda m: " code skipped " if re.search(r"[\/]|\.\w{1,5}$|[(){};=]", m.group(1)) else m.group(1), t)
    t = URL.sub(" link skipped ", t)
    t = WIN_PATH.sub(" path skipped ", t)
    t = UNIX_PATH.sub(lambda m: m.group(0).replace(m.group(1), " path skipped "), t)
    t = FILE_NAME.sub(" path skipped ", t)
    t = re.sub(r"^\s{0,3}#{1,6}\s+", "", t, flags=re.M)
    t = re.sub(r"(\*\*|__|\*|_{1,2}(?=\S))", "", t)
    t = re.sub(r"^\s*[-*+]\s+", "", t, flags=re.M)
    t = re.sub(r"^\s*>\s?", "", t, flags=re.M)
    t = re.sub(r"\s*\n\s*", ". ", t)
    t = re.sub(r"\.\s*\.", ".", t)
    t = re.sub(r"\s{2,}", " ", t).strip()
    t = re.sub(r"(path skipped[ ,.]*){2,}", "path skipped. ", t)
    t = re.sub(r"(code skipped[ ,.]*){2,}", "code skipped. ", t)
    return t.strip()


def chunks(text, mx=180):
    out = []
    for sent in re.findall(r"[^.!?]+[.!?]*\s*", str(text)):
        s = sent.strip()
        while len(s) > mx:
            i = s.rfind(" ", 0, mx + 1)
            if i < 20:
                i = mx
            out.append(s[:i])
            s = s[i:].strip()
        if s:
            out.append(s)
    return out


FIRST = 100   # build 15h: characters in the first part at most
MAXP = 140    # and never longer than this


BRIEF_MAX = 400   # build 15j fix: the Brief text is at most about this many characters, ending at a sentence end
_PLACE = re.compile(r"(code|link|path) skipped", re.I)


def _real(p):
    """A paragraph with real words to say: not only a heading line, a code block, a bare link or path."""
    if all(re.match(r"\s*#{1,6}(\s|$)", ln) or not ln.strip() for ln in p.split("\n")):
        return False
    return bool(re.search(r"[A-Za-z]{2}|\b[AIai]\b", _PLACE.sub(" ", clean(p))))


def _cap(t, mx=BRIEF_MAX):
    if len(t) <= mx:
        return t
    out = ""
    for sent in re.findall(r"[^.!?]+[.!?]*\s*", t):
        if len(out) + len(sent.rstrip()) > mx:
            break
        out += sent
    if out.strip():
        return out.strip()
    i = t.rfind(" ", 0, mx)
    return t[:i if i > 20 else mx].rstrip(" ,;:") + "."


def first_para(text):
    """build 15j fix: Brief text: the first paragraph that has real words to say (a fenced code block is one block, even with blank lines inside;
    a leading code block, bare link, path or heading-only line is skipped), cleaned and capped at about BRIEF_MAX characters at a sentence end.
    Nothing real anywhere: the first paragraph that cleans to something (old behaviour). Server picks the text, the page never sends it."""
    t = str(text or "").replace("\r\n", "\n").replace("\r", "\n")
    t = re.sub(r"```[\s\S]*?(?:```|$)", lambda m: "\n\n" + m.group(0).replace("\n", " ") + "\n\n", t)   # a fenced block stays one paragraph
    paras = [p for p in re.split(r"\n[ \t]*\n", t) if clean(p)]
    for p in paras:
        if _real(p):
            return _cap(clean(re.sub(r"^\s{0,3}#{1,6}\s+.*\n?", "", p, flags=re.M)))
    return _cap(clean(paras[0])) if paras else ""


def parts_of(text, intro=""):
    """Parts of the message: a short first part (fast start), then parts of about MAXP characters (each is made while the ones before it play)."""
    pieces = chunks(clean(text))
    if intro:   # build 15f: the intro ("Gemini says:") is joined to the first sentence, and a short first sentence takes the next one too, so the first clip is never just the intro
        first = intro.strip() + (" " + pieces[0] if pieces else "")
        k = 1
        while pieces and len(first) < 60 and k < len(pieces) and len(first) + 1 + len(pieces[k]) <= 200:
            first += " " + pieces[k]
            k += 1
        pieces = [first] + pieces[k:]
    if not pieces:
        return []
    # build 15h: on a typical PC the engine makes speech at about the speed it plays, so a part much longer than
    # the one before it is not ready in time (a 299-character part after a 113-character one left a 12.6 s pause; 140 throughout: 0.47 s at worst).
    # The first part is at most FIRST characters (cut at a comma or a word end: a fast start); every later part aims at MAXP characters.
    # Parts are not made smaller than that: each engine call has a fixed cost.
    parts, cur, n, target, q = [], [], 0, FIRST, list(pieces)
    while q:
        p = q.pop(0)
        if not cur and len(p) > target:
            head, rest = _cut(p, target)
            if rest:
                q.insert(0, rest)
            p = head
        elif cur and n + len(p) > target:
            parts.append(cur)
            target = MAXP
            cur, n = [], 0
            q.insert(0, p)
            continue
        cur.append(p)
        n += len(p)
    if cur:
        parts.append(cur)
    return parts


def _cut(p, mx):
    """(head, rest): head at most mx characters, cut after a comma if there is one in the second half, else at a word end."""
    i = p.rfind(", ", mx // 2, mx)
    i = i + 1 if i > 0 else p.rfind(" ", mx // 2, mx)
    if i <= 0:
        i = mx
    return p[:i].strip(), p[i:].strip()


# ---- the engine child process ----
_LOCK = threading.Lock()
_ENG = {"p": None}


def _stop():
    p = _ENG["p"]
    _ENG["p"] = None
    if p:
        try:
            p.kill()
        except Exception:
            pass


def _start():
    py = PY if Path(PY).exists() else DEFAULT_PY   # 16g.1: a missing RT_TTS_PY (e.g. no tts-venv-gpu) falls back to the CPU venv
    if not (Path(py).exists() and Path(ENGINE).exists()):
        raise TTSUnavailable("The speech engine is not installed.")
    p = subprocess.Popen([py, ENGINE], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, encoding="utf-8", bufsize=1)
    _ENG["p"] = p
    ready = _readline(p, 90)
    if not ready or '"ready"' not in ready:
        _stop()
        raise TTSUnavailable("The speech engine did not start.")
    try:
        _STAT["provider"] = json.loads(ready).get("provider")   # build 16g: which provider the engine really uses (CUDA, DirectML or CPU)
    except ValueError:
        pass


def _readline(p, secs):
    box = []
    th = threading.Thread(target=lambda: box.append(p.stdout.readline()), daemon=True)
    th.start()
    th.join(secs)
    return box[0] if box else None


_WAIT = [0]
_HI = [0]   # build 13c: taps (people waiting for sound) in line; the background preload makes way for them


def _run(job, prio=True):
    if prio:
        _HI[0] += 1
    try:
        if _WAIT[0] >= 8 and prio:
            raise TTSUnavailable("The speech engine is busy.")
        _WAIT[0] += 1
        try:
            _LOCK.acquire()
        finally:
            _WAIT[0] -= 1
    finally:
        if prio:
            _HI[0] -= 1
    try:
        if Path(job["out"]).exists():   # another request made it while this one waited
            return
        for attempt in (0, 1):
            p = _ENG["p"]
            if p is None or p.poll() is not None:
                _start()
                p = _ENG["p"]
            try:
                p.stdin.write(json.dumps(job) + "\n")
                p.stdin.flush()
            except OSError:
                _stop()
                continue
            line = _readline(p, JOB_TIMEOUT)
            if not line:
                _stop()
                if attempt == 0:
                    continue
                raise TTSUnavailable("The speech engine stopped answering.")
            try:
                r = json.loads(line)
            except ValueError:
                _stop()
                raise TTSUnavailable("The speech engine gave a bad answer.")
            if r.get("provider"):
                _STAT["provider"] = r["provider"]   # 16g.1: follow a mid-run fallback to the CPU, so gpu preload stops
            if not r.get("ok"):
                raise TTSUnavailable("The speech engine failed.")
            return
        raise TTSUnavailable("The speech engine could not run.")
    finally:
        _LOCK.release()


def _plan(cache_dir, seq, author, body, voice=None):
    """(voice dict, parts, key, speed) for one message and voice; raises TTSUnavailable."""
    v = voices().get(author)
    if not v:
        raise TTSUnavailable("No voice for this author.")
    if voice:   # build 8: the phone's own pick for this AI (must be one of the listed voices)
        if voice not in available():
            raise TTSUnavailable("That voice is not offered.")
        v = dict(v, voice=voice, lang="en-gb" if voice[:2] in ("bf", "bm") else "en-us")
    parts = parts_of(body, "%s says:" % author)
    if not parts:
        raise TTSUnavailable("Nothing to say.")
    sp = speed()
    key = hashlib.sha256(json.dumps([v, sp, parts], sort_keys=True).encode()).hexdigest()[:16]
    cache_dir.mkdir(parents=True, exist_ok=True)
    if not re.fullmatch(r"[a-z]{2}_[a-z]{2,12}", str(v["voice"])):
        raise TTSUnavailable("Bad voice id in tts-voices.json.")
    return v, parts, key, sp


def _out(cache_dir, seq, v, key, k):
    return cache_dir / ("%d-%s-%s-%d.wav" % (seq, v["voice"], key, k))


def tts_part(cache_dir, seq, author, body, k, voice=None, prio=True, brief=False):
    """Returns (path_to_wav, total_parts, voice_id). Raises TTSUnavailable. Cached by message, voice and part.
    prio False (the page's quiet prefetch, the preload worker): waits for any tap first."""
    if brief:   # build 15j: Drive mode Brief: only the first paragraph (other parts, so another cache key: the full message is never touched)
        body = first_para(body)
    v, parts, key, sp = _plan(cache_dir, seq, author, body, voice)
    if not 0 <= k < len(parts):
        raise IndexError("part")
    out = _out(cache_dir, seq, v, key, k)
    if prio:
        _LAST_TAP[0] = time.time()
    if not out.exists():
        prune(cache_dir)
        if not prio:
            _make_way()
        _run({"id": out.name, "pieces": parts[k], "voice": v["voice"], "lang": v.get("lang", "en-us"), "speed": sp, "out": str(out)}, prio)
        if not out.exists():
            raise TTSUnavailable("The speech engine made no file.")
    return out, len(parts), v["voice"]


_LAST_TAP = [0.0]   # build 15h: when a part for someone listening was last asked for
TAP_HOLD = float(os.environ.get("RT_TTS_TAP_HOLD", "20"))   # background work waits while a message is being played (its parts come every few seconds)


def _make_way(limit=600):
    t0 = time.time()
    while (_HI[0] > 0 or time.time() - _LAST_TAP[0] < TAP_HOLD) and time.time() - t0 < limit:
        time.sleep(0.05)


def is_cached(cache_dir, seq, author, body, voice=None):
    """True when every part of this message in this voice is already on disk."""
    try:
        v, parts, key, sp = _plan(cache_dir, seq, author, body, voice)
    except TTSUnavailable:
        return True   # nothing can be made: nothing to queue
    return all(_out(cache_dir, seq, v, key, k).exists() for k in range(len(parts)))


# ---- build 13c: warm start and preload ----
PRELOAD_LAST = int(os.environ.get("RT_TTS_PRELOAD_LAST", "20"))     # only the last 20 messages qualify
PRELOAD_PICK_LAST = int(os.environ.get("RT_TTS_PICK_LAST", "5"))    # a phone-picked voice: the last 5
PRELOAD_ON = os.environ.get("RT_TTS_PRELOAD", "1") != "0"
PRELOAD_GPU_ONLY = os.environ.get("RT_TTS_PRELOAD", "1") == "gpu"   # build 16g: "gpu" = preload only while the engine runs on a GPU, and then only the first part
PRELOAD_FIRST_ENV = os.environ.get("RT_TTS_PRELOAD_FIRST", "auto")   # build 16g: auto (default) | 1 | 0


def _first_only():
    """build 16g: on the GPU only the first part of a message just posted is made ahead (the GPU makes the rest on demand, and idle use stays near zero);
    on the CPU (or before the engine has started) the old preload of whole messages stays."""
    if PRELOAD_GPU_ONLY:
        return True
    if PRELOAD_FIRST_ENV == "auto":
        return _STAT.get("provider") not in (None, "CPUExecutionProvider")
    return PRELOAD_FIRST_ENV == "1"
WARM_ON = os.environ.get("RT_TTS_WARM", "1") != "0"
_Q = collections.deque()   # newest at the left; items (seq, author, body, voice-or-None, total_messages_at_queue_time)
_QCV = threading.Condition()
_PICKS = {}                # author -> the voice a phone picked that is not the default
_STAT = {"made": 0, "skipped": 0, "warm": False, "running": False, "provider": None}


def note_pick(author, voice):
    """The page's own voice pick (it rides on each /api/tts call). Kept in memory only."""
    if not voice:
        return False
    d = voices().get(author) or {}
    if voice != d.get("voice") and voice in available():
        new = _PICKS.get(author) != voice
        _PICKS[author] = voice
        return new   # True when this is a pick the server had not heard yet (the caller queues the last 5 messages)
    elif voice == d.get("voice"):
        _PICKS.pop(author, None)
    return False


def queue_message(cache_dir, seq, author, body, total, voice=None):
    """Queue one message (newest first). total = how many messages the table has now; only the last 20 (5 for a picked voice) qualify.
    Returns True if queued. Never blocks."""
    if not PRELOAD_ON:
        return False
    if PRELOAD_GPU_ONLY and _STAT.get("provider") in (None, "CPUExecutionProvider"):
        return False   # build 16g: no GPU (or engine not started, or fallen back to the CPU): nothing is prepared ahead
    if not voice and seq <= total - PRELOAD_LAST:   # (a picked voice: the caller sends the AI's own last 5)
        return False
    with _QCV:
        _Q.appendleft((seq, author, body, voice, total, cache_dir))
        while len(_Q) > PRELOAD_LAST + PRELOAD_PICK_LAST:   # the cap: the oldest drop off
            _Q.pop()
        _QCV.notify()
    _ensure_worker()
    return True


def queue_new(cache_dir, seq, author, body):
    """A message was just posted: default voice, and the phone's picked voice for that author if one is known."""
    ok = queue_message(cache_dir, seq, author, body, seq)
    pv = _PICKS.get(author)
    if pv:
        queue_message(cache_dir, seq, author, body, seq, pv)
    return ok


_WORKER = [None]


def _ensure_worker():
    with _QCV:
        t = _WORKER[0]
        if t is not None and t.is_alive():
            return
        t = threading.Thread(target=_worker, daemon=True, name="tts-preload")
        _WORKER[0] = t
        t.start()


def _worker():
    """One thread. Takes the newest queued message, makes each missing part, skips what is cached; a tap always goes first."""
    while True:
        with _QCV:
            while not _Q:
                if not _QCV.wait(30) and not _Q:
                    _WORKER[0] = None
                    return
            seq, author, body, voice, total, cache_dir = _Q.popleft()
        try:
            if is_cached(cache_dir, seq, author, body, voice):
                _STAT["skipped"] += 1
                continue
            v, parts, key, sp = _plan(cache_dir, seq, author, body, voice)
            first_only = _first_only()
            if first_only and seq < total:   # only a message just posted gets its first part made ahead
                continue
            for k in range(1 if first_only else len(parts)):
                if _out(cache_dir, seq, v, key, k).exists():
                    continue
                _make_way()
                tts_part(cache_dir, seq, author, body, k, voice, prio=False)
                _STAT["made"] += 1
        except (TTSUnavailable, IndexError, OSError):
            time.sleep(2)   # engine trouble: wait, take the next one; the page falls back to the browser voice meanwhile


def warm():
    """Load the voice engine once, in the background, so the first Read aloud does not pay the model load."""
    if not WARM_ON:
        return
    def go():
        try:
            with _LOCK:
                p = _ENG["p"]
                if p is None or p.poll() is not None:
                    _start()
            _STAT["warm"] = True
        except Exception:
            pass
    threading.Thread(target=go, daemon=True, name="tts-warm").start()


def prune(cache_dir, days=3):
    """Old cached speech goes (a miss is the moment to look; cheap)."""
    import time
    try:
        for f in cache_dir.glob("*.wav*"):
            if time.time() - f.stat().st_mtime > days * 86400:
                f.unlink()
    except OSError:
        pass
