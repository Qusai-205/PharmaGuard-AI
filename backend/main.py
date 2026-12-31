"""PharmaGuard AI application API; serves compiled React SPA."""
import zipfile
import csv, io, json, os, secrets, uuid, base64, hmac, hashlib, time
from datetime import date, datetime
from pathlib import Path
from typing import Literal
from fastapi import FastAPI, Depends, Header, HTTPException, Response
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from . import claim_mail
from .agents import backtest, tool, ToolError, inventory_analysis, run_agents, utc, quote, llm_status
from . import db, proactive, weekly

ROOT=Path(__file__).resolve().parents[1]
DATA=Path(os.getenv("PHARMAGUARD_DATA_DIR",ROOT/"data"));DATA.mkdir(exist_ok=True,parents=True)
DB=DATA/"app.sqlite"
MODE=os.getenv("PHARMAGUARD_MODE","demo")
PASSWORD=os.getenv("PHARMAGUARD_PASSWORD","")
SECRET=os.getenv("PHARMAGUARD_SESSION_SECRET") or secrets.token_hex(32)
if MODE!="demo" and (not PASSWORD or not os.getenv("PHARMAGUARD_SESSION_SECRET")):raise RuntimeError("Configure password and session secret for private deployments")
app=FastAPI(title="PharmaGuard AI",version="0.1.0")
def conn():return db.connect(DB)  # SQLite file, or Postgres when DATABASE_URL is set
SCHEMA="""
CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY,created TEXT,goal TEXT,scope TEXT,status TEXT,result TEXT,receipt TEXT,decision TEXT);
CREATE TABLE IF NOT EXISTS events(id {serial},run_id TEXT,created TEXT,agent TEXT,action TEXT,status TEXT,detail TEXT);
CREATE TABLE IF NOT EXISTS imports(id {serial}, created TEXT, filename TEXT, rows INTEGER, products INTEGER);
CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY CHECK(id=1),budget {real},horizon INTEGER,expiry_days INTEGER,language TEXT);
CREATE INDEX IF NOT EXISTS idx_events_run ON events(run_id);
INSERT INTO settings VALUES(1,200,14,90,'en') ON CONFLICT(id) DO NOTHING;
"""
def initialize():
    with conn() as c:c.script(SCHEMA.format(serial="INTEGER PRIMARY KEY AUTOINCREMENT",real="REAL")+proactive.SCHEMA,SCHEMA.format(serial="BIGSERIAL PRIMARY KEY",real="DOUBLE PRECISION")+proactive.SCHEMA+"""
ALTER TABLE automation_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE connector_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE events ENABLE ROW LEVEL SECURITY;
ALTER TABLE imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE settings ENABLE ROW LEVEL SECURITY;""")
initialize()

def encode_session():
    value=f"{int(time.time())+12*3600}.{secrets.token_hex(12)}"
    return value+"."+hmac.new(SECRET.encode(),value.encode(),hashlib.sha256).hexdigest()
def auth(authorization:str=Header(default="")):
    try:
        token=authorization.removeprefix("Bearer ");expiration,nonce,signature=token.split(".");value=f"{expiration}.{nonce}"
        if int(expiration)<time.time() or not hmac.compare_digest(signature,hmac.new(SECRET.encode(),value.encode(),hashlib.sha256).hexdigest()):raise ValueError
        return "demo pharmacist" if MODE=="demo" else "pharmacist"
    except (ValueError,TypeError):raise HTTPException(401,"Please sign in")
@app.middleware("http")
async def area_context(request,call_next):
    token=weekly.area.set(weekly.location(request.headers.get('x-pg-area')))
    try:return await call_next(request)
    finally:weekly.area.reset(token)

@app.get('/api/week',dependencies=[Depends(auth)])
def weekly_conditions():
    return weekly.read(weekly.area.get() or ('JO',None,None))[0]

@app.get('/api/places',dependencies=[Depends(auth)])
def lookup(q:str,lang:Literal['ar','en']='ar'):
    if not 2<=len(q)<=80:raise HTTPException(422,'Invalid search')
    try:return weekly.search(q,lang)
    except Exception:raise HTTPException(503,'Location service unavailable')

class Login(BaseModel):password:str=""
@app.get("/api/health")
def health():return {"generative":Path(__file__).with_name("qwen-linux").is_file() and __import__("platform").system()=="Linux" and __import__("platform").machine()=="x86_64","mail":claim_mail.settings(),"status":"ok","mode":MODE,"password_required":bool(PASSWORD),"llm_configured":llm_status()["configured"],"llm":llm_status(),"database":db.describe()}
@app.post("/api/login")
def login(payload:Login):
    if PASSWORD and not hmac.compare_digest(PASSWORD,payload.password):raise HTTPException(401,"Invalid password")
    return {"token":encode_session(),"mode":MODE}
def external(path,method="GET",data=None):
    try:return tool(path,method,data)
    except ToolError as e:raise HTTPException(e.status if e.status in (400,409,422) else 502,str(e)) from e

def settings_data():
    with conn() as c:return dict(c.execute("SELECT budget,horizon,expiry_days,language FROM settings WHERE id=1").fetchone())
def get_run(rid):
    with conn() as c:
        row=c.execute("SELECT * FROM runs WHERE id=?",(rid,)).fetchone()
        if not row:raise HTTPException(404,"Run not found")
        result=dict(row)
        for k in ["result","receipt","decision"]:result[k]=json.loads(result[k]) if result[k] else None
        result["events"]=[dict(e) for e in c.execute("SELECT * FROM events WHERE run_id=? ORDER BY id",(rid,))]
        return result
def event(run_id,agent,action,status,detail):
    with conn() as c:c.execute("INSERT INTO events(run_id,created,agent,action,status,detail) VALUES(?,?,?,?,?,?)",(run_id,utc(),agent,action,status,detail))
@app.get("/api/overview",dependencies=[Depends(auth)])
def overview():
    snapshot=external("/inventory");s=settings_data()
    items=inventory_analysis(snapshot,s["horizon"],s["expiry_days"])
    with conn() as c:
        runs=[dict(r) for r in c.execute("SELECT id,created,goal,status FROM runs ORDER BY created DESC LIMIT 30")]
    orders=external("/orders")["orders"]
    return {"backtest":backtest(items),"items":items,"local_day":snapshot.get("local_day",date.today().isoformat()),"as_of":snapshot["as_of"],"demo":snapshot["demo"],"settings":s,"runs":runs,"orders":orders,"metrics":{"products":len(items),"stock_risk":sum("stock" in p["risks"] for p in items),"expiry":sum("expiry" in p["risks"] for p in items),"stagnant":sum(p["stagnant"] for p in items),"stock_value":round(sum(p["available"]*p["cost"] for p in items),2),"expiry_value":round(sum((p["expiry_qty"]+p["expired"])*p["cost"] for p in items),2),"pending_runs":sum(r["status"]=="awaiting_approval" for r in runs)}}
@app.get("/api/suppliers",dependencies=[Depends(auth)])
def supplier_list():return external("/suppliers")
@app.get("/api/runs",dependencies=[Depends(auth)])
def list_runs():
    with conn() as c:return [dict(r) for r in c.execute("SELECT id,created,goal,scope,status FROM runs ORDER BY created DESC LIMIT 100")]
@app.get("/api/runs/{rid}",dependencies=[Depends(auth)])
def read_run(rid:str):return get_run(rid)
@app.post("/api/runs/{rid}/explain",dependencies=[Depends(auth)])
def explain_run(rid:str,lang:Literal["ar","en"]="ar"):
    from . import generative as gen
    import time, subprocess
    data=get_run(rid)["result"]
    if not data or not data.get("findings"):raise HTTPException(409,"No findings")
    risk,n,gap=gen.facts(data)
    if not n:raise HTTPException(409,"No matching risk")
    start=time.monotonic()
    try:
        text=gen.generate(risk,n,gap,lang)
    except BlockingIOError:
        raise HTTPException(429,"Busy")
    except Exception as exc:
        reason=type(exc).__name__
        if isinstance(exc,subprocess.CalledProcessError):reason+=str(exc.returncode)
        raise HTTPException(503,"Qwen / "+reason)
    return {"model":gen.MODEL,"text":text,"risk":risk,"count":n,"ms":round((time.monotonic()-start)*1000)}

class RunInput(BaseModel):
    goal:str=Field(min_length=3,max_length=500)
    scope:Literal["all","stock","expiry","stagnant","auto"]="auto"
    budget:float=Field(default=200,ge=0,le=100000)
    horizon:int=Field(default=14,ge=1,le=90)
    expiry_days:int=Field(default=90,ge=1,le=365)
@app.post("/api/runs",dependencies=[Depends(auth)])
def new_run(payload:RunInput):
    rid="RUN-"+uuid.uuid4().hex[:10].upper()
    with conn() as c:
        if db.IS_PG and MODE=="demo" and os.getenv("VERCEL")=="1" and llm_status()["configured"]:
            c.execute("SELECT pg_advisory_xact_lock(7438123)")
            count=c.execute("SELECT count(*) FROM runs WHERE created::timestamptz > now() - interval '1 hour'").fetchone()[0]
            if count>=12:raise HTTPException(429,"Demo limit: 12 runs per hour · حدّ التجربة ١٢ تحليلاً بالساعة")
        c.execute("INSERT INTO runs VALUES(?,?,?,?,?,?,?,?)",(rid,utc(),payload.goal,payload.scope,"running",None,None,None))
    try:
        result=run_agents(payload.goal,payload.scope,payload.horizon,payload.expiry_days,payload.budget,lambda a,b,s,d:event(rid,a,b,s,d))
        with conn() as c:c.execute("UPDATE runs SET status=?,result=? WHERE id=?",("awaiting_approval",json.dumps(result),rid))
    except Exception as e:
        event(rid,"System","Run interrupted","error",str(e) if isinstance(e,(ToolError,ValueError)) else f"Unexpected error ({type(e).__name__})")
        with conn() as c:c.execute("UPDATE runs SET status='failed' WHERE id=?",(rid,))
    return get_run(rid)
class Decision(BaseModel):
    action:Literal["approve","reject"]
    quantities:dict[str,int]|None=None
    note:str=Field(default="",max_length=300)
@app.post("/api/runs/{rid}/decision",dependencies=[Depends(auth)])
def decide(rid:str,payload:Decision):
    r=get_run(rid)
    if r["status"]!="awaiting_approval":raise HTTPException(409,"Run is not awaiting approval")
    if payload.action=="approve" and r["goal"]=="Automatic inventory review":
        with conn() as c:
            auto=dict(c.execute("SELECT run_id,signature FROM automation_state WHERE id=1").fetchone())
        from zoneinfo import ZoneInfo
        day=datetime.now(ZoneInfo("Asia/Amman")).date().isoformat()
        if auto["run_id"]!=rid or auto["signature"]!=proactive.fingerprint(external("/inventory"),external("/suppliers"),settings_data(),day):
            raise HTTPException(409,"Inventory changed; wait for the next automatic review")
    result=r["result"]; lines=[]
    if payload.action=="approve":
        batches={p["sku"]:[[b["id"],b["quantity"],b["expiry"]] for b in p.get("batches",[])] for p in result["findings"] if "batches" in p}
        quantities=payload.quantities or {}
        valid_skus={l["sku"] for l in result["lines"]}
        if set(quantities)-valid_skus:raise HTTPException(422,"Unknown product in edited order")
        for l in result["lines"]:
            q=quantities.get(l["sku"],l["quantity"])
            if q==0:continue
            if q<l["min_order"] or q>l["stock"]:raise HTTPException(422,f"Invalid quantity for {l['sku']}")
            bonus,cost=quote(l,q)
            if q+bonus>l["stock"]:raise HTTPException(422,"Quantity plus bonus exceeds quoted stock")
            lines.append({**l,**({"expected_batches":batches[l["sku"]]} if l["sku"] in batches else {}),"quantity":q,"bonus":bonus,"cost":cost})
        total=round(sum(l["cost"] for l in lines),2)
        if total>result["budget"]:raise HTTPException(422,"Edited order exceeds budget")
        # Claim decision before any external effect; concurrent approval cannot create two orders.
        with conn() as c:
            if c.execute("UPDATE runs SET status='executing' WHERE id=? AND status='awaiting_approval'",(rid,)).rowcount!=1:raise HTTPException(409,"Decision already processed")
        event(rid,"Pharmacist","Approve plan","success",payload.note or "Approved after review")
        try:
            # Independent tool service persists a real order record. No supplier money or order sent.
            receipt=tool("/orders","POST",{"request_id":rid,"lines":lines}) if lines else {"id":"REVIEW-"+rid,"status":"reviewed","created":utc()}
            if lines:
                # Verify side effect independently through read-back from tool service.
                orders=tool("/orders")["orders"]
                verified=next((o for o in orders if o["id"]==receipt["id"]),None)
                if not verified:raise ToolError("Order write could not be verified")
                receipt["verified"]=True
            else:receipt["verified"]=False
            receipt["total"]=total;receipt["lines"]=lines
            with conn() as c:c.execute("UPDATE runs SET status=?,receipt=?,decision=? WHERE id=?",("approved",json.dumps(receipt),json.dumps(payload.model_dump()),rid))
            event(rid,"Procurement Agent","Record purchase order" if lines else "Record review","success",receipt["id"]+(" · verified by supplier service read-back" if lines else " · no external purchase order generated"))
        except ToolError as e:
            # Side effect may have occurred; retry must use the same request ID.
            with conn() as c:c.execute("UPDATE runs SET status='awaiting_approval' WHERE id=?",(rid,))
            event(rid,"System","External action not confirmed","error",str(e));raise HTTPException(502,"Unable to verify action. Check order list before retrying; request ID is idempotent.")
    else:
        with conn() as c:
            if c.execute("UPDATE runs SET status='rejected',decision=? WHERE id=? AND status='awaiting_approval'",(json.dumps(payload.model_dump()),rid)).rowcount!=1:raise HTTPException(409,"Decision already processed")
        event(rid,"Pharmacist","Reject plan","success",payload.note or "Rejected; no external action taken.")
    return get_run(rid)
@app.get("/api/runs/{rid}/export",dependencies=[Depends(auth)])
def export_order(rid:str):
    r=get_run(rid)
    if r["status"]!="approved" or not r["receipt"]:raise HTTPException(409,"Approve before export")
    out=io.StringIO();writer=csv.writer(out);writer.writerow(["order_id","sku","supplier","quantity","bonus","price_jod","total_jod"])
    for l in r["receipt"]["lines"]:writer.writerow([r["receipt"]["id"],l["sku"],l["supplier"],l["quantity"],l["bonus"],l["price"],l["cost"]])
    return Response(out.getvalue(),media_type="text/csv",headers={"Content-Disposition":f'attachment; filename="{rid}.csv"'})
def require_private():
    if db.IS_PG and not PASSWORD:raise HTTPException(403,"Shared database requires password protection")

class Removal(BaseModel):
    ids:list[str]=Field(min_length=1,max_length=500)
@app.post("/api/batches/remove",dependencies=[Depends(auth)])
def remove_batches(payload:Removal):
    require_private()
    return external("/inventory/remove","POST",payload.model_dump())

class FileImport(BaseModel):
    mode:Literal["update","replace","offers"]="update"
    filename:str=Field(max_length=200)
    content:str=Field(max_length=14000000)
@app.post("/api/import",dependencies=[Depends(auth)])
def import_file(payload:FileImport):
    try:
        content=base64.b64decode(payload.content,validate=True)
        if len(content)>2_000_000:raise ValueError("Maximum 2 MB")
        if payload.filename.lower().endswith(".csv"):
            reader=csv.DictReader(io.StringIO(content.decode("utf-8-sig")))
            if len(set(reader.fieldnames or []))!=len(reader.fieldnames or []):raise ValueError("Duplicate columns")
            rows=list(reader)
        elif payload.filename.lower().endswith(".xlsx"):
            with zipfile.ZipFile(io.BytesIO(content)) as archive:
                if sum(f.file_size for f in archive.infolist())>8000000:raise ValueError("Workbook too large")
            from openpyxl import load_workbook
            wb=load_workbook(io.BytesIO(content),read_only=True,data_only=False);it=wb.active.iter_rows(max_col=10,max_row=10002,values_only=True);header=next(it)
            if wb.active.max_column and wb.active.max_column>10 or len(set(k for k in header if k is not None))!=sum(k is not None for k in header):raise ValueError("Unexpected or duplicate columns")
            rows=[{k:(v.isoformat() if isinstance(v,(date,datetime)) else v) for k,v in zip(header,r) if k is not None} for r in it if any(x is not None for x in r)];wb.close()
        else:raise ValueError("Use .csv or .xlsx")
        if payload.mode=="offers":
            if not rows or len(rows)>500:raise ValueError("Expected 1–500 offers")
            fields=set(OfferInput.model_fields)
            if any(set(r)!=fields for r in rows):raise ValueError("Use the supplier template")
            from pydantic import ValidationError
            parsed=[]
            for n,r in enumerate(rows,2):
                try:parsed.append(OfferInput.model_validate(r).model_dump())
                except ValidationError as e:raise ValueError(f"Row {n}: invalid {e.errors()[0]['loc'][0]}") from e
            output=external("/suppliers/import","POST",{"rows":parsed})
        elif rows and set(rows[0])=={'sku','day','units','min_available','available'}:
            if len(rows)>10000:raise ValueError("Maximum 10000 history rows")
            output=external("/inventory/history","POST",{"rows":rows})
        else:
            if not rows or len(rows)>500:raise ValueError("Expected 1-500 rows")
            if set(rows[0])-set("sku name category cost minimum batch_id quantity expiry daily_sales".split()):raise ValueError("Use the provided template")
            if payload.mode=="replace":require_private()
            output=external("/inventory/import","POST",{"rows":rows,"replace":payload.mode=="replace"})
        with conn() as c:c.execute("INSERT INTO imports(created,filename,rows,products) VALUES(?,?,?,?)",(utc(),payload.filename,output["rows"],output["products"]))
        return output
    except (ValueError,UnicodeError,StopIteration,zipfile.BadZipFile,KeyError,TypeError,IndexError,SyntaxError) as e:raise HTTPException(422,str(e)) from e
@app.get("/api/template",dependencies=[Depends(auth)])
def sample_template():
    return Response("sku,name,category,cost,minimum,batch_id,quantity,expiry,daily_sales\n\n",media_type="text/csv",headers={"Content-Disposition":'attachment; filename="inventory_template.csv"'})
class Settings(BaseModel):
    budget:float=Field(ge=0,le=100000)
    horizon:int=Field(ge=1,le=90)
    expiry_days:int=Field(ge=1,le=365)
    language:Literal["en","ar"]="en"
@app.put("/api/settings",dependencies=[Depends(auth)])
def save_settings(payload:Settings):
    with conn() as c:c.execute("UPDATE settings SET budget=?,horizon=?,expiry_days=?,language=? WHERE id=1",(payload.budget,payload.horizon,payload.expiry_days,payload.language))
    return settings_data()
@app.get("/api/imports",dependencies=[Depends(auth)])
def imports_history():
    with conn() as c:return [dict(r) for r in c.execute("SELECT * FROM imports ORDER BY id DESC LIMIT 100")]

class OfferInput(BaseModel):
    sku:str=Field(min_length=1,max_length=150)
    supplier_id:str=Field(min_length=1,max_length=60)
    supplier:str=Field(min_length=1,max_length=150)
    lead_days:int=Field(ge=0,le=90)
    price:float=Field(ge=.01,le=100000)
    stock:int=Field(ge=0,le=100000)
    min_order:int=Field(ge=1,le=100000)
    bonus_every:int=Field(default=0,ge=0,le=100000)
    bonus_units:int=Field(default=0,ge=0,le=100000)
@app.put("/api/suppliers/offer",dependencies=[Depends(auth)])
def save_supplier_offer(payload:OfferInput):
    return external("/suppliers/offer","PUT",payload.model_dump())
@app.post("/api/receipts/{ref}",dependencies=[Depends(auth)])
def send_receipt(ref:str,payload:claim_mail.Approval):
    try:return claim_mail.dispatch(DATA,ref,payload)
    except HTTPException:raise
    except Exception:raise HTTPException(503,"status_unknown")
@app.get("/api/receipts/{ref}",dependencies=[Depends(auth)])
def receipt_history(ref:str):
    try:return claim_mail.history(DATA,ref)
    except Exception:raise HTTPException(503,"history_unavailable")
@app.get("/api/automation",dependencies=[Depends(auth)])
def automation_status():return proactive.status(__import__(__name__,fromlist=[""]))

@app.post("/api/automation/tick")
def automation_tick(authorization:str=Header(default="")):
    proactive.authorize(conn,"cron",authorization)
    return proactive.tick(__import__(__name__,fromlist=[""]))

class SyncInput(BaseModel):
    sync_id:str=Field(pattern=r"^[a-zA-Z0-9_-]{8,80}$")
    captured_at:datetime
    rows:list[dict]=Field(min_length=1,max_length=500)

@app.post("/api/integrations/pos/sync")
def pos_sync(payload:SyncInput,authorization:str=Header(default="")):
    proactive.authorize(conn,"pos",authorization)
    from datetime import timezone
    from zoneinfo import ZoneInfo
    if payload.captured_at.tzinfo is None:raise HTTPException(422,"Timezone required")
    stamp=payload.captured_at.astimezone(timezone.utc)
    now=datetime.now(timezone.utc)
    if abs((stamp-now).total_seconds())>900 or stamp.astimezone(ZoneInfo("Asia/Amman")).date()!=now.astimezone(ZoneInfo("Asia/Amman")).date():
        raise HTTPException(422,"Only current snapshots (within 15 minutes) accepted")
    allowed=set("sku name category cost minimum batch_id quantity expiry daily_sales".split())
    if any(set(row)-allowed for row in payload.rows):raise HTTPException(422,"Unknown field; inventory only")
    out=external("/inventory/sync","POST",{"rows":payload.rows,"sync_id":payload.sync_id,"captured_at":stamp.isoformat()})
    return out

@app.get("/api/integrations/pos/status",dependencies=[Depends(auth)])
def pos_status():return external("/inventory/sync/status")

dist=ROOT/"frontend"/"dist"
if dist.exists():app.mount("/",StaticFiles(directory=dist,html=True),name="frontend")
