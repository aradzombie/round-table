"""Runs every test file, prints each one's result and a grand total, and keeps the screenshots in tests\\shots. Usage: python run_all.py"""
import re, shutil, subprocess, sys, os
from pathlib import Path
HERE = Path(__file__).resolve().parent
env = dict(os.environ, PYTHONIOENCODING="utf-8", PYTHONDONTWRITEBYTECODE="1")
tot_p = tot_f = 0
bad = []
for name in ("test_flow.py", "test_fast.py", "test_offpc.py", "test_page_ui.py", "test_attach.py", "test_start.py", "test_text.py", "test_keep_unknown_authors.py"):
    r = subprocess.run([sys.executable, name], cwd=str(HERE), env=env, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=400)
    out = r.stdout + r.stderr
    print(out)
    m = re.search(r"-- .*?: (\d+) passed, (\d+) failed", out)
    if not m:
        print("!! %s did not finish (exit %s)" % (name, r.returncode))
        bad.append(name)
        continue
    tot_p += int(m.group(1))
    tot_f += int(m.group(2))
    if int(m.group(2)):
        bad.append(name)
(HERE / "shots").mkdir(exist_ok=True)
for f in ("shot-first-start.png", "shot-chat-phone.png", "shot-settings-phone.png", "shot-decide-phone.png"):
    if (HERE / "work" / f).exists():
        shutil.copy2(HERE / "work" / f, HERE / "shots" / f)
print("TOTAL: %d passed, %d failed%s" % (tot_p, tot_f, ("; problem files: " + ", ".join(bad)) if bad else ""))
sys.exit(1 if (tot_f or bad) else 0)
