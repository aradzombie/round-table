"""Round Table setup store: the owner's display name, which seats are used, and whether the first-start page was finished.
Standard library only. One small JSON file in the data folder (setup.json). It also holds the other tiny data-folder files (read_json / write_json).
The owner is always the author "Owner" inside the table; the name set here is only what people and AIs see."""
import json
import os
import re
import unicodedata
import tempfile
import threading
from pathlib import Path

LOCK = threading.RLock()
DATA = Path(".")
SEATS = ("Claude", "Gemini", "GPT")
DEFAULT_NAME = "You"
OWNER_ID = "Owner"          # the author of the owner's rows in the table (never shown as is)
FILE = "setup.json"
NAME_RE = re.compile(r"[\w][\w '\-.]{0,23}")
_BAD = {}


def init(data_dir):
    global DATA
    DATA = Path(data_dir)


def read_json(name, default):
    """A small JSON file from the data folder. Missing = the default. Unreadable or the wrong kind = the default, and a write over it is refused."""
    p = DATA / name
    if not p.exists():
        _BAD.pop(name, None)
        return default
    try:
        v = json.loads(p.read_text(encoding="utf-8"))
        if isinstance(v, type(default)):
            _BAD.pop(name, None)
            return v
        _BAD[name] = "it is not the expected kind of data"
    except (OSError, ValueError) as e:
        _BAD[name] = "it could not be read (%s)" % type(e).__name__
    return default


def write_json(name, obj):
    if name in _BAD:
        raise ValueError("%s could not be read just now (%s), so nothing was saved and it was left as it is." % (name, _BAD[name]))
    DATA.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=name + ".", suffix=".tmp", dir=str(DATA))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(obj, f, ensure_ascii=False, indent=1)
        os.replace(tmp, DATA / name)
    finally:
        try:
            if os.path.exists(tmp):
                os.remove(tmp)
        except OSError:
            pass


def _file():
    f = read_json(FILE, {})
    seats = f.get("seats") if isinstance(f.get("seats"), dict) else {}
    out = {"owner_name": f.get("owner_name") if isinstance(f.get("owner_name"), str) and clean_name(f.get("owner_name")) else DEFAULT_NAME,
           "setup_done": f.get("setup_done") is True,
           "seats": {w: bool(seats.get(w, w == "Claude")) for w in SEATS}}
    if not any(out["seats"].values()):
        out["seats"]["Claude"] = True
    return out


def clean_name(v):
    """The owner's name as it may be stored, or None. 1 to 24 characters: letters, digits, space, - ' . _ ; never a seat's name."""
    if not isinstance(v, str):
        return None
    n = " ".join(v.split())
    if not NAME_RE.fullmatch(n):
        return None
    taken = {s.upper() for s in SEATS} | {"SYSTEM", "OWNER", "GROK"}   # compared as headers show it, so a look-alike such as a dotless i does not pass
    if n.upper() in taken or unicodedata.normalize("NFKC", n).upper() in taken:
        return None
    return n


def state():
    with LOCK:
        return _file()


def owner_name():
    return state()["owner_name"]


def setup_done():
    return state()["setup_done"]


def seat_enabled(who):
    return state()["seats"].get(who, False)


def enabled_seats():
    return [w for w in SEATS if seat_enabled(w)]


def _save(f):
    write_json(FILE, f)


def set_owner_name(v):
    n = clean_name(v)
    if not n:
        raise ValueError("Use 1 to 24 letters, digits or spaces for your name. It cannot be Claude, Gemini or GPT.")
    with LOCK:
        f = _file()
        f["owner_name"] = n
        _save(f)
    return n


def set_seat(who, on):
    w = next((s for s in SEATS if s.lower() == str(who).lower()), None)
    if not w:
        raise ValueError("No such seat.")
    with LOCK:
        f = _file()
        if not on and not any(v for k, v in f["seats"].items() if k != w):
            raise ValueError("At least one seat has to stay on.")
        f["seats"][w] = bool(on)
        _save(f)


def finish(name, seats):
    """First start: the name and the seats chosen. seats is a list of seat names."""
    n = clean_name(name if name not in (None, "") else DEFAULT_NAME)
    if not n:
        raise ValueError("Use 1 to 24 letters, digits or spaces for your name. It cannot be Claude, Gemini or GPT.")
    chosen = {w for w in SEATS if isinstance(seats, list) and any(str(x).lower() == w.lower() for x in seats)}
    if not chosen:
        raise ValueError("Pick at least one AI seat.")
    with LOCK:
        f = _file()
        f.update(owner_name=n, setup_done=True, seats={w: (w in chosen) for w in SEATS})
        _save(f)


def addons_public():
    """What the page reads through RT.addon(id): the two core switches are always on."""
    return {"addons": [{"id": "reply", "name": "Reply", "on": True}, {"id": "decisions", "name": "Choice buttons", "on": True}], "pages": []}
