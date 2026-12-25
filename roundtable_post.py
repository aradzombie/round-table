"""A live seat's side of the round table (Claude, Gemini or GPT; no file editing). Each seat is its own chat and watches
its turn file in the data folder (seat_watch.py --as <Name> waits for it).

Usage (--as is Claude, Gemini or GPT; without --as, the read-only and status commands mean Claude, as before):
  roundtable_post.py --as Gemini --show [--ref REF]  print the frozen snapshot for a request (default: the first one)
  roundtable_post.py --as Gemini --list              print the open requests (burst, check, talk, blind)
  roundtable_post.py --as Gemini --file note.md      post a note for the first request (or --ref REF)
  roundtable_post.py --as Gemini --pass [--ref REF]  pass (a short system line, no empty message)
  roundtable_post.py --as Gemini --working | --idle  set the "Gemini is thinking" line 
  roundtable_post.py --pointers a b c                set the pinned pointers (up to 5 paths)
  roundtable_post.py --where "line 1" "line 2"        set the pinned "Where we are" (up to 5 plain lines; build 10)
Build 13: a heads-up (real news for the owner, with no open request):
  roundtable_post.py --as Gemini --heads-up --file note.md [--event-id ID]   at most 1 each 30 minutes and 4 each day per seat; the same event id posts once;
                                                                             held while a blind round runs or the table is stopped; never starts a round
Build 17b: ask ONE other seat for a review, and give it a real turn (its watcher wakes it like any request):
  roundtable_post.py --as Claude --review-request --to GPT --file note.md [--event-id ID]
                                                    posts a visible "Review request for GPT" message and opens one request for GPT only;
                                                    not to yourself; one open review request per reviewer; shares the one-a-minute
                                                    heads-up limit; refused while the table is stopped, a blind round runs or the owner's message is pending.
                                                    The reviewer answers with a normal post (--file) or --pass.
Build 10: there are no turns. Each request in the turn file is a burst (the owner's newest messages), a cross-check, or a blind round.
A pass is silent (nothing is posted). An answer to a request that a newer one replaced is still taken: it lands under its own question.
  roundtable_post.py --as Gemini --new               print only the messages after the last one this seat SAW (recorded in data\\seen-<name>.txt by --show and --new)
  roundtable_post.py --as Gemini --file note.md --attach pic.png --attach report.pdf   post with files (each copied into data\\uploads\\ by the server and linked to the post)
Attach rules: a file only goes when named here, on purpose. Refused: files outside your home folder, and any path under .ssh, .claude\\settings*, *token*, *secret*, *.key, *.pem, credentials.
Allowed kinds: jpg, png, webp, pdf, txt, md, log, json, csv, py, js, ps1; at most 10 MB each, 5 per post.
The request id comes from the request and the text, so a retry never posts twice and a later turn with the same words is a new post.
The token is read from the seat's own file (data folder, <name>-token.txt); one seat's token can never post as another.
Prints "posted seq N" (or "stored: held until your turn / sealed").
"""
import argparse
import fnmatch
import hashlib
import json
import os
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.error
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
OWNER = "Owner"   # the author of the owner's rows in the table; the name people see is set in the page (data\\setup.json)


def owner_name():
    try:
        v = json.loads((DATA / "setup.json").read_text(encoding="utf-8")).get("owner_name")
        return v if isinstance(v, str) and v.strip() else "You"
    except (OSError, ValueError, AttributeError):
        return "You"


def shown(author):
    return owner_name() if author == OWNER else author

ap = argparse.ArgumentParser()
ap.add_argument("--as", dest="who", choices=["Claude", "Gemini", "GPT"])
ap.add_argument("--file")
ap.add_argument("--pass", dest="do_pass", action="store_true")
ap.add_argument("--ref")
ap.add_argument("--show", action="store_true")
ap.add_argument("--list", action="store_true")
ap.add_argument("--working", action="store_true")
ap.add_argument("--idle", action="store_true")
ap.add_argument("--pointers", nargs="*")
ap.add_argument("--where", nargs="*")
ap.add_argument("--request-id")
ap.add_argument("--new", action="store_true")
ap.add_argument("--attach", action="append", default=[])
ap.add_argument("--heads-up", dest="heads_up", action="store_true")
ap.add_argument("--event-id", dest="event_id")
ap.add_argument("--review-request", dest="review_request", action="store_true")
ap.add_argument("--to", dest="to_seat", choices=["Claude", "Gemini", "GPT"])
a = ap.parse_args()
WHO = a.who or "Claude"


def turn_file():
    try:
        return json.loads((DATA / ("turn-for-%s.json" % WHO.lower())).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"requests": []}


SEEN = DATA / ("seen-%s.json" % WHO.lower())


def seen():
    try:
        return json.loads(SEEN.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def pick():
    reqs = turn_file().get("requests", [])
    sn = seen()
    if not a.ref and not (a.show or a.list) and sn:   # post what was shown by --show, never a newer request that appeared since
        r = next((x for x in reqs if x["ref"] == sn["ref"]), None)
        if not r:   # build 10: a newer request replaced it; the server still takes the answer and puts it under its own question (or says 409)
            print("note: the request you read (%s) was replaced by a newer one; this answer goes under its own (older) question." % sn["ref"])
            return {"type": "earlier request", "ref": sn["ref"], "rev": sn["rev"]}
        return dict(r, rev=sn["rev"])
    if a.ref:
        r = next((x for x in reqs if x["ref"] == a.ref), None)
        if r and sn and sn["ref"] == a.ref and not (a.show or a.list):
            r = dict(r, rev=sn["rev"])   # answer the version that was read; the server refuses it if a newer one exists
    else:
        if len(reqs) > 1 and not (a.show or a.list):
            print("More than one open request; name one with --ref (see --list): " + ", ".join("%s=%s" % (x["type"], x["ref"]) for x in reqs))
            sys.exit(1)
        r = reqs[0] if reqs else None
    return r


def call(path, doc):
    req = urllib.request.Request("http://127.0.0.1:%d%s" % (PORT, path), data=json.dumps(doc).encode("utf-8"),
                                 headers={"Content-Type": "application/json", "X-RT-Token": (DATA / ("%s-token.txt" % WHO.lower())).read_text(encoding="ascii").strip()},
                                 method="POST")
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.loads(r.read().decode("utf-8") or "{}")
    except urllib.error.HTTPError as e:
        try:
            msg = json.loads(e.read().decode("utf-8")).get("error")
        except Exception:
            msg = ""
        print("not done (%s): %s" % (e.code, msg))
        sys.exit(1)
    except OSError as e:
        print("server not reachable: %s" % type(e).__name__)
        sys.exit(2)


ALLOWED_ROOT = Path.home()   # attachments only from the user's own home folder
DENY = ("*token*", "*secret*", "*.key", "*.pem", "*.pfx", "*.kdbx", "*credential*", "*creds*", "*password*", "*passwd*", "auth.json", "login.json", "id_rsa*", "id_ed25519*")


def plain(line):
    """The line as it looks: full-width signs made normal, and spaces and characters that show as nothing dropped."""
    return "".join(c for c in unicodedata.normalize("NFKC", line) if unicodedata.category(c)[0] not in "CZM" and c not in "\u115f\u1160\u2800\u3164\uffa0\U0001d159")


def header_like(line):
    """True if a reader could take this line for a message header: it starts with '===' once spaces and characters that show as nothing are dropped."""
    return plain(line).startswith("===")


def attach_refusal(path):
    """Why this file may not be attached, or None. Checks the named path and where it really points."""
    for cand in {str(path), str(Path(path).resolve())}:
        low = cand.replace("/", "\\").lower()
        parts = [x for x in low.split("\\") if x]
        if not Path(cand).resolve().is_relative_to(ALLOWED_ROOT.resolve()):
            return "outside %s" % ALLOWED_ROOT
        if any(x.startswith(".") and x not in (".", "..") for x in parts) or "appdata" in parts:
            return "a settings or sign-in folder (a name that starts with a dot, or AppData). Copy the file somewhere else first if it is safe to share"
        if any(fnmatch.fnmatch(x, pat) for x in parts for pat in DENY):
            return "a secret-looking name (token, secret, key, password, sign-in)"
    return None


def upload_file(path, rid_seed):
    p = Path(path)
    why = attach_refusal(p)
    if why:
        print("refused to attach %s: %s" % (path, why))
        sys.exit(1)
    if not p.is_file():
        print("not a file: %s" % path)
        sys.exit(1)
    raw = p.read_bytes()
    if len(raw) > 10 * 1024 * 1024:
        print("refused to attach %s: over 10 MB" % path)
        sys.exit(1)
    rid = hashlib.sha256((rid_seed + "|" + hashlib.sha256(raw).hexdigest()).encode("utf-8")).hexdigest()[:40]
    req = urllib.request.Request("http://127.0.0.1:%d/api/upload" % PORT, data=raw, method="POST",
                                 headers={"Content-Type": "application/octet-stream", "X-RT-Upload-Name": urllib.parse.quote(p.name), "X-RT-Upload-Rid": rid,
                                          "X-RT-Token": (DATA / ("%s-token.txt" % WHO.lower())).read_text(encoding="ascii").strip()})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read().decode("utf-8"))["id"]
    except urllib.error.HTTPError as e:
        try:
            msg = json.loads(e.read().decode("utf-8")).get("error")
        except Exception:
            msg = ""
        print("not attached (%s): %s: %s" % (e.code, path, msg))
        sys.exit(1)
    except OSError as e:
        print("server not reachable: %s" % type(e).__name__)
        sys.exit(2)


SEENTXT = DATA / ("seen-%s.txt" % WHO.lower())


def table_msgs():
    """The table as the server wrote it (read only). Tolerant: a torn last line is skipped."""
    out = []
    try:
        for ln in (DATA / "table.jsonl").read_bytes().split(b"\n"):
            if ln.strip():
                try:
                    out.append(json.loads(ln.decode("utf-8")))
                except ValueError:
                    break
    except OSError:
        pass
    return out


def cancelled_seqs(msgs):
    """Audit F8: the same rule as the server's cancelled_seqs (a "Cancelled, not asked" mark lists the rows the owner cancelled)."""
    out = set()
    for m in msgs:
        c = m.get("cancels")
        if not isinstance(c, dict):
            continue
        if isinstance(c.get("seqs"), list):
            out.update(n for n in c["seqs"] if isinstance(n, int) and not isinstance(n, bool))
        elif isinstance(c.get("first"), int) and isinstance(c.get("last"), int):
            out.update(x["seq"] for x in msgs if c["first"] <= x["seq"] <= c["last"] and x["author"] == OWNER and x.get("kind", "msg") != "system")
    return out


ACT_ON = [False]


def waiting_burst():
    """Audit F8: (first_seq, last_seq) of the owner's message that is still waiting to be sent (state.json "burst"), or None. Unreadable after a few tries: raises OSError.
    Also reads the switch "Seats act on my table posts" (tset act, off unless true) into ACT_ON."""
    for i in range(4):
        try:
            stt = json.loads((DATA / "state.json").read_text(encoding="utf-8"))
            b = stt.get("burst")
            ACT_ON[0] = (stt.get("tset") or {}).get("act") is True
            break
        except FileNotFoundError:
            return None
        except (OSError, ValueError):
            if i == 3:
                raise OSError("state.json")
            time.sleep(0.1)
    if isinstance(b, dict) and isinstance(b.get("first_seq"), int) and b["first_seq"] > 0:
        return b["first_seq"], (b.get("last_seq") if isinstance(b.get("last_seq"), int) else b["first_seq"])
    return None


def seen_get(first_id):
    try:
        tid, seq = SEENTXT.read_text(encoding="utf-8").split()
        return int(seq) if tid == first_id else 0   # another table (a new one was started): everything is new
    except (OSError, ValueError):
        return 0


def seen_set(first_id, seq):
    tmp = SEENTXT.with_suffix(".tmp")
    tmp.write_text("%s %d" % (first_id, seq), encoding="utf-8")
    os.replace(tmp, SEENTXT)


def record_seen_from_snapshot(text):
    import re
    m = re.search(r"through message #(\d+)", text)
    msgs = table_msgs()
    if m and msgs:
        seat_seq = max(int(m.group(1)), seen_get(msgs[0]["id"]))
        seen_set(msgs[0]["id"], seat_seq)


def new_from_snapshot(msgs):
    """Build 8: in a blind round --new reads only the frozen snapshot of that round (never the live table, which may hold the others' answers)."""
    import re
    blind = next((r for r in turn_file().get("requests", []) if r.get("blind") or r.get("type") == "blind"), None)
    if not blind:
        return False
    try:
        text = Path(blind["snapshot"]).read_text(encoding="utf-8")
    except OSError:
        return False
    last = seen_get(msgs[0]["id"]) if msgs else 0
    parts = re.split(r"(?m)^(?==== #\d+ )", text)
    shown, top = 0, last
    for blk in parts:
        m = re.match(r"=== #(\d+) ", blk)
        if m and int(m.group(1)) > last:
            print(blk.rstrip(chr(10)))
            print()
            shown += 1
            top = max(top, int(m.group(1)))
    if not shown:
        print("nothing new in the frozen snapshot since message #%d" % last)
    elif msgs:
        seen_set(msgs[0]["id"], top)
    return True


if a.new:
    msgs = table_msgs()
    if not msgs:
        print("the table is empty")
        sys.exit(0)
    if new_from_snapshot(msgs):
        sys.exit(0)
    last = seen_get(msgs[0]["id"])
    try:
        wb = waiting_burst()
    except OSError:
        print("the table's state could not be read just now; nothing was shown and nothing was marked as seen. Try again in a moment.")
        sys.exit(1)
    dead = cancelled_seqs(msgs)   # audit F8: what the owner cancelled, and what they have not released yet, is never shown (the server's snapshot rule)
    fresh = [m for m in msgs if m["seq"] > last and m["seq"] not in dead and not isinstance(m.get("cancels"), dict)
             and not (wb and m["author"] == OWNER and m.get("kind", "msg") != "system" and wb[0] <= m["seq"] <= wb[1])]
    top_ = max([m["seq"] for m in msgs if m["seq"] > last and not isinstance(m.get("cancels"), dict)] or [last])
    if wb:
        top_ = min(top_, wb[0] - 1)   # the seen pointer never passes a message that still waits
    if not fresh:
        if top_ > last:
            seen_set(msgs[0]["id"], top_)
        print("nothing new since message #%d" % last)
        sys.exit(0)
    upl = None
    try:
        upl = json.loads((DATA / "uploads" / "index.json").read_text(encoding="utf-8")).get("files", {})
    except (OSError, ValueError):
        upl = {}
    for m in fresh:
        tags = list(m.get("flags") or [])
        if m.get("kind") == "system":
            tags.append("system")
        elif not m.get("turn", True):
            tags.append("comment")
        if ACT_ON[0] and m.get("own") is True and m.get("author") == OWNER and m.get("kind", "msg") != "system":   # audit: the server's own mark (a post from a device the owner signed in)
            tags.insert(0, "own post")
        print("=== #%d %s %s%s ===" % (m["seq"], shown(m["author"]).upper(), m.get("time", ""), (" [" + ", ".join(tags) + "]") if tags else ""))
        for l in re.split(r"\r\n|[\n\r\x0b\x0c\x1c\x1d\x1e\x85\u2028\u2029]", m["body"]):   # audit: every kind of line break, so no post can fake a header line
            print((" " + l) if header_like(l) else l)
        for fid in m.get("files") or []:
            f = upl.get(fid)
            if f:
                print("[attachment: %s, %s, %d bytes, local path %s]" % (f["name"], f["mime"], f["size"], DATA / "uploads" / f["file"]))
        print()
    seen_set(msgs[0]["id"], max(last, min(fresh[-1]["seq"], wb[0] - 1)) if wb else fresh[-1]["seq"])
    sys.exit(0)
if a.list:
    for r in turn_file().get("requests", []):
        print("%s  ref=%s  rev=%s  snapshot=%s" % (r["type"], r["ref"], r["rev"], r["snapshot"]))
    sys.exit(0)
if a.show:
    r = pick()
    if not r:
        print("no open request")
        sys.exit(1)
    snap_text = Path(r["snapshot"]).read_text(encoding="utf-8")
    print(snap_text)
    record_seen_from_snapshot(snap_text)
    SEEN.write_text(json.dumps({"ref": r["ref"], "rev": r["rev"]}), encoding="utf-8")   # the post answers exactly what was read
    sys.exit(0)
if a.working or a.idle:
    call("/api/seat-status", {"working": bool(a.working)})
    print("ok")
    sys.exit(0)
if a.where is not None:
    call("/api/where", {"items": a.where})
    print("where we are set")
    sys.exit(0)
if a.pointers is not None:
    call("/api/pointers", {"items": a.pointers})
    print("pointers set")
    sys.exit(0)
if a.to_seat and not a.review_request:   # build 17b.1 (N4)
    ap.error("--to only goes with --review-request")
if a.review_request:   # build 17b: a real turn for one named seat
    if not a.who or not a.file or not a.to_seat or a.do_pass or a.attach or a.heads_up:
        ap.error("--review-request needs --as <seat> --to <other seat> and --file note.md (no --pass, no --attach)")
    if a.to_seat == a.who:
        print("a seat cannot ask itself for a review")
        sys.exit(1)
    rbody = Path(a.file).read_text(encoding="utf-8")
    if not rbody.strip():
        print("the note is empty")
        sys.exit(1)
    tm = table_msgs()
    doc = {"author": WHO, "to": a.to_seat, "body": rbody, "event_id": a.event_id or hashlib.sha256((WHO + "|" + a.to_seat + "|" + rbody.strip() + "|" + str(int(time.time()))).encode("utf-8")).hexdigest()[:32]}   # build 17b.1: the time is part of the id, so the same note can be asked again later (a retry in the same second still de-dupes)
    if tm:
        doc["table"] = tm[0]["id"]
    out = call("/api/review-request", doc)
    if out.get("duplicate"):
        print("review request already posted%s (a retry posts nothing twice)" % ((" as seq %s" % out["seq"]) if out.get("seq") else ""))
    else:
        print("review request posted seq %s; %s has a request now%s" % (out["seq"], out["to"], (" (its watcher is %s)" % out["reviewer"]) if out.get("reviewer") else ""))
    sys.exit(0)
if a.heads_up:   # build 13: no open request needed; the server holds, caps and de-duplicates
    if not a.who or not a.file or a.do_pass or a.attach:
        ap.error("--heads-up needs --as <seat> and --file note.md (no --pass, no --attach)")
    hbody = Path(a.file).read_text(encoding="utf-8")
    if not hbody.strip():
        print("the note is empty")
        sys.exit(1)
    tm = table_msgs()
    doc = {"author": WHO, "body": hbody, "event_id": a.event_id or hashlib.sha256((WHO + "|" + hbody.strip()).encode("utf-8")).hexdigest()[:32]}
    if tm:
        doc["table"] = tm[0]["id"]   # bound to the table this note was written on
    out = call("/api/heads-up", doc)
    if out.get("queued"):
        print("heads-up held (a blind round is open or the table is stopped); it posts by itself when that ends%s" % (" (already held)" if out.get("duplicate") else ""))
    elif out.get("duplicate"):
        print("heads-up already posted%s (a retry posts nothing twice)" % ((" as seq %s" % out["seq"]) if out.get("seq") else ""))
    else:
        print("heads-up posted seq %s" % out["seq"])
    sys.exit(0)
if not a.who or not (a.file or a.do_pass):
    ap.error("--as Claude|Gemini|GPT and --file or --pass are needed")
r = pick()
if not r:
    print("no open request for %s (nothing to answer)" % WHO)
    sys.exit(1)
body = "" if a.do_pass else Path(a.file).read_text(encoding="utf-8")
if a.attach and a.do_pass:
    ap.error("--attach cannot go with --pass")
file_ids = [upload_file(f, r["ref"] + "|" + str(i)) for i, f in enumerate(a.attach)]
rid = a.request_id or hashlib.sha256((r["ref"] + "|" + str(r["rev"]) + "|" + ("PASS" if a.do_pass else body)).encode("utf-8")).hexdigest()[:32]
doc = {"author": WHO, "body": body, "request_id": rid, "ref": r["ref"], "rev": r["rev"], "pass": a.do_pass}
if file_ids:
    doc["files"] = file_ids
    if not a.request_id:
        doc["request_id"] = rid = hashlib.sha256((rid + "|" + "|".join(file_ids)).encode("utf-8")).hexdigest()[:32]
out = call("/api/post", doc)
try:
    SEEN.unlink()
except OSError:
    pass
if out.get("passed"):
    print("passed (silent: nothing is posted)")
elif out.get("private"):   # build 15d: a role answer that goes to a private place, not the main table
    print(out["private"])
elif out.get("stored"):
    print("stored for %s (sealed until the answers are shown together)" % r["type"])
else:
    print("posted seq %s%s" % (out["seq"], " (already posted)" if out.get("duplicate") else ""))
