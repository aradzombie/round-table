"""A tiny Edge driver over the DevTools port (standard library only), for the round table page checks and screenshots.
Edge is started headless with its own empty profile (so localStorage lives for the whole session, and nothing of your own browser is touched).
Usage: b = Browser(port); b.open(url, 390, 844, dark=False); b.eval("expr"); b.shot("out.png"); b.close()"""
import base64
import json
import os
import shutil
import socket
import struct
import subprocess
import tempfile
import time
import urllib.request

EDGE = next((p for p in (r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", r"C:\Program Files\Microsoft\Edge\Application\msedge.exe") if os.path.exists(p)), "msedge")
WORK = os.path.join(os.path.dirname(os.path.abspath(__file__)), "work")
os.makedirs(WORK, exist_ok=True)


def ws_connect(url):
    host, port, path = "127.0.0.1", int(url.split(":")[2].split("/")[0]), "/" + url.split("/", 3)[3]
    s = socket.create_connection((host, port), timeout=30)
    key = base64.b64encode(os.urandom(16)).decode()
    s.sendall(("GET %s HTTP/1.1\r\nHost: %s:%d\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n" % (path, host, port, key)).encode())
    buf = b""
    while b"\r\n\r\n" not in buf:
        buf += s.recv(1)
    return s


def _send(s, obj):
    data = json.dumps(obj).encode()
    mask = os.urandom(4)
    n = len(data)
    hdr = bytes([0x81]) + (bytes([0x80 | n]) if n < 126 else bytes([0x80 | 126]) + struct.pack(">H", n) if n < 65536 else bytes([0x80 | 127]) + struct.pack(">Q", n))
    s.sendall(hdr + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))


def _recv(s):
    def rd(k):
        b = b""
        while len(b) < k:
            c = s.recv(k - len(b))
            if not c:
                raise EOFError
            b += c
        return b
    msg = b""
    while True:
        h = rd(2)
        n = h[1] & 0x7F
        if n == 126:
            n = struct.unpack(">H", rd(2))[0]
        elif n == 127:
            n = struct.unpack(">Q", rd(8))[0]
        msg += rd(n)
        if h[0] & 0x80:
            return json.loads(msg.decode("utf-8", "replace"))


class Browser:
    def __init__(self, port=9344):
        self.port, self.i, self.prof = port, 0, tempfile.mkdtemp(prefix="rt-cdp-", dir=WORK)
        self.p = subprocess.Popen([EDGE, "--headless=new", "--disable-gpu", "--remote-debugging-port=%d" % port, "--user-data-dir=" + self.prof, "about:blank"],
                                  stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        tabs = None
        for _ in range(80):
            try:
                tabs = json.loads(urllib.request.urlopen("http://127.0.0.1:%d/json" % port, timeout=2).read())
                if any(t["type"] == "page" for t in tabs):
                    break
            except Exception:
                time.sleep(0.3)
        tab = next(t for t in tabs if t["type"] == "page")
        self.s = ws_connect(tab["webSocketDebuggerUrl"])

    def call(self, method, params=None):
        self.i += 1
        _send(self.s, {"id": self.i, "method": method, "params": params or {}})
        while True:
            m = _recv(self.s)
            if m.get("id") == self.i:
                return m

    def emulate(self, w=390, h=844, dark=False):
        self.call("Emulation.setDeviceMetricsOverride", {"width": w, "height": h, "deviceScaleFactor": 2, "mobile": True})
        self.call("Emulation.setTouchEmulationEnabled", {"enabled": True})
        self.call("Emulation.setEmulatedMedia", {"features": [{"name": "prefers-color-scheme", "value": "dark" if dark else "light"}]})

    def open(self, url, w=390, h=844, dark=False):
        self.emulate(w, h, dark)
        self.nav(url)

    def nav(self, url, settle=1.2):
        self.call("Page.navigate", {"url": url})
        self.wait("document.readyState==='complete'", 20)
        time.sleep(settle)

    def reload(self, settle=1.2):
        self.call("Page.reload", {})
        time.sleep(0.3)
        self.wait("document.readyState==='complete'", 20)
        time.sleep(settle)

    def eval(self, expr, await_promise=True):
        r = self.call("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": await_promise})
        res = r.get("result", {})
        if "exceptionDetails" in res:
            raise RuntimeError(json.dumps(res["exceptionDetails"])[:400])
        return res.get("result", {}).get("value")

    def wait(self, expr, secs=15):
        t0 = time.time()
        while time.time() - t0 < secs:
            try:
                if self.eval(expr):
                    return True
            except Exception:
                pass
            time.sleep(0.15)
        return False

    def set_files(self, selector, paths):
        doc = self.call("DOM.getDocument", {"depth": 1})["result"]["root"]["nodeId"]
        node = self.call("DOM.querySelector", {"nodeId": doc, "selector": selector})["result"]["nodeId"]
        self.call("DOM.setFileInputFiles", {"files": [str(p) for p in paths], "nodeId": node})

    def shot(self, out):
        r = self.call("Page.captureScreenshot", {"format": "png"})
        with open(out, "wb") as fh:
            fh.write(base64.b64decode(r["result"]["data"]))

    def close(self):
        try:
            self.p.terminate()
            self.p.wait(10)
        except Exception:
            try:
                self.p.kill()
            except Exception:
                pass
        shutil.rmtree(self.prof, ignore_errors=True)
