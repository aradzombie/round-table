"""Test 7: the paperclip choice (Photos / Files) on phones, adding several pictures, the left-out note, and the computer path. Port 18993. Made-up data and made-up pictures only."""
import sys, time, json, shutil
sys.path.insert(0, ".")
from rt_harness import *
from cdp_lib import Browser

C = Checks("attach: photos choice, several pictures, limits")
folder = fresh_copy("attach test")
PORT = 18993
srv = Server(folder, PORT, env={"RT_BURST_SEC": "1"}).start()
b = None
HOOK = "window.__clicks=[];const oc=HTMLInputElement.prototype.click;HTMLInputElement.prototype.click=function(){if(this.type==='file'){__clicks.push([this.id,this.accept]);return}return oc.call(this)};window.__errs=[];addEventListener('error',e=>__errs.push(String(e.message)));"
VIS = "(i)=>{const e=document.getElementById(i);return !!e&&!e.hidden&&getComputedStyle(e).display!=='none'}"
pics = []
for i in range(7):
    p = WORK / ("attach-pic%d.png" % i)
    shutil.copy(folder / "icon-192.png", p)
    pics.append(str(p))
def thumbs(b):
    return b.eval("document.querySelectorAll('#attrow .att').length")
try:
    srv.post("/api/setup", {"name": "Ola", "seats": ["Claude", "GPT"]})
    for W, touch in ((320, True), (360, True), (390, True), (1280, False)):
        t = "%d: " % W
        b = Browser(9351)
        try:
            b.call("Page.enable")
            b.call("Page.addScriptToEvaluateOnNewDocument", {"source": HOOK})
            if touch:
                b.emulate(W, 780)
            else:
                b.call("Emulation.setDeviceMetricsOverride", {"width": W, "height": 800, "deviceScaleFactor": 1, "mobile": False})
                b.call("Emulation.setTouchEmulationEnabled", {"enabled": False})
            b.nav(srv.base + "/", 1.5)
            C.ok(t + "RT.touch matches the device", bool(b.eval("!!RT.touch")) == touch)
            a = json.loads(b.eval("JSON.stringify([filepic.accept,filepic.multiple,filepic.hasAttribute('capture'),filein.multiple])"))
            C.ok(t + "Photos input: pictures only, multiple, no capture", a == ["image/jpeg,image/png,image/webp", True, False, True], a)
            b.eval("(()=>{const x=document.getElementById('box');x.value='keep this draft';x.dispatchEvent(new Event('input',{bubbles:true}))})()")
            if touch:
                b.eval("document.getElementById('attach').click()")
                time.sleep(0.4)
                g = json.loads(b.eval("JSON.stringify((()=>{const m=document.getElementById('attmenu'),a=document.getElementById('attach').getBoundingClientRect(),r=m.getBoundingClientRect();return {vis:!m.hidden&&getComputedStyle(m).display!=='none',rows:[...m.querySelectorAll('button')].map(x=>[x.textContent,Math.round(x.getBoundingClientRect().height)]),above:r.bottom<=a.top+1,inside:r.left>=0&&r.right<=innerWidth&&r.top>=0,focus:document.activeElement.id,exp:document.getElementById('attach').getAttribute('aria-expanded'),role:m.getAttribute('role'),zs:+getComputedStyle(document.getElementById('attscrim')).zIndex,zm:+getComputedStyle(m).zIndex,zt:+getComputedStyle(document.getElementById('toast')).zIndex}})())"))
                C.ok(t + "two rows of 48 px right above the paperclip, on screen", g["vis"] and [r[0] for r in g["rows"]] == ["Photos", "Files"] and all(r[1] >= 48 for r in g["rows"]) and g["above"] and g["inside"], g)
                C.ok(t + "focus on first row, role menu, aria-expanded", g["focus"] == "attpic" and g["role"] == "menu" and g["exp"] == "true", g)
                C.ok(t + "menu and its scrim sit above a toast", g["zm"] > g["zt"] and g["zs"] > g["zt"], g)
                if W == 360:
                    b.shot(str(WORK / "shot-attach-choice-360.png"))
                b.eval("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}))")
                C.ok(t + "arrow down moves to Files", b.eval("document.activeElement.id") == "attfile")
                b.eval("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))")
                time.sleep(0.3)
                C.ok(t + "Escape closes it, focus back on the paperclip", not b.eval("(%s)('attmenu')" % VIS) and b.eval("document.activeElement.id") == "attach")
                b.eval("document.getElementById('attach').click()"); time.sleep(0.3); b.eval("document.getElementById('attscrim').click()"); time.sleep(0.3)
                C.ok(t + "a tap outside closes it", not b.eval("(%s)('attmenu')" % VIS))
                b.eval("document.getElementById('attach').click()"); time.sleep(0.3); b.eval("window.dispatchEvent(new PopStateEvent('popstate'))"); time.sleep(0.3)
                C.ok(t + "Back closes it", not b.eval("(%s)('attmenu')" % VIS))
                b.eval("document.getElementById('attach').click();document.getElementById('attpic').click()")
                time.sleep(0.3)
                b.eval("document.getElementById('attach').click();document.getElementById('attfile').click()")
                time.sleep(0.3)
                c = json.loads(b.eval("JSON.stringify(__clicks)"))
                C.ok(t + "Photos opens the photo input; Files opens the files input without pictures", len(c) == 2 and c[0][0] == "filepic" and c[1][0] == "filein" and "image/" not in c[1][1] and ".pdf" in c[1][1], c)
            else:
                b.eval("document.getElementById('attach').click()")
                time.sleep(0.4)
                c = json.loads(b.eval("JSON.stringify(__clicks)"))
                C.ok(t + "computer: no menu, the normal file window with the full list", not b.eval("(%s)('attmenu')" % VIS) and len(c) == 1 and c[0][0] == "filein" and "image/jpeg" in c[0][1] and ".pdf" in c[0][1], c)
            b.set_files("#filepic", pics[:4])
            time.sleep(1)
            C.ok(t + "four pictures at once give four thumbnails, draft kept", thumbs(b) == 4 and b.eval("document.getElementById('box').value") == "keep this draft")
            b.set_files("#filepic", pics[4:6])
            time.sleep(0.4)
            bt = b.eval("document.getElementById('bantxt').textContent+' | '+document.getElementById('toasttxt').textContent")
            C.ok(t + "picking again adds: fifth kept, sixth left out and named", thumbs(b) == 5 and "At most 5" in bt and "attach-pic5.png" in bt and "attach-pic4.png" not in bt, [thumbs(b), bt])
            b.eval("(()=>{for(const x of [...document.querySelectorAll('#attrow .att button')])x.click()})()")
            time.sleep(0.5)
            b.set_files("#filepic", pics[:7])
            time.sleep(0.4)
            bt = b.eval("document.getElementById('bantxt').textContent+' | '+document.getElementById('toasttxt').textContent")
            C.ok(t + "seven at once: five kept, the two left out are named", thumbs(b) == 5 and "attach-pic5.png, attach-pic6.png" in bt, [thumbs(b), bt])
            b.eval("(()=>{for(const x of [...document.querySelectorAll('#attrow .att button')])x.click()})()")
            time.sleep(0.5)
            if W in (390, 1280):
                b.set_files("#filepic", pics[:4])
                time.sleep(1)
                b.eval("document.getElementById('send').click()")
                ok = False
                for _ in range(40):
                    ms = [m for m in srv.state().get("messages", []) if m.get("body") == "keep this draft"]
                    if ms and len(ms[-1].get("files") or []) == 4:
                        ok = True
                        break
                    time.sleep(0.5)
                C.ok(t + "one message arrived with four files", ok, str(srv.state().get("messages", [])[-1:])[:200])
            C.ok(t + "no JavaScript errors", b.eval("JSON.stringify(window.__errs)") == "[]", b.eval("JSON.stringify(window.__errs)"))
        finally:
            b.close()
finally:
    srv.stop()
ok = C.done()
sys.exit(0 if ok else 1)
