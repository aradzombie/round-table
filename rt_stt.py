"""Build 15w: voice input on this PC. The page sends a short 16 kHz mono 16-bit WAV; whisper.cpp turns it into text.
Standard library only. The recording lives in the server's own temp folder only while whisper runs, then it is deleted
(success, error or timeout). Neither the audio nor the text is kept or logged. One run at a time.
Tests may point RT_STT_CLI / RT_STT_MODEL / RT_STT_TMP / RT_STT_TIMEOUT elsewhere."""
import atexit, ctypes, http.client, json, os, re, secrets, struct, sys, subprocess, threading, time, uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
CLI = os.environ.get("RT_STT_CLI", str(HERE / "whisper" / "bin" / "x64" / "Release" / "whisper-cli.exe"))
MODEL = os.environ.get("RT_STT_MODEL", str(HERE / "whisper" / "models" / "ggml-small.en.bin"))
TIMEOUT = float(os.environ.get("RT_STT_TIMEOUT", "900"))   # build 15h: five-minute clips take up to about 10 minutes on a slow CPU
SERVER = os.environ.get("RT_STT_SERVER", str(HERE / "whisper" / "bin" / "x64" / "Release" / "whisper-server.exe"))   # "none" = never use it (tests)
SPORT = int(os.environ.get("RT_STT_PORT", "8786"))   # the model server listens on 127.0.0.1 only
START_WAIT = float(os.environ.get("RT_STT_START_WAIT", "40"))
RATE = 16000
SCALE_X, SCALE_ADD = 3.0, 60.0   # build 15j (security H15-N1): the whisper timeout is about 3 x the clip's seconds + 60, never over TIMEOUT (900 by default)
MAX_SEC = 302   # build 15h: the page stops at 5 minutes; a little slack
MAX_BODY = 44 + RATE * 2 * MAX_SEC + 4096   # 16-bit mono at 16 kHz: about 9.7 MB at the cap
# build 15h (V4): a fuller hint sentence. Whisper's name hints only hold past the first 30 s with --carry-initial-prompt (V3: checked in this
# whisper build's --help, both whisper-server and whisper-cli, before using it).
HINTS = "A conversation between a person and three AI assistants, Claude, Gemini and GPT, at a round table."
# one fixed argument list: nothing from the page ever reaches it
# build 15h: no "-nt" any more. Without timestamps whisper skips ahead a whole 30 s window when it stops early: on a 292 s test clip "-nt" kept
# 336 of 841 words; with timestamps all 841 came back (the CLI's timestamp marks are taken out in _clean).
ARGS = ["-l", "en", "-t", "8", "-bs", "1", "-bo", "1", "-np", "-sns", "--prompt", HINTS, "--carry-initial-prompt"]

_run = threading.Lock()   # one whisper run at a time


class SttError(Exception):
    def __init__(self, code, msg):
        super().__init__(msg)
        self.code, self.msg = code, msg


def tmp_dir(data_dir):
    d = Path(os.environ.get("RT_STT_TMP") or (Path(data_dir) / "stt-tmp"))
    d.mkdir(parents=True, exist_ok=True)
    return d


def check_wav(raw):
    """Header check only: RIFF/WAVE, PCM (1), mono, 16000 Hz, 16 bits, a data chunk that fits, not longer than the cap. Returns the sample count."""
    if len(raw) < 44 or raw[:4] != b"RIFF" or raw[8:12] != b"WAVE":
        raise SttError(415, "Not a WAV recording.")
    pos, fmt, data = 12, None, None
    while pos + 8 <= len(raw):
        cid = raw[pos:pos + 4]
        sz = struct.unpack("<I", raw[pos + 4:pos + 8])[0]
        body = pos + 8
        if cid == b"fmt ":
            if sz < 16 or body + 16 > len(raw):
                raise SttError(415, "Not a WAV recording.")
            fmt = struct.unpack("<HHIIHH", raw[body:body + 16])
        elif cid == b"data":
            data = (body, min(sz, len(raw) - body))
            break
        pos = body + sz + (sz & 1)
    if not fmt or not data:
        raise SttError(415, "Not a WAV recording.")
    tag, ch, rate, _br, _ba, bits = fmt
    if tag != 1 or ch != 1 or rate != RATE or bits != 16:
        raise SttError(415, "The recording must be 16 kHz mono 16-bit WAV.")
    n = data[1] // 2
    if n < RATE // 5:
        raise SttError(400, "That recording is too short.")
    if n > RATE * MAX_SEC:
        raise SttError(413, "That recording is too long (5 minutes at most).")
    return n


def timeout_for(samples):
    """build 15j: seconds to wait for whisper on a clip of this many samples: 3 x clip seconds + 60, at most TIMEOUT."""
    return min(TIMEOUT, SCALE_X * (samples / RATE) + SCALE_ADD)


# build 15j (fix 1): whisper turns silence or near-silence into phrases like "Thanks for watching!" or a lone "you". Two guards, both applied AFTER whisper
# has run (so the run itself is unchanged): the clip's loudest 0.1 s window is near-silent, or the whole text is only known silence phrases.
QUIET_RMS = 250   # 16-bit units (full scale 32768): the loudest 100 ms window of the clip, root mean square. Room noise sits near 20 to 120; speech 500 and up.
SILENCE_PHRASES = ("thanks for watching", "thank you for watching", "thank you so much for watching", "thanks for listening", "thank you for listening",
                   "please subscribe", "please like and subscribe", "like and subscribe", "subscribe to my channel", "please subscribe to my channel",
                   "see you in the next video", "see you next time", "i'll see you in the next video", "i'll see you next time")   # only whisper's made-up outro lines: dropped on any clip
AMBIGUOUS_PHRASES = ("thank you", "thanks", "you", "the end", "bye bye", "bye")   # a person can really say these: dropped only when the clip is also fairly quiet
AMBIG_RMS = 800   # loudest 100 ms window under this (16-bit units) = quiet enough for an ambiguous phrase to count as made up; real speech is well above it
_ALWAYS_RE = re.compile(r"\b(?:" + "|".join(re.escape(x) for x in sorted(SILENCE_PHRASES, key=len, reverse=True)) + r")\b")
_ALL_RE = re.compile(r"\b(?:" + "|".join(re.escape(x) for x in sorted(SILENCE_PHRASES + AMBIGUOUS_PHRASES, key=len, reverse=True)) + r")\b")


def loudest_rms(raw):
    """RMS (16-bit units) of the loudest 100 ms window of a header-checked 16 kHz mono 16-bit WAV."""
    import array
    i = raw.find(b"data")
    a = array.array("h")
    body = raw[i + 8:] if i >= 0 else b""
    a.frombytes(body[:len(body) // 2 * 2])
    if sys.byteorder != "little":
        a.byteswap()
    w, best = RATE // 10, 0.0
    for k in range(0, max(len(a) - w + 1, 1), w):
        seg = a[k:k + w]
        if seg:
            r = (sum(x * x for x in seg) / len(seg)) ** 0.5
            if r > best:
                best = r
    return best


def only_silence_phrases(text, quiet=False):
    """True when the text is empty or made only of known silence phrases (case, punctuation and repeats do not matter). The ambiguous words
    ("thank you", "you", "the end"...) count only when quiet is True (the clip was fairly quiet): a loud clip always keeps what the person said."""
    t = re.sub(r"[^a-z0-9' ]+", " ", (text or "").lower().replace("’", "'"))
    t = re.sub(r"\s+", " ", t).strip()
    return not t or not (_ALL_RE if quiet else _ALWAYS_RE).sub(" ", t).strip()


def drop_if_silence(raw, text):
    """The text to return: "" when the clip is near-silent, or the text is only made-up outro lines, or (fairly quiet clip) only an ambiguous word."""
    if not text:
        return ""
    try:
        rms = loudest_rms(raw)
    except Exception:
        rms = 1e9   # cannot measure: keep the words
    return "" if rms < QUIET_RMS or only_silence_phrases(text, rms < AMBIG_RMS) else text


def _clean(text):
    t = re.sub(r"\[\d\d:\d\d:\d\d[.,]\d{3} --> \d\d:\d\d:\d\d[.,]\d{3}\]", " ", text or "")   # the CLI's timestamp marks
    t = re.sub(r"\s+", " ", t).strip()
    t = re.sub(r"\[[A-Za-z_ ]{2,30}\]|\([A-Za-z_ ]{2,30}\)", "", t).strip()   # [BLANK_AUDIO], (silence)...
    t = re.sub(r"\s+", " ", t).strip()
    return t


# ---- the kept-loaded model server (build 15w addition): started on the first request, stopped when this process ends ----
_srv = None       # the Popen we started (we only ever talk to our own child)
_job = None
_prefix = ""      # a fresh secret path prefix on every start: the model server answers nothing else (its /load takes a model path)
_srv_failed = 0   # time of the last failed start; no new try for 60 s (the CLI answers meanwhile)


def _in_job(proc):
    """Windows: put the child in a job that is killed when this process ends, even if this process is killed."""
    global _job
    try:
        import ctypes
        from ctypes import wintypes
        k = ctypes.windll.kernel32
        k.CreateJobObjectW.restype = wintypes.HANDLE
        k.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]
        k.SetInformationJobObject.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD]

        class BASIC(ctypes.Structure):
            _fields_ = [("a", ctypes.c_int64), ("b", ctypes.c_int64), ("LimitFlags", wintypes.DWORD), ("c", ctypes.c_size_t), ("d", ctypes.c_size_t), ("e", wintypes.DWORD), ("f", ctypes.c_size_t), ("g", wintypes.DWORD), ("h", wintypes.DWORD)]

        class IOC(ctypes.Structure):
            _fields_ = [("r", ctypes.c_uint64), ("w", ctypes.c_uint64), ("o", ctypes.c_uint64), ("rt", ctypes.c_uint64), ("wt", ctypes.c_uint64), ("ot", ctypes.c_uint64)]

        class EXT(ctypes.Structure):
            _fields_ = [("Basic", BASIC), ("Io", IOC), ("pm", ctypes.c_size_t), ("jm", ctypes.c_size_t), ("ppm", ctypes.c_size_t), ("pk", ctypes.c_size_t)]
        if _job is None:
            _job = k.CreateJobObjectW(None, None)
            e = EXT()
            e.Basic.LimitFlags = 0x2000   # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
            k.SetInformationJobObject(_job, 9, ctypes.byref(e), ctypes.sizeof(e))
        k.AssignProcessToJobObject(_job, wintypes.HANDLE(int(proc._handle)))
    except Exception as e:
        sys.stderr.write("rt_stt: the model server could not be put in the kill-with-me job (%s)" % type(e).__name__ + chr(10))
        sys.stderr.flush()


def listener_pid(port):
    """The process id that LISTENS on 127.0.0.1:port (IPv4), or None. GetExtendedTcpTable (iphlpapi), TCP_TABLE_OWNER_PID_LISTENER."""
    try:
        from ctypes import wintypes
        ip = ctypes.windll.iphlpapi
        ip.GetExtendedTcpTable.argtypes = [ctypes.c_void_p, ctypes.POINTER(wintypes.DWORD), wintypes.BOOL, wintypes.ULONG, ctypes.c_int, wintypes.ULONG]
        size = wintypes.DWORD(0)
        ip.GetExtendedTcpTable(None, ctypes.byref(size), False, 2, 3, 0)
        for _ in range(5):
            buf = ctypes.create_string_buffer(size.value)
            if ip.GetExtendedTcpTable(buf, ctypes.byref(size), False, 2, 3, 0) == 0:
                n = struct.unpack_from("<I", buf, 0)[0]
                found = None
                for k in range(n):
                    st, la, lp, ra, rp, pid = struct.unpack_from("<6I", buf, 4 + 24 * k)
                    if ((lp & 0xFF) << 8 | (lp >> 8) & 0xFF) == port and la in (0x0100007F, 0):   # 127.0.0.1 or any address
                        if la == 0x0100007F:
                            return pid
                        found = pid if found is None else found
                return found
        return None
    except Exception:
        return None


def _owner_ok():
    """The listener on our port must belong to the child we started. Anything else (or not known): not ours."""
    return _srv is not None and _srv.poll() is None and listener_pid(SPORT) == _srv.pid


def _port_free():
    import socket
    try:
        with socket.create_connection(("127.0.0.1", SPORT), timeout=0.5):
            return False
    except OSError:
        return True


def stop_server():
    global _srv
    p, _srv = _srv, None
    if p is not None and p.poll() is None:
        try:
            p.terminate()
            p.wait(5)
        except Exception:
            try:
                p.kill()
            except Exception:
                pass


atexit.register(stop_server)


def _server_up(data_dir):
    """True if our own model server is running and answering. Starts it if needed (the caller holds the run lock)."""
    global _srv, _srv_failed, _prefix
    if SERVER == "none" or not Path(SERVER).is_file() or not Path(MODEL).is_file():
        return False
    if _srv is not None and _srv.poll() is None:
        return True
    _srv = None
    if _srv_failed and time.time() - _srv_failed < 60:
        return False
    if not _port_free():   # something else holds the port: never talk to it
        _srv_failed = time.time()
        return False
    _prefix = "/" + secrets.token_hex(16)
    try:
        cwd = tmp_dir(data_dir) / "srv-cwd"   # an empty folder: nothing to serve, nothing relative to read
        cwd.mkdir(parents=True, exist_ok=True)
        cmd = [SERVER, "--host", "127.0.0.1", "--port", str(SPORT), "--request-path", _prefix, "--public", str(cwd), "-m", MODEL,
               "-l", "en", "-t", "8", "-bs", "1", "-bo", "1", "-sns", "--prompt", HINTS, "--carry-initial-prompt"]
        _srv = subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, shell=False, cwd=str(cwd),
                                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    except OSError:
        _srv_failed = time.time()
        return False
    _in_job(_srv)
    t0 = time.time()
    while time.time() - t0 < START_WAIT:
        if _srv.poll() is not None:
            break
        if listener_pid(SPORT) is None:   # not bound yet
            time.sleep(0.3)
            continue
        if not _owner_ok():   # something else took the port in the gap: never talk to it
            break
        try:
            c = http.client.HTTPConnection("127.0.0.1", SPORT, timeout=2)
            c.request("GET", _prefix + "/")
            c.getresponse().read()
            c.close()
            return _owner_ok()
        except OSError:
            time.sleep(0.3)
    stop_server()
    _srv_failed = time.time()
    return False


def _via_server(raw, timeout):
    """POST the WAV to our model server. Returns the text, or raises SttError 504 (too long), or any other exception (the caller then stops
    the model server and lets the CLI answer this one)."""
    b = "----rt" + uuid.uuid4().hex
    nl = bytes([13, 10])
    def field(name, val):
        return ("--" + b).encode() + nl + ('Content-Disposition: form-data; name="%s"' % name).encode() + nl + nl + val.encode() + nl
    body = (field("response_format", "json") + field("temperature", "0.0") + ("--" + b).encode() + nl
            + b'Content-Disposition: form-data; name="file"; filename="a.wav"' + nl + b"Content-Type: audio/wav" + nl + nl + raw + nl + ("--" + b + "--").encode() + nl)
    if not _owner_ok():   # before every POST: the listener must still be our own child
        stop_server()
        raise OSError("the port is not ours")
    c = http.client.HTTPConnection("127.0.0.1", SPORT, timeout=timeout)
    try:
        try:
            c.request("POST", _prefix + "/inference", body=body, headers={"Content-Type": "multipart/form-data; boundary=" + b})
            r = c.getresponse()
            data = r.read()
        except TimeoutError:
            stop_server()   # a stuck server is killed and started fresh next time
            raise SttError(504, "Voice input took too long.")
        if r.status != 200:
            raise OSError("model server status %d" % r.status)
        d = json.loads(data.decode("utf-8", "replace"))
        if not isinstance(d, dict) or not isinstance(d.get("text", ""), str):
            raise ValueError("odd answer")
        return _clean(d.get("text", ""))
    finally:
        c.close()


def transcribe(raw, data_dir):
    """raw = the WAV bytes (already header-checked by the caller or here). Returns the text. Raises SttError(503 busy / 504 timeout / 500)."""
    tmo = timeout_for(check_wav(raw))
    if not _run.acquire(blocking=False):
        raise SttError(429, "Busy with another recording. Try again in a moment.")
    wav = None
    try:
        if _server_up(data_dir):
            try:
                return drop_if_silence(raw, _via_server(raw, tmo))
            except SttError:
                raise
            except Exception:   # any trouble with the model server (odd answer, HTTP error, a lost port): the CLI answers this one
                global _srv_failed
                stop_server()
                _srv_failed = time.time()
        d = tmp_dir(data_dir)
        base = "s-" + uuid.uuid4().hex
        wav = d / (base + ".wav")
        wav.write_bytes(raw)
        cmd = [CLI, "-m", MODEL, "-f", str(wav)] + ARGS
        try:
            p = subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, shell=False,
                                 creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        except OSError:
            raise SttError(503, "Voice input is not available on this PC.")
        try:
            out, _err = p.communicate(timeout=tmo)
        except subprocess.TimeoutExpired:
            try:   # the whole process tree, so nothing keeps the pipes open
                subprocess.run(["taskkill", "/PID", str(p.pid), "/T", "/F"], capture_output=True, timeout=10)
            except Exception:
                pass
            try:
                p.kill()
            except OSError:
                pass
            try:
                p.communicate(timeout=5)
            except Exception:
                pass
            raise SttError(504, "Voice input took too long.")
        if p.returncode != 0:
            raise SttError(500, "Voice input failed.")
        return drop_if_silence(raw, _clean(out.decode("utf-8", "replace")))
    finally:
        try:
            if wav is not None:
                for f in wav.parent.glob(wav.stem + "*"):   # the audio and any output file whisper might have made
                    try:
                        f.unlink()
                    except OSError:
                        pass
        finally:
            _run.release()


def available():
    return Path(CLI).is_file() and Path(MODEL).is_file()


def sweep(data_dir):
    """At start: delete any s-*.wav left in the temp folder by a crash."""
    try:
        for f in tmp_dir(data_dir).glob("s-*"):
            try:
                f.unlink()
            except OSError:
                pass
    except OSError:
        pass
