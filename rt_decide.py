"""Choice buttons: the DECIDE lines an AI writes (`DECIDE: question | option | option`), which of them are open, answered or dismissed.
Standard library only. Only the dismissed list is stored (data\\decisions.json)."""
import re

import rt_setup

# ---------------------------------------------------------------- Decisions
DEC_PREFIX = re.compile(r"^\s*DECIDE:\s*(.*)$")
MAX_Q = 300
MAX_OPT = 60


def parse_decide_line(line):
    """`DECIDE: <question> | <option 1> | <option 2> [| <option 3> | <option 4>]`. Returns (question, [options]) or None (a malformed line stays plain text)."""
    m = DEC_PREFIX.match(line)
    if not m:
        return None
    parts = [x.strip() for x in m.group(1).split("|")]
    if not 3 <= len(parts) <= 5 or any(not x for x in parts):
        return None
    q, opts = parts[0], parts[1:]
    if len(q) > MAX_Q or any(len(o) > MAX_OPT for o in opts) or len({o.lower() for o in opts}) != len(opts):
        return None
    return q, opts


def decisions_in(body):
    """The valid DECIDE lines of one message: [{"i", "q", "o", "ln"}] (ln = the line number to hide)."""
    out = []
    if "DECIDE:" not in body:
        return out
    for n, ln in enumerate(body.split("\n")):
        r = parse_decide_line(ln)
        if r:
            out.append({"i": len(out), "q": r[0], "o": r[1], "ln": n})
    return out


def decision_body(q, opt):
    return "%s: %s" % (q, opt)


def _dec_file():
    f = rt_setup.read_json("decisions.json", {})
    if not isinstance(f.get("dismissed"), list):
        f["dismissed"] = []
    return f


def _key(table, seq, i):
    return "%s:%d.%d" % (table, int(seq), int(i))


def dismissed_set():
    return set(str(x) for x in _dec_file()["dismissed"])


def dismiss(table, seq, i):
    with rt_setup.LOCK:
        f = _dec_file()
        k = _key(table, seq, i)
        if k not in f["dismissed"]:
            f["dismissed"].append(k)
        f["dismissed"] = f["dismissed"][-400:]
        rt_setup.write_json("decisions.json", f)


def build_decisions(msgs, ai_authors=("Claude", "Gemini", "GPT"), skip=()):
    """All decisions of this table, newest first: open, answered (with the pick) or dismissed. msgs is the table's log.
    Build 16b.2: skip = the message numbers the owner cancelled; a cancelled answer does not count (the decision is open again)."""
    table = msgs[0]["id"] if msgs else ""
    dis = dismissed_set()
    answers = {}
    for m in msgs:
        d = m.get("decides")
        if m["author"] == rt_setup.OWNER_ID and isinstance(d, dict) and m["seq"] not in skip:
            answers[(d.get("seq"), d.get("i", 0))] = (m["seq"], d.get("pick"))
    out = []
    for m in msgs:
        if m["author"] not in ai_authors or m.get("kind", "msg") == "system":
            continue
        for d in decisions_in(m["body"]):
            a = answers.get((m["seq"], d["i"]))
            state = "answered" if a else ("dismissed" if _key(table, m["seq"], d["i"]) in dis else "open")
            out.append({"id": "%d.%d" % (m["seq"], d["i"]), "seq": m["seq"], "i": d["i"], "who": m["author"], "time": m.get("time", ""), "q": d["q"], "o": d["o"],
                        "state": state, "pick": a[1] if a else None, "answer_seq": a[0] if a else None})
    out.reverse()
    return out
