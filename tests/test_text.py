"""Gemini's stranger-test catches: one seat on 'all' is not told three answer; emoji and curly quotes print in a plain Windows console."""
from rt_harness import *
import json, sys
def main():
    f = fresh_copy("text"); s = Server(f, 18994).start(); ok = []
    def check(n, c, d=""): ok.append(bool(c)); print(("  PASS  " if c else "  FAIL  ") + n + ("" if c else "  " + str(d)[:300]))
    try:
        s.post("/api/setup", {"name": "Alex", "seats": ["Gemini"]})
        s.post("/api/table-settings", {"window_sec": 0})
        code, v = s.post("/api/post", {"author": "Owner", "files": [], "body": "Quote “this” and smile 😀", "request_id": "text-000001-x", "audience": "all", "mode": "all"})
        check("the question is taken", code == 200, (code, v)); time.sleep(2)
        r = json.loads((s.data / "turn-for-gemini.json").read_text(encoding="utf-8"))["requests"][0]
        snap = Path(r["snapshot"]).read_text(encoding="utf-8")
        check("one seat on All: it is told it is the only one", "you are the only seat in use" in snap and "three seats" not in snap, snap[:300])
        env = dict(s.env); env.pop("PYTHONIOENCODING", None); env["PYTHONUTF8"] = "0"
        p = subprocess.run([sys.executable, "roundtable_post.py", "--as", "Gemini", "--show"], cwd=f, env=env, capture_output=True)
        check("--show prints emoji without PYTHONIOENCODING", p.returncode == 0 and "😀".encode() in p.stdout, p.stderr.decode(errors="replace"))
        p = subprocess.run([sys.executable, "seat_watch.py", "--as", "Gemini", "--timeout-min", "0.2"], cwd=f, env=env, capture_output=True)
        check("the watcher prints the request there too", p.returncode == 0, p.stderr.decode(errors="replace"))
    finally: s.stop()
    print("-- text: %d passed, %d failed" % (sum(ok), len(ok) - sum(ok))); return 0 if all(ok) else 1
if __name__ == "__main__": sys.exit(main())
