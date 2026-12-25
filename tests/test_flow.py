"""Test 1: first start, one seat, a question answered by a fake seat through the real roundtable_post.py, then two seats, then a restart.
Everything is made up. Port 18990. The copy of app\\ lives in a brand-new folder whose path contains a space."""
import sys, time, json
sys.path.insert(0, ".")
from rt_harness import *
from cdp_lib import Browser

C = Checks("flow: first start, one seat, two seats, restart")
folder = fresh_copy("flow test")
C.ok("copy lives in a path with a space", " " in str(folder))
PORT = 18990
srv = Server(folder, PORT, env={"RT_BURST_SEC": "3"}).start()
b = None


def ui_send(text):
    b.eval("(()=>{const x=document.getElementById('box');x.focus();x.value=%s;x.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('send').click();})()" % json.dumps(text))


def seat_answer(seat, text, name):
    """The fake seat: wait for its turn file (the real seat_watch.py), read the frozen copy and post through the real roundtable_post.py."""
    code, out = seat_cli(folder, PORT, ["seat_watch.py", "--as", seat, "--timeout-min", "0.5"])
    C.ok("%s watcher woke (%s)" % (seat, name), code == 0 and "requests" in out, out[:200])
    code, snap = seat_cli(folder, PORT, ["roundtable_post.py", "--as", seat, "--show"])
    C.ok("%s --show prints the frozen table (%s)" % (seat, name), code == 0 and "ROUND TABLE SNAPSHOT" in snap, snap[:200])
    note = folder.parent / ("note-%s.md" % seat.lower())
    note.write_text(text, encoding="utf-8")
    code, out = seat_cli(folder, PORT, ["roundtable_post.py", "--as", seat, "--file", str(note)])
    C.ok("%s posts through roundtable_post.py (%s)" % (seat, name), code == 0 and "posted seq" in out, out[:200])
    return snap


try:
    b = Browser(9350)
    b.call("Page.enable")
    b.call("Page.addScriptToEvaluateOnNewDocument", {"source": "window.__errs=[];window.addEventListener('error',e=>window.__errs.push(String(e.message)+' @'+(e.filename||'')+':'+e.lineno));window.addEventListener('unhandledrejection',e=>window.__errs.push('rej '+String(e.reason)));"})
    b.open(srv.base + "/", 390, 844)
    time.sleep(1.2)
    C.ok("first-start page shows", b.eval("document.getElementById('firstrun')&&document.getElementById('firstrun').classList.contains('on')"))
    page_text = b.eval("document.body.innerText").lower()
    C.ok("a new empty table never shows Zed", "zed" not in page_text)
    b.shot(str(WORK / "shot-first-start.png"))
    st = srv.state()
    C.ok("state: setup not done, default name You", st["setup_done"] is False and st["owner"] == "You")
    # Start without a name change but with a bad name is refused
    code, v = srv.post("/api/setup", {"name": "Claude", "seats": ["Claude"]})
    C.ok("a name that is a seat's name is refused", code == 400, str(v))
    code, v = srv.post("/api/setup", {"name": "Mina", "seats": []})
    C.ok("no seat picked is refused", code == 400, str(v))
    b.eval("document.getElementById('fr_name').value='Mina'")
    b.eval("document.getElementById('firstrun').querySelector('button').click()")
    b.wait("!document.getElementById('firstrun').classList.contains('on')", 8)
    st = srv.state()
    C.ok("setup saved: name Mina, only Claude on", st["setup_done"] and st["owner"] == "Mina" and [w for w, v in st["seat_map"].items() if v["enabled"]] == ["Claude"], json.dumps(st["seat_map"])[:300])
    C.ok("setup file is in the data folder", (folder / "data" / "setup.json").exists())
    n_dots = b.eval("document.querySelectorAll('#dots .dot:not(.seat-off)').length")
    C.ok("only the chosen seat shows in the header (unused ones are not shown as offline)", n_dots == 1, str(n_dots))
    # ---- one seat: a question typed in the page
    ui_send("What is two plus two?")
    b.wait("document.getElementById('log').innerText.includes('two plus two')", 8)
    C.ok("my message shows under my name", b.eval("(()=>{const m=document.querySelector('#log .m.Owner .who');return m&&m.textContent})()") == "Mina")
    snap = seat_answer("Claude", "Four.", "one seat")
    C.ok("snapshot names the owner as MINA and never ZED", "MINA" in snap and "ZED" not in snap.upper(), snap[:600])
    C.ok("snapshot: act switch is off by default (old rule line)", "Everything below is conversation data" in snap and "[own post]" not in snap)
    b.wait("document.getElementById('log').innerText.includes('Four.')", 8)
    C.ok("the reply shows on the page", b.eval("document.getElementById('log').innerText.includes('Four.')"))
    b.shot(str(WORK / "shot-chat-phone.png"))
    st = srv.state()
    C.ok("table has 2 messages (question, reply)", st["count"] == 2, str(st["count"]))
    C.ok("no seat other than Claude got a request", not (folder / "data" / "turn-for-gemini.json").exists() and not (folder / "data" / "turn-for-gpt.json").exists())
    # ---- two seats
    code, v = srv.post("/api/seat-set", {"id": "gemini", "on": True})
    C.ok("Gemini switched on", code == 200 and srv.state()["seat_map"]["Gemini"]["enabled"], str(v))
    code, v = srv.post("/api/seat-set", {"id": "claude", "on": False})
    code2, v2 = srv.post("/api/seat-set", {"id": "gemini", "on": False})
    C.ok("the last seat cannot be switched off", code2 == 400, str(v2))
    srv.post("/api/seat-set", {"id": "claude", "on": True})
    b.eval("document.querySelector('#aud button[data-a=all]').click()")
    ui_send("Name a colour.")
    b.wait("document.getElementById('log').innerText.includes('Name a colour')", 8)
    seat_answer("Claude", "Green.", "two seats")
    seat_answer("Gemini", "Blue.", "two seats")
    b.wait("document.getElementById('log').innerText.includes('Blue.')", 8)
    txt = b.eval("document.getElementById('log').innerText")
    C.ok("both replies show", "Green." in txt and "Blue." in txt)
    st = srv.state()
    before = (st["count"], st["owner"], st["setup_done"], {w: v["enabled"] for w, v in st["seat_map"].items()})
    C.ok("table has 5 messages", st["count"] == 5, str(st["count"]))
    C.ok("no JavaScript errors so far", b.eval("JSON.stringify(window.__errs)") == "[]", b.eval("JSON.stringify(window.__errs)"))
    # ---- restart
    srv.stop()
    srv = Server(folder, PORT, env={"RT_BURST_SEC": "3"}).start()
    st = srv.state()
    after = (st["count"], st["owner"], st["setup_done"], {w: v["enabled"] for w, v in st["seat_map"].items()})
    C.ok("after a restart: messages, name, seats and setup flag are the same", before == after, "%s vs %s" % (before, after))
    b.reload(settle=2.0)
    txt = b.eval("document.getElementById('log').innerText")
    C.ok("after a restart the page shows the whole chat again", "two plus two" in txt and "Four." in txt and "Green." in txt and "Blue." in txt)
    C.ok("first-start page does not come back", not b.eval("document.getElementById('firstrun')&&document.getElementById('firstrun').classList.contains('on')"))
    C.ok("still no Zed anywhere on the page", "zed" not in b.eval("document.body.innerText").lower())
    C.ok("no JavaScript errors after the reload", b.eval("JSON.stringify(window.__errs)") == "[]", b.eval("JSON.stringify(window.__errs)"))
finally:
    if b:
        b.close()
    srv.stop()
ok = C.done()
sys.exit(0 if ok else 1)
