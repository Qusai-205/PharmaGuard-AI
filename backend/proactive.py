"""Scheduled analyses, deduplication and connector authentication."""
import hashlib,hmac,json,os,time
from datetime import datetime
from zoneinfo import ZoneInfo
from fastapi import HTTPException

SCHEMA="""
CREATE TABLE IF NOT EXISTS automation_state(id INTEGER PRIMARY KEY, signature TEXT, run_id TEXT, lease_until BIGINT NOT NULL, checked TEXT, error TEXT);
INSERT INTO automation_state VALUES(1,NULL,NULL,0,NULL,NULL) ON CONFLICT(id) DO NOTHING;
CREATE TABLE IF NOT EXISTS connector_keys(purpose TEXT PRIMARY KEY, digest TEXT NOT NULL);
"""
def authorize(conn,purpose,header):
    if not header.startswith("Bearer ") or len(header)>300:raise HTTPException(401,"Connector authentication required")
    value=header[7:]
    if len(value)<32:raise HTTPException(401,"Connector authentication required")
    expected=os.getenv("PHARMAGUARD_"+purpose.upper()+"_KEY","")
    if not expected:
        with conn() as c:
            row=c.execute("SELECT digest FROM connector_keys WHERE purpose=?",(purpose,)).fetchone()
        expected_digest=row["digest"] if row else ""
    else:expected_digest=hashlib.sha256(expected.encode()).hexdigest()
    if not hmac.compare_digest(hashlib.sha256(value.encode()).hexdigest(),expected_digest):
        raise HTTPException(401,"Connector authentication required")

def fingerprint(snapshot,offers,settings,day):
    # Ignore observation timestamps. Include sales and batch availability, quote data and decision settings.
    items=[{k:v for k,v in p.items() if k!="updated"} for p in snapshot["items"]]
    data=[day,sorted(items,key=lambda p:p["sku"]),offers.get("offers",[]),{k:v for k,v in settings.items() if k!="language"}]
    return hashlib.sha256(json.dumps(data,sort_keys=True,default=str).encode()).hexdigest()

def tick(main):
    now=int(time.time()); conn=main.conn
    with conn() as c:
        if c.execute("UPDATE automation_state SET lease_until=? WHERE id=1 AND lease_until<=?",(now+180,now)).rowcount!=1:
            return {"state":"busy"}
        old=dict(c.execute("SELECT * FROM automation_state WHERE id=1").fetchone())
    try:
        day=datetime.now(ZoneInfo("Asia/Amman")).date().isoformat()
        settings=main.settings_data(); snap=main.external("/inventory"); offers=main.external("/suppliers")
        sig=fingerprint(snap,offers,settings,day)
        if old["signature"]==sig:
            with conn() as c:c.execute("UPDATE automation_state SET checked=?,error=NULL WHERE id=1",(main.utc(),))
            return {"state":"unchanged","run_id":old["run_id"]}
        r=main.new_run(main.RunInput(goal="Automatic inventory review",scope="all",budget=settings["budget"],horizon=settings["horizon"],expiry_days=settings["expiry_days"]))
        if r["status"]!="awaiting_approval":raise RuntimeError("Analysis failed")
        from .review import changes
        previous=main.get_run(old["run_id"])["result"] if old["run_id"] else None
        r["result"]["delta"]={"previous":old["run_id"],"changes":changes(previous,r["result"]) if previous else []}
        with conn() as c:
            c.execute("UPDATE runs SET result=? WHERE id=?",(json.dumps(r["result"]),r["id"]))
            if old["run_id"]:
                c.execute("UPDATE runs SET status='superseded' WHERE id=? AND status='awaiting_approval'",(old["run_id"],))
            c.execute("UPDATE automation_state SET signature=?,run_id=?,checked=?,error=NULL WHERE id=1",(sig,r["id"],main.utc()))
        main.event(r["id"],"System","Automatic review","success","Scheduled inventory review · pharmacist approval required")
        return {"state":"created","run_id":r["id"]}
    except Exception as exc:
        with conn() as c:c.execute("UPDATE automation_state SET checked=?,error=? WHERE id=1",(main.utc(),type(exc).__name__))
        raise HTTPException(503,"Automatic analysis failed")
    finally:
        with conn() as c:c.execute("UPDATE automation_state SET lease_until=0 WHERE id=1 AND lease_until=?",(now+180,))

def status(main):
    with main.conn() as c:
        row=dict(c.execute("SELECT checked,error,run_id FROM automation_state WHERE id=1").fetchone())
        r=c.execute("SELECT status,result,created FROM runs WHERE id=?",(row["run_id"],)).fetchone() if row["run_id"] else None
    result=json.loads(r["result"]) if r and r["result"] else {}
    return {**row,"status":r["status"] if r else None,"created":r["created"] if r else None,"risks":len(result.get("findings",[])),"total":result.get("total",0)}
