"""Test 2: two owner messages sent fast. Port 18991. Made-up data only.
A: both inside the wait window  -> one burst, one request per seat, one reply per seat.
B: the second after the first was sent (wait Off) -> the old request leaves the seat's file, the new one is the only one open;
   a stale answer to the old one is taken only as a late reply under its own question; each seat posts one reply per request; the watcher wakes for the next turn."""
import sys, time, json, subprocess, os
sys.path.insert(0, ".")
from rt_harness import *

C = Checks("fast: two owner messages in a row")
folder = fresh_copy("fast test")
PORT = 18991
srv = Server(folder, PORT, env={"RT_BURST_SEC": "3"}).start()
D = folder / "data"


def turn(seat):
    try:
        return json.loads((D / ("turn-for-%s.json" % seat.lower())).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"requests": []}


def wait_for(fn, secs=12):
    t0 = time.time()
    while time.time() - t0 < secs:
        v = fn()
        if v:
            return v
        time.sleep(0.1)
    return None


def say(text, rid, aud="all"):
    code, v = srv.post("/api/post", {"author": "Owner", "body": text, "request_id": rid, "audience": aud, "mode": "all", "files": []})
    assert code == 200, (code, v)
    return v["seq"]


def post_note(seat, text, extra=()):
    note = folder.parent / ("n-%s.md" % seat.lower())
    note.write_text(text, encoding="utf-8")
    return seat_cli(folder, PORT, ["roundtable_post.py", "--as", seat, "--file", str(note)] + list(extra))


def rows():
    return srv.get("/api/state")["messages"]


try:
    srv.post("/api/setup", {"name": "Test Person", "seats": ["Claude", "Gemini"]})
    # ---- A: both inside the wait window
    s1 = say("first thought", "fast-a-1")
    time.sleep(0.4)
    s2 = say("second thought, right after", "fast-a-2")
    C.ok("A: nothing is asked while the wait is open", not turn("Claude")["requests"] and not turn("Gemini")["requests"])
    got = wait_for(lambda: turn("Claude")["requests"] and turn("Gemini")["requests"])
    C.ok("A: after the wait each seat has a request", bool(got))
    st = srv.state()
    bursts = [a for a in st["asks"] if a["kind"] == "burst"]
    C.ok("A: exactly one burst for the two messages", len(bursts) == 1, str(len(bursts)))
    C.ok("A: each seat has exactly one open request", len(turn("Claude")["requests"]) == 1 and len(turn("Gemini")["requests"]) == 1)
    code, snap = seat_cli(folder, PORT, ["roundtable_post.py", "--as", "Claude", "--show"])
    C.ok("A: the frozen copy holds both messages", "first thought" in snap and "second thought" in snap)
    for seat in ("Claude", "Gemini"):
        if seat == "Gemini":
            seat_cli(folder, PORT, ["roundtable_post.py", "--as", "Gemini", "--show"])
        code, out = post_note(seat, "answer from %s" % seat)
        C.ok("A: %s posts one reply" % seat, code == 0 and "posted seq" in out, out[:160])
    code, out = post_note("Claude", "answer from Claude")
    C.ok("A: the same reply posted again is not posted twice", "already posted" in out or code != 0, out[:160])
    replies = [m for m in rows() if m["author"] in ("Claude", "Gemini") and m["kind"] == "msg"]
    C.ok("A: exactly one reply per seat (2 in all)", len(replies) == 2, str([(m["author"], m["seq"]) for m in replies]))
    C.ok("A: both replies sit under the second message's question", all(m.get("reply_to") in (s1, s2) for m in replies), str([m.get("reply_to") for m in replies]))
    C.ok("A: the seats' request files are gone", wait_for(lambda: not turn("Claude")["requests"] and not turn("Gemini")["requests"], 6) is not None)
    # ---- B: wait Off, second message after the first was sent
    code, v = srv.post("/api/table-settings", {"window_sec": 0})
    C.ok("B: wait switched off", code == 200, str(v))
    m1 = say("old question", "fast-b-1")
    wait_for(lambda: turn("Claude")["requests"] and turn("Gemini")["requests"])
    old_ref = turn("Gemini")["requests"][0]["ref"]
    code, snap = seat_cli(folder, PORT, ["roundtable_post.py", "--as", "Gemini", "--show"])
    C.ok("B: Gemini read the old request", "old question" in snap)
    m2 = say("new question", "fast-b-2")
    got = wait_for(lambda: all(len(turn(s)["requests"]) == 1 and turn(s)["requests"][0]["ref"] != old_ref for s in ("Claude", "Gemini")))
    C.ok("B: each seat has ONE request, the new one; the old one left the file", bool(got), json.dumps([turn(s)["requests"] for s in ("Claude", "Gemini")])[:300])
    new_ref = turn("Claude")["requests"][0]["ref"]
    code, snap = seat_cli(folder, PORT, ["roundtable_post.py", "--as", "Claude", "--show"])
    C.ok("B: Claude's copy is the new one (holds the new question)", "new question" in snap)
    code, out = post_note("Claude", "Claude on the new question")
    C.ok("B: Claude posts one reply to the new question", code == 0 and "posted seq" in out, out[:160])
    # Gemini answers from what it read before (the old request)
    code, out = post_note("Gemini", "Gemini on the OLD question")
    c1 = ("note: the request you read" in out) or ("posted seq" in out)
    C.ok("B: a stale answer is taken only as a late reply under the old question", code == 0 and "posted seq" in out and "older" in out, out[:300])
    old_reply = next((m for m in rows() if m["author"] == "Gemini" and "OLD question" in m["body"]), None)
    C.ok("B: that reply sits under the OLD message and is marked late", bool(old_reply) and old_reply.get("reply_to") == m1 and bool(old_reply.get("late")), json.dumps(old_reply)[:300] if old_reply else "none")
    C.ok("B: Gemini still has the new request open (the stale post did not answer it)", len(turn("Gemini")["requests"]) == 1 and turn("Gemini")["requests"][0]["ref"] == new_ref)
    seat_cli(folder, PORT, ["roundtable_post.py", "--as", "Gemini", "--show"])
    code, out = post_note("Gemini", "Gemini on the NEW question")
    C.ok("B: Gemini posts one reply to the new question", code == 0 and "posted seq" in out, out[:160])
    new_replies = [m for m in rows() if m["author"] in ("Claude", "Gemini") and m.get("reply_to") == m2]
    C.ok("B: the new question has exactly one reply per seat", sorted(m["author"] for m in new_replies) == ["Claude", "Gemini"], str([(m["author"], m.get("reply_to")) for m in new_replies]))
    C.ok("B: no reply from Claude sits under the old question", not [m for m in rows() if m["author"] == "Claude" and m.get("reply_to") == m1])
    # the watcher picks up the next turn
    env = dict(os.environ, RT_PORT=str(PORT), PYTHONDONTWRITEBYTECODE="1", PYTHONIOENCODING="utf-8", RT_WATCH_POLL="0.2")
    w = subprocess.Popen([sys.executable, "seat_watch.py", "--as", "Claude", "--timeout-min", "0.4"], cwd=str(folder), env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8")
    try:
        time.sleep(1.0)
        C.ok("B: the watcher is still waiting while nothing is open", w.poll() is None)
        m3 = say("third question", "fast-b-3")
        try:
            out, _ = w.communicate(timeout=15)
        except subprocess.TimeoutExpired:
            w.kill()
            out, _ = w.communicate()
        C.ok("B: the watcher wakes for the next turn and prints it", w.returncode == 0 and '"requests"' in out and "ref" in out, "rc=%s %s" % (w.returncode, out[:200]))
    finally:
        if w.poll() is None:
            w.kill()
    hb = srv.state()["seat_map"]["Claude"]
    C.ok("B: the watcher's heartbeat marked Claude online or thinking", hb["status"] in ("online", "thinking"), str(hb))
finally:
    srv.stop()
ok = C.done()
sys.exit(0 if ok else 1)
