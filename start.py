"""Launch independently running tool service and dashboard without shell-specific commands."""
import os, sys, subprocess, time, urllib.request
from pathlib import Path
ROOT=Path(__file__).resolve().parent;os.chdir(ROOT)
env=os.environ.copy()
if (ROOT/".env").exists():
    for raw in (ROOT/".env").read_text(encoding="utf-8").splitlines():
        if raw.strip() and not raw.lstrip().startswith("#") and "=" in raw:
            k,v=raw.split("=",1);env.setdefault(k.strip(),v.strip().strip('"').strip("'"))
# Blank optional secrets use secure defaults.
for k in ["PHARMAGUARD_SESSION_SECRET","PHARMAGUARD_PASSWORD"]:
    if not env.get(k):env.pop(k,None)
if not (ROOT/"frontend/dist/index.html").exists():raise SystemExit("Frontend build missing. Run npm install and npm run build in frontend first.")
tool=subprocess.Popen([sys.executable,"-m","uvicorn","backend.tool_service:app","--host","127.0.0.1","--port","8001"],env=env)
app=None
try:
    for _ in range(60):
        if tool.poll() is not None:raise RuntimeError("Tool service stopped")
        try:
            with urllib.request.urlopen("http://127.0.0.1:8001/health",timeout=1):break
        except Exception:time.sleep(.25)
    else:raise RuntimeError("Tool service unavailable")
    app=subprocess.Popen([sys.executable,"-m","uvicorn","backend.main:app","--host","127.0.0.1","--port","8000"],env=env)
    print("PharmaGuard AI: http://127.0.0.1:8000",flush=True)
    app.wait()
except KeyboardInterrupt:pass
finally:
    for p in (app,tool):
        if p and p.poll() is None:
            p.terminate()
            try:p.wait(timeout=5)
            except subprocess.TimeoutExpired:p.kill()
