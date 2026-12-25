"""Test 4: the page itself, in headless Edge at phone width. Port 18993. Made-up data only.
Settings opens without errors, has no leftovers of the cut features, the name can be changed, seats switch, a DECIDE line makes buttons,
New table keeps the old one under Old tables, and no JavaScript error is thrown."""
import sys, time, json
sys.path.insert(0, ".")
from rt_harness import *
from cdp_lib import Browser

C = Checks("page: settings, name, decide, old tables")
folder = fresh_copy("page test")
PORT = 18993
srv = Server(folder, PORT, env={"RT_BURST_SEC": "3"}).start()
b = None
try:
    b = Browser(9351)
    b.call("Page.enable")
    b.call("Page.addScriptToEvaluateOnNewDocument", {"source": "window.__errs=[];window.addEventListener('error',e=>window.__errs.push(String(e.message)+' @'+(e.filename||'')+':'+e.lineno));window.addEventListener('unhandledrejection',e=>window.__errs.push('rej '+String(e.reason)));"})
    srv.post("/api/setup", {"name": "Ola", "seats": ["Claude", "GPT"]})
    b.open(srv.base + "/", 390, 844)
    time.sleep(1.2)
    C.ok("no first-start page once setup is done", not b.eval("document.getElementById('firstrun')&&document.getElementById('firstrun').classList.contains('on')"))
    C.ok("only the two chosen seats show in the header", b.eval("[...document.querySelectorAll('#dots .dot:not(.seat-off)')].length") == 2)
    b.eval("document.getElementById('gear').click()")
    time.sleep(0.8)
    txt = b.eval("document.getElementById('settings').innerText")
    C.ok("Settings opens", "Settings" in txt, txt[:80])
    low = txt.lower()
    for word in ("zed", "grok", "auto-run", "auto run", "nudge", "alerts when closed", "notify when closed", "projects", "exam"):
        C.ok("Settings has no '%s'" % word, word not in low)
    C.ok("Settings has the name row and seats", "your name" in low and "claude" in low and "gpt" in low)
    C.ok("'Seats act on my table posts' is off by default", srv.state()["settings"]["act"] is False)
    b.shot(str(WORK / "shot-settings-phone.png"))
    # change the name through the page
    b.eval("(()=>{const i=document.getElementById('s_name');i.value='Ola B';i.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('s_namesave').click();})()")
    ok = False
    for _ in range(30):
        if srv.state()["owner"] == "Ola B":
            ok = True
            break
        time.sleep(0.2)
    C.ok("changing the name in Settings is saved", ok, srv.state()["owner"])
    code, v = srv.post("/api/owner-name", {"name": "Claude"})
    C.ok("a seat's name is refused as the owner name", code == 400)
    code, v = srv.post("/api/owner-name", {"name": "x" * 60})
    C.ok("a 60-character name is refused", code == 400)
    code, v = srv.post("/api/owner-name", {"name": "<b>hi</b>"})
    C.ok("a name with tags is refused", code == 400)
    # leave settings
    b.eval("(()=>{const x=document.getElementById('setx');x&&x.click();})()")
    time.sleep(0.4)
    # a question, a seat answer with a DECIDE line, buttons on the page
    srv.post("/api/post", {"author": "Owner", "body": "Which colour?", "request_id": "ui-question-1", "audience": ["Claude"], "mode": "all", "files": []})
    code, out = seat_cli(folder, PORT, ["seat_watch.py", "--as", "Claude", "--timeout-min", "0.5"])
    note = folder.parent / "n.md"
    note.write_text("I would pick one.\n\nDECIDE: Which colour? | Red | Blue\n", encoding="utf-8")
    code, out = seat_cli(folder, PORT, ["roundtable_post.py", "--as", "Claude", "--file", str(note)])
    C.ok("seat posts a DECIDE line", code == 0 and "posted seq" in out, out[:200])
    b.wait("document.querySelectorAll('#log .dec button').length>0", 8)
    n = b.eval("document.querySelectorAll('#log .dec button').length")
    C.ok("choice buttons show under the reply", n and n >= 2, str(n))
    b.shot(str(WORK / "shot-decide-phone.png"))
    # New table keeps the old one
    code, v = srv.post("/api/newtable", {})
    C.ok("New table works", code == 200 and v.get("archived"), str(v)[:120])
    code, v = srv.req("/api/tables")
    C.ok("the old table is listed", code == 200 and len(v["tables"]) == 1 and v["tables"][0]["messages"] >= 2, str(v)[:200])
    code, v2 = srv.req("/api/table?name=" + v["tables"][0]["name"])
    C.ok("the old table can be read, with the owner shown as Owner on the wire", code == 200 and any(m["author"] == "Owner" for m in v2["messages"]))
    st = srv.state()
    C.ok("the new table holds no chat messages (only the start line) and the name stays Ola B", all(m.get("kind") == "system" for m in st["messages"]) and st["owner"] == "Ola B", str([(m["author"], m.get("kind"), m["body"][:60]) for m in st["messages"]]))
    b.reload(settle=1.5)
    C.ok("page after New table shows no old messages", "Which colour" not in b.eval("document.getElementById('log').innerText"))
    b.eval("document.getElementById('gear').click()")
    time.sleep(0.6)
    btn = b.eval("[...document.querySelectorAll('#settings button')].map(x=>x.textContent.trim()).filter(Boolean).join(' | ')")
    print("  settings buttons:", btn)
    C.ok("no JavaScript errors in the whole run", b.eval("JSON.stringify(window.__errs)") == "[]", b.eval("JSON.stringify(window.__errs)"))
finally:
    if b:
        b.close()
    srv.stop()
ok = C.done()
sys.exit(0 if ok else 1)
