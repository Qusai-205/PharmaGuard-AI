"""Vercel entry point: one serverless function serves /api/*.

The tool service runs in-process (PHARMAGUARD_TOOL_URL=inprocess) because a serverless
function has no second port; calls still go through the tool API's routes, key check and
validation. Persistence needs DATABASE_URL (Supabase/Postgres): /tmp SQLite is per-instance
and is wiped on cold starts."""
import hashlib, os, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.setdefault("PHARMAGUARD_TOOL_URL", "inprocess")
os.environ.setdefault("PHARMAGUARD_DATA_DIR", "/tmp/pharmaguard")
os.environ.setdefault("LLM_RUN_BUDGET", "90")  # stay under the function's maxDuration
if not os.environ.get("PHARMAGUARD_SESSION_SECRET") and os.environ.get("PHARMAGUARD_MODE", "demo") == "demo":
    # Instances must share a signing secret; demo mode has no password, so a derived one is enough.
    seed = os.environ.get("PHARMAGUARD_TOOL_KEY", "local-demo-tool") + os.environ.get("VERCEL_PROJECT_ID", "")
    os.environ["PHARMAGUARD_SESSION_SECRET"] = hashlib.sha256(seed.encode()).hexdigest()

from backend.main import app  # noqa: E402
