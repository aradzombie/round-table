"""Wait for a seat's turn file, print it, exit 0. Standard library only, so a chat can run it in the background and be woken when it exits.

  seat_watch.py --as Gemini|GPT|Claude [--timeout-min N]

Exit 0: the turn file appeared (it is printed). Exit 3: the timeout passed with no turn file (default: no timeout).
It reads data\\turn-for-<name>.json. It posts nothing to the table.
While it waits it tells the server "this seat is online" every 30 s (POST /api/seat-heartbeat with the seat's own token).
A heartbeat that fails is ignored (the server may be restarting); it never changes when or how this exits.
"""
import argparse
import json
import os
import sys
import time
import urllib.request
from pathlib import Path

for _s in (sys.stdout, sys.stderr):   # a plain Windows console may not know emoji or curly quotes: show a stand-in instead of stopping
    try:
        _s.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass

HERE = Path(__file__).resolve().parent
DATA = Path(os.environ.get("RT_DATA", str(HERE / "data")))
PORT = int(os.environ.get("RT_PORT", "8770"))
HB_SEC = float(os.environ.get("RT_HB_SEC", "30"))

ap = argparse.ArgumentParser()
ap.add_argument("--as", dest="who", required=True, choices=["Claude", "Gemini", "GPT"])
ap.add_argument("--timeout-min", type=float, default=None)
a = ap.parse_args()
path = DATA / ("turn-for-%s.json" % a.who.lower())
poll = float(os.environ.get("RT_WATCH_POLL", "1"))
end = time.monotonic() + a.timeout_min * 60 if a.timeout_min is not None else None


def heartbeat():
    try:
        tok = (DATA / ("%s-token.txt" % a.who.lower())).read_text(encoding="ascii").strip()
        req = urllib.request.Request("http://127.0.0.1:%d/api/seat-heartbeat" % PORT, data=b"{}", method="POST",
                                     headers={"Content-Type": "application/json", "X-RT-Token": tok})
        with urllib.request.urlopen(req, timeout=3) as r:
            r.read()
    except Exception:
        pass


next_hb = 0.0
while True:
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
        if doc.get("requests"):
            print(json.dumps(doc, indent=1), flush=True)
            sys.exit(0)
    except (OSError, ValueError):
        pass
    if end is not None and time.monotonic() >= end:
        print("no turn file for %s before the timeout" % a.who, flush=True)
        sys.exit(3)
    if time.monotonic() >= next_hb:
        heartbeat()
        next_hb = time.monotonic() + HB_SEC
    time.sleep(poll)
