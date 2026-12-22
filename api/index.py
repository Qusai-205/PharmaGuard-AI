"""Temporary, per-visitor demo for Vercel. The local launcher still uses two HTTP services."""
import os, re, tempfile, secrets, contextvars, threading
from pathlib import Path
from fastapi.responses import JSONResponse
from fastapi import HTTPException
os.environ["PHARMAGUARD_DATA_DIR"]=tempfile.mkdtemp(prefix="pg-demo-")
os.environ["PHARMAGUARD_MODE"]="demo"
os.environ["PHARMAGUARD_SESSION_SECRET"]=secrets.token_hex(32)
os.environ["LLM_API_KEY"]=""
from backend import main, agents, tool_service as svc
app=main.app
root=Path(os.environ["PHARMAGUARD_DATA_DIR"])
workspace=contextvars.ContextVar("workspace",default=root)
class LocalDB:
    def __init__(self,name):self.name=name
    def __fspath__(self):return str(workspace.get()/self.name)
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
        if path=="/inventory/import":return svc.import_inventory(svc.ImportPayload(**data))
        if path=="/inventory":return svc.inventory()
        if path=="/suppliers":return svc.suppliers()
        if path=="/orders":return svc.create_order(svc.OrderPayload(**data)) if method=="POST" else svc.list_orders()
        if path=="/suppliers/offer":return svc.save_offer(svc.OfferInput(**data))
        raise agents.ToolError("Unavailable in hosted demo")
    except HTTPException as e:raise agents.ToolError(str(e.detail)) from e
main.tool=agents.tool=local_call
