"""Vercel entry point (one serverless function serves /api/*). The local launcher still uses two HTTP services.

Two hosted modes:
- DATABASE_URL set (Supabase/Postgres): one shared, persistent workspace.
- No DATABASE_URL: temporary per-visitor SQLite demo in /tmp (data disappears on cold start).
Vercel deployments use request-scoped AI Gateway credentials by default."""
import os, re, tempfile, secrets, contextvars, threading, hashlib
from pathlib import Path
from fastapi.responses import JSONResponse
from fastapi import HTTPException
from backend import db
# Verify connectivity before loading modules that initialize the schema.
# This entry point is a public demo. Never imply that failed writes reached Supabase.
if db.IS_PG:
    import psycopg
    try:
        with psycopg.connect(db.DATABASE_URL,connect_timeout=7,prepare_threshold=None) as check:
            check.execute("SELECT 1")
    except Exception as exc:
        reason="authentication" if "password authentication" in str(exc).lower() else "connection"
        db.log.error("Postgres %s failed (%s). Demo storage is temporary.",reason,type(exc).__name__)
        db.DB_ERROR=reason
        db.IS_PG=False
PERSISTENT=db.IS_PG
os.environ["PHARMAGUARD_DATA_DIR"]=tempfile.mkdtemp(prefix="pg-demo-")
os.environ["PHARMAGUARD_MODE"]="demo"
os.environ.setdefault("LLM_RUN_BUDGET","90")  # stay under the function's maxDuration
if PERSISTENT:
    # All instances must verify the same session tokens.
    if not os.environ.get("PHARMAGUARD_SESSION_SECRET"):
        seed="pharmaguard-session-v1:"+db.DATABASE_URL
        os.environ["PHARMAGUARD_SESSION_SECRET"]=hashlib.sha256(seed.encode()).hexdigest()
else:
    os.environ["PHARMAGUARD_SESSION_SECRET"]=secrets.token_hex(32)
from backend import main, agents, tool_service as svc
app=main.app
root=Path(os.environ["PHARMAGUARD_DATA_DIR"])
workspace=contextvars.ContextVar("workspace",default=root)
class LocalDB:
    def __init__(self,name):self.name=name
    def __fspath__(self):return str(workspace.get()/self.name)
if not PERSISTENT:
    main.DB=LocalDB("app.sqlite")
    svc.DB=LocalDB("tool_data.sqlite")
lock=threading.Lock()
def start_session():
    with lock:
        if len(list(root.glob('visitor-*')))>=160:
            for d in sorted(root.glob("visitor-*"),key=lambda p:p.stat().st_mtime)[:10]:
                import shutil
                shutil.rmtree(d,ignore_errors=True)
        main.initialize();svc.initialize()
@app.middleware("http")
async def isolate(request,call_next):
    path=request.url.path
    if os.getenv("VERCEL")=="1":
        agents._oidc.set(request.headers.get("x-vercel-oidc-token",""))
    if PERSISTENT:return await call_next(request)  # shared database: normal auth, no per-visitor folders
    if path=="/api/health":return JSONResponse({**main.health(),"temporary":True})
    if path=="/api/login":
        try:response=main.login(main.Login.model_validate(await request.json()))
        except HTTPException:return JSONResponse({"detail":"Invalid password"},401)
        except ValueError:return JSONResponse({"detail":"Invalid login"},400)
        folder=root/("visitor-"+response["token"].split(".")[1])
        folder.mkdir()
        workspace.set(folder)
        start_session()
        response["overview"]=main.overview()
        return JSONResponse(response,headers={"Cache-Control":"no-store"})
    if path.startswith("/api/"):
        auth=request.headers.get("authorization","")
        try:main.auth(auth)
        except HTTPException:return JSONResponse({"detail":"Session expired. Re-enter the demo."},401)
        nonce=auth.split(".")[1]
        if not re.fullmatch("[0-9a-f]{24}",nonce):return JSONResponse({},401)
        folder=root/("visitor-"+nonce)
        if not folder.is_dir():return JSONResponse({},401)
        workspace.set(folder)

    return await call_next(request)
def local_call(path,method="GET",data=None):
    try:
        if path=="/suppliers/import":return svc.save_offers(svc.OfferBatch(**data))
        if path=="/inventory/remove":return svc.remove_batches(svc.BatchRemoval(**data))
        if path=="/inventory/sync":return svc.sync_inventory(svc.SyncPayload(**data))
        if path=="/inventory/sync/status":return svc.sync_status()
        if path=="/inventory/history":return svc.add_sales(svc.ImportPayload(**data))
        if path=="/inventory/import":return svc.import_inventory(svc.ImportPayload(**data))
        if path=="/inventory":return svc.inventory()
        if path=="/suppliers":return svc.suppliers()
        if path=="/orders":return svc.create_order(svc.OrderPayload(**data)) if method=="POST" else svc.list_orders()
        if path=="/suppliers/offer":return svc.save_offer(svc.OfferInput(**data))
        raise agents.ToolError("Unavailable in hosted demo")
    except HTTPException as e:raise agents.ToolError(str(e.detail),e.status_code) from e
main.tool=agents.tool=local_call
