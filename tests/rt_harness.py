"""Helpers for the Round Table tests: copy app\\ to a brand-new folder (with a space in its path), start a server on a test port, talk to it.
Everything is made up: a fresh data folder inside the copy, ports 18990 to 18995 only. Only processes this file starts are stopped, by their own handle."""
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
# In the public repo the app sits at the repo root; in the private work tree it sat in app\
APP = ROOT if (ROOT / "roundtable_server.py").exists() else ROOT / "app"
WORK = HERE / "work"


def fresh_copy(name):
    """A brand-new folder 'work/<name> <stamp>/Round Table copy' (spaces in the path) holding a copy of app\\."""
    base = WORK / ("%s %d" % (name, int(time.time() * 1000) % 10_000_000))
    dest = base / "Round Table copy"
    shutil.copytree(APP, dest, ignore=shutil.ignore_patterns("__pycache__", "data", "tests", ".git"))
    return dest


class Server:
    def __init__(self, folder, port, env=None, data=None):
        self.folder, self.port = Path(folder), port
        self.data = Path(data) if data else self.folder / "data"
        self.env = dict(os.environ, RT_PORT=str(port), RT_NO_BROWSER="1", PYTHONDONTWRITEBYTECODE="1", PYTHONIOENCODING="utf-8")
        self.env.pop("RT_DATA", None)
        if data:
            self.env["RT_DATA"] = str(self.data)
        self.env.update(env or {})
        self.p = None
        self.out = None

    def start(self, wait=15):
        self.out = open(self.folder.parent / ("server-%d.log" % self.port), "ab")
        self.p = subprocess.Popen([sys.executable, "roundtable_server.py"], cwd=str(self.folder), env=self.env, stdout=self.out, stderr=subprocess.STDOUT)
        t0 = time.time()
        while time.time() - t0 < wait:
            if self.p.poll() is not None:
                raise RuntimeError("server exited: %s" % self.log())
            try:
                self.get("/api/state")
                return self
            except Exception:
                time.sleep(0.2)
        raise RuntimeError("server did not come up: %s" % self.log())

    def log(self):
        try:
            self.out.flush()
            return (self.folder.parent / ("server-%d.log" % self.port)).read_text(errors="replace")[-1500:]
        except Exception:
            return ""

    def stop(self):
        if self.p and self.p.poll() is None:
            self.p.terminate()
            try:
                self.p.wait(10)
            except subprocess.TimeoutExpired:
                self.p.kill()
                self.p.wait(10)
        if self.out:
            self.out.close()

    @property
    def base(self):
        return "http://127.0.0.1:%d" % self.port

    def req(self, path, doc=None, headers=None, origin=True, raw=None, ctype="application/json"):
        """Returns (status, parsed json or text). A POST by the page carries an Origin; a seat's does not."""
        h = {"X-RT-Local": "1"}
        data = None
        if raw is not None:
            data = raw
        elif doc is not None:
            data = json.dumps(doc).encode("utf-8")
        if data is not None:
            h["Content-Type"] = ctype
            if origin:
                h["Origin"] = self.base
        h.update(headers or {})
        r = urllib.request.Request(self.base + path, data=data, headers=h, method="POST" if data is not None else "GET")
        try:
            with urllib.request.urlopen(r, timeout=20) as resp:
                body = resp.read().decode("utf-8", "replace")
                code = resp.status
        except urllib.error.HTTPError as e:
            body, code = e.read().decode("utf-8", "replace"), e.code
        try:
            return code, json.loads(body)
        except ValueError:
            return code, body

    def get(self, path, **kw):
        code, v = self.req(path, **kw)
        if code != 200:
            raise RuntimeError("%s -> %s %s" % (path, code, str(v)[:200]))
        return v

    def post(self, path, doc, **kw):
        return self.req(path, doc, **kw)

    def state(self):
        return self.get("/api/state")

    def token(self, seat):
        return (self.data / ("%s-token.txt" % seat.lower())).read_text(encoding="ascii").strip()


def seat_cli(folder, port, args, data=None, input_text=None, timeout=60):
    """Run the real roundtable_post.py / seat_watch.py of the copy. Returns (exit code, output)."""
    env = dict(os.environ, RT_PORT=str(port), PYTHONDONTWRITEBYTECODE="1", PYTHONIOENCODING="utf-8")
    env.pop("RT_DATA", None)
    if data:
        env["RT_DATA"] = str(data)
    r = subprocess.run([sys.executable] + list(args), cwd=str(folder), env=env, capture_output=True, text=True, encoding="utf-8", timeout=timeout)
    return r.returncode, (r.stdout + r.stderr)


class Checks:
    def __init__(self, title):
        self.title, self.n_pass, self.n_fail, self.fails = title, 0, 0, []
        print("== " + title)

    def ok(self, name, cond, detail=""):
        if cond:
            self.n_pass += 1
            print("  PASS  " + name)
        else:
            self.n_fail += 1
            self.fails.append(name)
            print("  FAIL  %s  %s" % (name, detail))

    def done(self):
        print("-- %s: %d passed, %d failed" % (self.title, self.n_pass, self.n_fail))
        return self.n_fail == 0
