"""Test 5: start.cmd and the start messages. Ports 18994 and 18995. Made-up data only.
Python missing and Python too old are SIMULATED (a PATH without Python; a fake python.cmd that fails the version check); a real Python 3.9 is not installed here."""
import sys, os, time, subprocess, shutil
sys.path.insert(0, ".")
from rt_harness import *

C = Checks("start.cmd and start messages")
SYS32 = os.path.join(os.environ.get("SystemRoot", r"C:\Windows"), "System32")


def run_cmd(folder, env, secs=25):
    p = subprocess.Popen(["cmd", "/c", ".\\start.cmd"], cwd=str(folder), env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    return p


def kill_tree(p):
    if p.poll() is None:
        subprocess.run(["taskkill", "/T", "/F", "/PID", str(p.pid)], capture_output=True)
        try:
            p.wait(10)
        except Exception:
            pass


base_env = dict(os.environ, RT_NO_BROWSER="1", PYTHONDONTWRITEBYTECODE="1")
base_env.pop("RT_DATA", None)

# 1. normal start from a path with a space
f1 = fresh_copy("start test")
env = dict(base_env, RT_PORT="18994")
p = run_cmd(f1, env)
srv = Server(f1, 18994)
up = False
try:
    for _ in range(80):
        try:
            srv.get("/api/state")
            up = True
            break
        except Exception:
            time.sleep(0.25)
    C.ok("start.cmd (in a folder with a space) starts the table", up)
    st = srv.state() if up else {}
    C.ok("it made its data folder beside the app", (f1 / "data").is_dir())
    # 2. a second one on the same port
    f2 = fresh_copy("start busy")
    p2 = run_cmd(f2, env)
    try:
        out2, _ = p2.communicate(timeout=30)
    except subprocess.TimeoutExpired:
        kill_tree(p2)
        out2 = "(timed out)"
    C.ok("a second table on the same port says so plainly and names the setting", "already in use" in out2 and "RT_PORT" in out2, out2[-400:])
finally:
    kill_tree(p)

# 3. no Python on PATH (simulated)
f3 = fresh_copy("start nopy")
env3 = dict(base_env, PATH=SYS32 + ";" + os.path.join(SYS32, "Wbem"))
p3 = run_cmd(f3, env3)
try:
    out3, _ = p3.communicate(timeout=30)
except subprocess.TimeoutExpired:
    kill_tree(p3)
    out3 = "(timed out)"
C.ok("no Python: a plain message with the download address", "Python was not found" in out3 and "python.org" in out3, out3[-300:])

# 4. Python too old (simulated with a fake python.cmd that fails only the version check)
f4 = fresh_copy("start oldpy")
fake = f4.parent / "fakebin"
fake.mkdir()
(fake / "python.cmd").write_text('@echo off\r\necho %* | findstr /c:"version_info" >nul && exit /b 1\r\nexit /b 0\r\n')
env4 = dict(base_env, PATH=str(fake) + ";" + SYS32 + ";" + os.path.join(SYS32, "Wbem"))
p4 = run_cmd(f4, env4)
try:
    out4, _ = p4.communicate(timeout=30)
except subprocess.TimeoutExpired:
    kill_tree(p4)
    out4 = "(timed out)"
C.ok("Python older than 3.10 (simulated): a plain message", "older than 3.10" in out4, out4[-300:])

# 5. the server itself, started directly with 'python roundtable_server.py', also reports a busy port
f5 = fresh_copy("start direct")
a = Server(f5, 18995).start()
try:
    f6 = fresh_copy("start direct2")
    r = subprocess.run([sys.executable, "roundtable_server.py"], cwd=str(f6), env=dict(base_env, RT_PORT="18995"), capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=30)
    C.ok("python roundtable_server.py on a busy port: exit code not 0 with a plain message", r.returncode != 0 and "already in use" in (r.stdout + r.stderr), (r.stdout + r.stderr)[-300:])
    r = subprocess.run([sys.executable, "roundtable_server.py"], cwd=str(f5), env=dict(base_env, RT_PORT="18995"), capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=30)
    C.ok("a second start on the same data folder says another table is running", r.returncode != 0 and "already running" in (r.stdout + r.stderr), (r.stdout + r.stderr)[-300:])
finally:
    a.stop()
ok = C.done()
sys.exit(0 if ok else 1)
