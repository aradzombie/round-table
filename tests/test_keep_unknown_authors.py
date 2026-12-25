"""3.0 patch test: a message by an author this 3.0 does not know (for example a seat added by 3.1) is kept, never cut. Port 18995, made-up data only.
Run from the tests folder of a 3.0 copy: python test_keep_unknown_authors.py"""
import sys, json
sys.path.insert(0, ".")
from rt_harness import *

C = Checks("3.0 patch: unknown authors are kept")
PORT = 18995
folder = fresh_copy("keep unknown")
data = folder / "data"
data.mkdir(parents=True, exist_ok=True)
rows = [{"id": "m1aaaaaaaaaa", "seq": 1, "author": "Owner", "time": "2026-01-01 10:00", "body": "Question?", "request_id": "old-q-00000001", "kind": "msg", "turn": True},
        {"id": "m2aaaaaaaaaa", "seq": 2, "author": "S1a2b3c4d", "time": "2026-01-01 10:01", "body": "An answer by a seat this table does not list.", "request_id": "old-a-00000001", "kind": "msg", "turn": True, "reply_to": 1},
        {"id": "m3aaaaaaaaaa", "seq": 3, "author": "Owner", "time": "2026-01-01 10:02", "body": "More?", "request_id": "old-q-00000002", "kind": "msg", "turn": True},
        {"id": "m4aaaaaaaaaa", "seq": 4, "author": "S1a2b3c4d", "time": "2026-01-01 10:03", "body": "The last line is by the stranger too.", "request_id": "old-a-00000002", "kind": "msg", "turn": True, "reply_to": 3}]
orig = "".join(json.dumps(r) + "\n" for r in rows).encode("utf-8")
(data / "table.jsonl").write_bytes(orig)
srv = Server(folder, PORT, env={"RT_BURST_SEC": "1"}, data=data).start()
try:
    st = srv.state()
    seqs = [m["seq"] for m in st["messages"]]
    C.ok("all four messages show, also those by the unknown author", seqs == [1, 2, 3, 4], str(seqs))
    c, v = srv.post("/api/post", {"author": "Owner", "body": "Still here?", "request_id": "q-new-00000001"})
    after = (data / "table.jsonl").read_bytes()
    C.ok("a new post is accepted", c == 200, "%s %s" % (c, v))
    C.ok("the four old lines are still there byte for byte and nothing was cut away", after.startswith(orig) and not list(data.glob("torn-*")), str(list(data.glob("torn-*"))))
finally:
    srv.stop()
sys.exit(0 if C.done() else 1)
