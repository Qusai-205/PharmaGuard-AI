"""Independent pharmacy inventory & supplier tool API, backed by persistent SQLite."""
import json, os, uuid, math, hmac
from datetime import date, timedelta, datetime, timezone
from pathlib import Path
from typing import Literal
from fastapi import FastAPI, HTTPException, Header, Depends
from pydantic import BaseModel, Field
from . import db

BASE=Path(os.environ.get("PHARMAGUARD_DATA_DIR", Path(__file__).resolve().parents[1]/"data"))
BASE.mkdir(parents=True,exist_ok=True)
DB=BASE/"tool_data.sqlite"
KEY=os.environ.get("PHARMAGUARD_TOOL_KEY","local-demo-tool")
MODE=os.environ.get("PHARMAGUARD_MODE","demo")
if MODE!="demo" and KEY=="local-demo-tool": raise RuntimeError("Configure PHARMAGUARD_TOOL_KEY")
app=FastAPI(title="PharmaGuard External Pharmacy Tools")

def connect():return db.connect(DB,foreign_keys=True)  # SQLite file, or Postgres when DATABASE_URL is set

from zoneinfo import ZoneInfo
def local_day():return datetime.now(ZoneInfo("Asia/Amman")).date().isoformat()
def snapshot(c):
    if c.pg:return  # Supabase captures committed batch changes and runs at local midnight.
    today=local_day()
    c.execute("""INSERT INTO daily_stock(sku,day,available,min_available)
        SELECT p.sku,?,coalesce(sum(b.quantity),0),coalesce(sum(b.quantity),0)
        FROM products p LEFT JOIN batches b ON b.sku=p.sku AND b.expiry>=?
        GROUP BY p.sku ON CONFLICT(sku,day) DO UPDATE SET
        available=excluded.available,min_available=min(daily_stock.min_available,excluded.available)""",(today,today))

def now():return datetime.now(timezone.utc).isoformat()
def initialize():
    with connect() as c:
        tables="""
        CREATE TABLE IF NOT EXISTS pos_sync_state(id INTEGER PRIMARY KEY, sync_id TEXT, captured_at TEXT, received TEXT, rows INTEGER, digest TEXT);
        INSERT INTO pos_sync_state VALUES(1,NULL,NULL,NULL,0,NULL) ON CONFLICT(id) DO NOTHING;
        CREATE TABLE IF NOT EXISTS products(sku TEXT PRIMARY KEY,name TEXT NOT NULL,category TEXT NOT NULL,cost REAL NOT NULL CHECK(cost>=0),minimum INTEGER NOT NULL CHECK(minimum>=0),updated TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS batches(id TEXT PRIMARY KEY,sku TEXT NOT NULL REFERENCES products(sku),quantity INTEGER NOT NULL CHECK(quantity>=0),expiry TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS sales(sku TEXT REFERENCES products(sku),day TEXT,quantity INTEGER NOT NULL CHECK(quantity>=0),PRIMARY KEY(sku,day));
        CREATE TABLE IF NOT EXISTS suppliers(id TEXT PRIMARY KEY,name TEXT NOT NULL,lead_days INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS offers(id TEXT PRIMARY KEY,sku TEXT REFERENCES products(sku),supplier_id TEXT REFERENCES suppliers(id),price REAL NOT NULL CHECK(price>0),stock INTEGER NOT NULL,min_order INTEGER NOT NULL,bonus_every INTEGER NOT NULL,bonus_units INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,request_id TEXT UNIQUE,created TEXT NOT NULL,details TEXT NOT NULL,status TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS idx_batches_sku ON batches(sku);
        CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
        """
        # RLS on, no policies: Supabase's public REST API (anon key) gets no access; this server's direct connection does.
        c.script(tables+"""CREATE TABLE IF NOT EXISTS daily_stock(sku TEXT REFERENCES products(sku) ON DELETE CASCADE,
            day TEXT,available INTEGER NOT NULL,min_available INTEGER NOT NULL,PRIMARY KEY(sku,day));""",tables.replace(" REAL "," DOUBLE PRECISION ")+"""
ALTER TABLE pos_sync_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;""")
        if MODE=="demo" and os.getenv("PG_TEST_FIXTURES")=="1" and not c.execute("SELECT count(*) FROM products").fetchone()[0]:seed(c)
        snapshot(c)
def seed(c):
    today=date.today()
    products=[
      ("PG-101","Vitamin C 500 mg","Vitamins",2.4,15,12,180,5),
      ("PG-102","Digital Thermometer","Devices",4.8,8,7,800,2),
      ("PG-103","Saline Nasal Spray","Personal care",2.1,10,42,23,2),
      ("PG-104","Hand Sanitizer 100 ml","Hygiene",1.3,8,38,15,1),
      ("PG-105","Sterile Gauze","First aid",1.1,15,74,365,4),
      ("PG-106","Oral Rehydration Sachets","General",0.9,12,9,250,5),
      ("PG-107","Moisturizing Cream","Skin care",4.2,6,56,95,0),
      ("PG-108","Adhesive Bandages","First aid",1.5,10,60,480,3),
      ("PG-109","Face Masks 50 pack","Hygiene",2.8,10,94,500,0),
      ("PG-110","Vitamin D Capsules","Vitamins",3.2,12,18,300,4),
      ("PG-111","Cotton Roll","First aid",0.8,10,40,250,2),
      ("PG-112","Disposable Gloves","Hygiene",3.4,10,50,700,3)]
    c.executemany("INSERT INTO suppliers VALUES(?,?,?)",[("S-01","MedSupply Demo",2),("S-02","Careline Demo",4),("S-03","Jordan Health Demo",1)])
    history=[];inventory=[];batches=[];quotes=[]
    for i,(sku,name,cat,cost,mn,qty,days,demand) in enumerate(products):
        inventory.append((sku,name,cat,cost,mn,now()))
        batches.append((f"{sku}-A",sku,qty,(today+timedelta(days=days)).isoformat()))
        for offset in range(84):
            weekday=(today-timedelta(days=83-offset)).weekday()
            q=round(demand*[1,.9,1.15,1.1,1.45,.42,.83][weekday])
            if offset in (24,59,79) and i in (0,5,7):q+=demand*3
            if i==6:q=int(offset%20==0)
            if i==3:q=int(offset%3==0)
            history.append((sku,(today-timedelta(days=83-offset)).isoformat(),q))
        for j,sid in enumerate(["S-01","S-02","S-03"]):
            quotes.append((f"{sku}-{sid}",sku,sid,round(cost*(1+[-.06,-.11,.09][j]),2),180 if j!=1 else 100,5 if j==1 else 1,10 if j==1 else 0,1 if j==1 else 0))
    c.executemany("INSERT INTO products VALUES(?,?,?,?,?,?)",inventory)
    c.executemany("INSERT INTO batches VALUES(?,?,?,?)",batches)
    c.executemany("INSERT INTO sales VALUES(?,?,?)",history)
    c.executemany("INSERT INTO offers VALUES(?,?,?,?,?,?,?,?)",quotes)
initialize()

def authorize(x_tool_key:str=Header(default="")):
    if not hmac.compare_digest(x_tool_key,KEY):raise HTTPException(401,"Invalid tool credential")

@app.get("/health")
def health():return {"status":"ok","mode":MODE,"database":db.describe()}
@app.get("/inventory",dependencies=[Depends(authorize)])
def inventory():
    with connect() as c:
        snapshot(c)
        rows=c.execute("""SELECT p.*, (SELECT MIN(s.lead_days) FROM suppliers s
            JOIN offers o ON s.id=o.supplier_id WHERE o.sku=p.sku AND o.stock>=o.min_order) AS lead
            FROM products p ORDER BY p.sku""")
        products={r["sku"]:dict(dict(r),batches=[],sales=[],stockout_dates=[],pending=0) for r in rows}
        for b in c.execute("SELECT * FROM batches ORDER BY sku,expiry,id"):
            products[b["sku"]]["batches"].append(dict(b))
        for row in c.execute("""SELECT sku,day,quantity,min_available FROM
            (SELECT s.sku,s.day,s.quantity,d.min_available,row_number() over(partition by s.sku order by s.day desc) rn
             FROM sales s LEFT JOIN daily_stock d ON d.sku=s.sku AND d.day=s.day) ranked
            WHERE rn<=1095 ORDER BY sku,day DESC"""):
            products[row["sku"]]["sales"].append(dict(day=row["day"],quantity=row["quantity"],
                in_stock=None if row["min_available"] is None else row["min_available"]>0))
        for row in c.execute("SELECT sku,day FROM daily_stock WHERE min_available=0 AND day>=? ORDER BY day DESC",
                             ((date.fromisoformat(local_day())-timedelta(days=1094)).isoformat(),)):
            products[row["sku"]]["stockout_dates"].append(row["day"])
        for order in c.execute("SELECT details FROM orders WHERE status='recorded'"):
            for line in json.loads(order["details"])["lines"]:
                if line["sku"] in products:
                    products[line["sku"]]["pending"]+=int(line["quantity"])+int(line.get("bonus",0))
        if MODE=="demo" and os.getenv("VERCEL")=="1" and os.getenv("PG_TEST_FIXTURES")!="1":
            # Hide only the legacy seeded series, leaving stored rows untouched.
            seeds={f"PG-{i}" for i in range(101,113)}
            for sku in seeds.intersection(products):
                if any(b["id"]==sku+"-A" for b in products[sku]["batches"]) and not any(b["id"]!=sku+"-A" for b in products[sku]["batches"]):
                    products.pop(sku)
        result=[p for p in products.values() if p["batches"] or p["pending"]]
        return {"local_day":local_day(),"items":result,"source":db.describe()["engine"],"as_of":now(),"demo":MODE=="demo" and os.getenv("PG_TEST_FIXTURES")=="1"}

@app.get("/suppliers",dependencies=[Depends(authorize)])
def suppliers():
    with connect() as c:
        scores={}
        if MODE=="demo" and os.getenv("PG_TEST_FIXTURES")=="1":
            for j in range(3):
                receipts=[(i%10>=j+1,100,100-(i*(j+1)%14),100,100+i%3+j) for i in range(20)]
                scores[f"S-0{j+1}"]={"on_time":round(sum(x[0] for x in receipts)*100/len(receipts),1),"fill":round(sum(x[2] for x in receipts)*100/sum(x[1] for x in receipts),1),"variance":round((sum(x[4] for x in receipts)/sum(x[3] for x in receipts)-1)*100,1)}
        result={"suppliers":[{**dict(x),"metrics":scores.get(x["id"])} for x in c.execute("SELECT * FROM suppliers")],"offers":[dict(x) for x in c.execute("SELECT o.*,s.name supplier,s.lead_days FROM offers o JOIN suppliers s ON s.id=o.supplier_id ORDER BY o.sku,o.price")],"as_of":now(),"demo":MODE=="demo" and os.getenv("PG_TEST_FIXTURES")=="1"}

        if MODE=="demo" and os.getenv("VERCEL")=="1" and os.getenv("PG_TEST_FIXTURES")!="1":
            names={"MedSupply Demo","Careline Demo","Jordan Health Demo"}
            result['suppliers']=[s for s in result['suppliers'] if s['name'] not in names]
            result['offers']=[o for o in result['offers'] if o['supplier'] not in names]
        return result

class ImportPayload(BaseModel):
    replace:bool=False
    rows:list[dict]=Field(min_length=1,max_length=10000)
@app.post("/inventory/import",dependencies=[Depends(authorize)])
def import_inventory(payload:ImportPayload):
    return write_inventory(payload.rows,replace=payload.replace)

class SyncPayload(ImportPayload):
    sync_id:str
    captured_at:str

@app.post("/inventory/sync",dependencies=[Depends(authorize)])
def sync_inventory(payload:SyncPayload):
    return write_inventory(payload.rows,payload.sync_id,payload.captured_at)

@app.get("/inventory/sync/status",dependencies=[Depends(authorize)])
def sync_status():
    with connect() as c:
        r=c.execute("SELECT captured_at,received,rows FROM pos_sync_state WHERE id=1").fetchone()
        return dict(r)

def write_inventory(rows,sync_id=None,captured_at=None,replace=False):
    # Every row is one batch; duplicate row IDs are rejected, valid imports are atomic.
    cleaned=[];seen=set();product_metadata={}
    for i,r in enumerate(rows,2):
        try:
            if any(r.get(k) in (None,"") for k in ("sku","name","batch_id","expiry","quantity","cost","minimum")):raise ValueError("Missing field")
            if any(str(v).lstrip().startswith(("=","+","-","@")) for v in r.values()):raise ValueError("Invalid value")
            if any(not str(r.get(k) or 0).isdigit() for k in ("quantity","minimum","daily_sales")):raise ValueError("Invalid quantity")
            sku=str(r["sku"]).strip();name=str(r["name"]).strip();category=str(r.get("category","Other")).strip()
            batch=str(r["batch_id"]).strip();qty=int(r["quantity"]);exp=date.fromisoformat(str(r["expiry"])[:10]).isoformat()
            cost=round(float(r["cost"]),2);minimum=int(r["minimum"]);sales=int(r.get("daily_sales") or 0)
            if max(qty,minimum,sales,cost)>10000000 or not sku or not name or not batch or qty<0 or not math.isfinite(cost) or cost<0 or minimum<0 or sales<0 or not all(map(lambda x:len(x)<=150,[sku,name,batch,category])) or batch in seen:raise ValueError("invalid or duplicate batch")
            if sku in product_metadata and product_metadata[sku]!=(name,category,cost,minimum,sales):raise ValueError("inconsistent product metadata across batches")
            product_metadata[sku]=(name,category,cost,minimum,sales); seen.add(batch);cleaned.append((sku,name,category,cost,minimum,batch,qty,exp,sales,"daily_sales" in r and r.get("daily_sales") not in (None,"")))
        except (ValueError,TypeError,KeyError,OverflowError) as e: raise HTTPException(422,f"Row {i}: {e}") from e
    with connect() as c:
        if sync_id:
            import hashlib
            digest=hashlib.sha256(json.dumps(rows,sort_keys=True).encode()).hexdigest()
            c.lock("pos_sync_state")
            state=c.execute("SELECT * FROM pos_sync_state WHERE id=1").fetchone()
            if state["sync_id"]==sync_id:
                if state["digest"]!=digest:raise HTTPException(409,"Conflicting sync ID")
                return {"rows":state["rows"],"duplicate":True}
            if state["captured_at"] and captured_at<=state["captured_at"]:raise HTTPException(409,"Stale snapshot")
        if not sync_id:c.lock("batches")
        if replace:
            for sku in product_metadata:
                old=c.execute("SELECT id FROM batches WHERE sku=?",(sku,)).fetchall()
                c.executemany("DELETE FROM batches WHERE sku=? AND id=?",[(sku,b["id"]) for b in old if b["id"] not in seen])
        for sku,name,category,cost,minimum,batch,qty,exp,sales,has_sales in cleaned:
            existing=c.execute("SELECT sku FROM batches WHERE id=?",(batch,)).fetchone()
            if existing and existing["sku"]!=sku:raise HTTPException(409,f"Batch {batch} belongs to another SKU")
            c.execute("INSERT INTO products VALUES(?,?,?,?,?,?) ON CONFLICT(sku) DO UPDATE SET name=excluded.name,category=excluded.category,cost=excluded.cost,minimum=excluded.minimum,updated=excluded.updated",(sku,name,category,cost,minimum,now()))
            c.execute("INSERT INTO batches VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET quantity=excluded.quantity,expiry=excluded.expiry",(batch,sku,qty,exp))
            # Only use explicitly supplied daily_sales as a dated observation, not fabricated history.
            if has_sales and not sync_id:
                prior=c.execute("SELECT quantity FROM sales WHERE sku=? AND day=?",(sku,local_day())).fetchone()
                if prior and prior["quantity"]!=sales:raise HTTPException(409,"Daily sales conflict. Leave daily_sales blank to preserve sales.")
            if has_sales:c.execute("INSERT INTO sales VALUES(?,?,?) ON CONFLICT(sku,day) DO UPDATE SET quantity=excluded.quantity",(sku,local_day(),sales))
        snapshot(c)
        if sync_id:
            c.execute("UPDATE pos_sync_state SET sync_id=?,captured_at=?,received=?,rows=?,digest=? WHERE id=1",(sync_id,captured_at,now(),len(cleaned),digest))
    return {"rows":len(cleaned),"products":len(product_metadata),"updated":now()}

class OrderPayload(BaseModel):
    request_id:str=Field(min_length=8,max_length=120)
    lines:list[dict]=Field(min_length=1,max_length=200)
@app.post("/orders",dependencies=[Depends(authorize)])
def create_order(payload:OrderPayload):
    with connect() as c:
        c.lock("orders")
        prev=c.execute("SELECT * FROM orders WHERE request_id=?",(payload.request_id,)).fetchone()
        if prev:return {"id":prev["id"],"created":prev["created"],"status":prev["status"],"idempotent":True}
        validated=[]; offer_usage={};skus=set()
        for l in payload.lines:
            try:
                if l["sku"] in skus:raise ValueError("duplicate SKU")
                skus.add(l["sku"]);q=int(l["quantity"])
                if "expected_batches" in l:
                    current=[list(row) if not c.pg else [row["id"],row["quantity"],row["expiry"]] for row in c.execute("SELECT id,quantity,expiry FROM batches WHERE sku=?",(l["sku"],))]
                    if sorted(current)!=sorted(l["expected_batches"]):raise ValueError("Batches changed; rerun analysis")
                actual_pending=sum(sum(int(x["quantity"])+int(x.get("bonus",0)) for x in json.loads(order["details"])["lines"] if x["sku"]==l["sku"]) for order in c.execute("SELECT details FROM orders WHERE status='recorded'"))
                if int(l.get("expected_pending",-1))!=actual_pending:raise ValueError("Pending orders changed; rerun analysis")
                o=c.execute("SELECT o.*,s.lead_days,s.name FROM offers o JOIN suppliers s ON s.id=o.supplier_id WHERE o.id=? AND o.sku=?",(l["offer_id"],l["sku"])).fetchone()
                if not o or q<o["min_order"] or q>o["stock"] or q<=0:raise ValueError("invalid quote or quantity")
                if o["lead_days"]!=l.get("lead_days",o["lead_days"]) or o["name"]!=l.get("supplier",o["name"]):raise ValueError("Supplier changed; rerun analysis")
                bonus=(q//o["bonus_every"])*o["bonus_units"] if o["bonus_every"] else 0
                if round(float(l["price"]),2)!=o["price"] or int(l.get("bonus",0))!=bonus:raise ValueError("quote changed; rerun analysis")
                offer_usage[o["id"]]=q+bonus
                if offer_usage[o["id"]]>o["stock"]:raise ValueError("insufficient offer stock including bonus")
                validated.append({"sku":l["sku"],"offer_id":o["id"],"quantity":q,"bonus":bonus,"price":o["price"],"supplier_id":o["supplier_id"],"cost":round(q*o["price"],2)})
            except (ValueError,KeyError,TypeError) as e:raise HTTPException(422,str(e)) from e
        oid="PG-PO-"+uuid.uuid4().hex[:10].upper();created=now()
        c.execute("INSERT INTO orders VALUES(?,?,?,?,?)",(oid,payload.request_id,created,json.dumps({"lines":validated,"demo":MODE=="demo" and os.getenv("PG_TEST_FIXTURES")=="1"}),"recorded"))
        for offer_id,q in offer_usage.items():c.execute("UPDATE offers SET stock=stock-? WHERE id=?",(q,offer_id))
    return {"id":oid,"created":created,"status":"recorded","idempotent":False}
@app.get("/orders",dependencies=[Depends(authorize)])
def list_orders():
    with connect() as c:
        return {"orders":[{**dict(r),"details":json.loads(r["details"])} for r in c.execute("SELECT * FROM orders ORDER BY created DESC")]}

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
class OfferBatch(BaseModel):
    rows:list[OfferInput]=Field(min_length=1,max_length=500)

@app.post("/suppliers/import",dependencies=[Depends(authorize)])
def save_offers(payload:OfferBatch):
    ids=[];seen=set();suppliers={}
    with connect() as c:
        c.lock("offers")
        for i,o in enumerate(payload.rows,2):
            o.supplier=o.supplier.strip();o.sku=o.sku.strip();o.supplier_id=o.supplier_id.strip()
            if any(not x or x.startswith(("=","+","-","@")) or "::" in x for x in (o.sku,o.supplier_id,o.supplier)):
                raise HTTPException(422,f"Row {i}: invalid identifier")
            key=(o.sku,o.supplier_id)
            if key in seen or suppliers.setdefault(o.supplier_id,(o.supplier,o.lead_days))!=(o.supplier,o.lead_days):
                raise HTTPException(422,f"Row {i}: duplicate offer or conflicting supplier")
            seen.add(key)
            ids.append(_offer(c,o))
    return dict(ids=ids,rows=len(ids),products=len({x[0] for x in seen}),updated=now())

@app.put("/suppliers/offer",dependencies=[Depends(authorize)])
def save_offer(o:OfferInput):
    saved=save_offers(OfferBatch(rows=[o]))
    return {"id":saved["ids"][0],"updated":saved["updated"]}

def _offer(c,o):
    if (o.bonus_every==0)!=(o.bonus_units==0):raise HTTPException(422,"Set both bonus fields or neither")
    if o.min_order>o.stock and o.stock!=0:raise HTTPException(422,"Minimum exceeds stock")
    oid=o.sku+"::"+o.supplier_id
    if not c.execute("SELECT 1 FROM products WHERE sku=?",(o.sku,)).fetchone():raise HTTPException(422,"Unknown SKU")
    c.execute("INSERT INTO suppliers VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,lead_days=excluded.lead_days",(o.supplier_id,o.supplier,o.lead_days))
    prior=c.execute("SELECT id FROM offers WHERE sku=? AND supplier_id=?",(o.sku,o.supplier_id)).fetchone()
    if prior:oid=prior["id"]
    c.execute("INSERT INTO offers VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET price=excluded.price,stock=excluded.stock,min_order=excluded.min_order,bonus_every=excluded.bonus_every,bonus_units=excluded.bonus_units",(oid,o.sku,o.supplier_id,round(o.price,2),o.stock,o.min_order,o.bonus_every,o.bonus_units))
    return oid

class BatchRemoval(BaseModel):
    ids:list[str]=Field(min_length=1,max_length=500)
@app.post("/inventory/remove",dependencies=[Depends(authorize)])
def remove_batches(payload:BatchRemoval):
    with connect() as c:
        c.lock("batches")
        for batch in payload.ids:
            if c.execute("DELETE FROM batches WHERE id=?",(batch,)).rowcount!=1:
                raise HTTPException(409,"Batch selection changed. Refresh.")
        snapshot(c)
    return {"removed":len(payload.ids)}

@app.post("/inventory/history",dependencies=[Depends(authorize)])
def add_sales(payload:ImportPayload):
    sales=[];stock=[];seen=set()
    today=date.fromisoformat(local_day())
    with connect() as c:
        skus={p['sku'] for p in c.execute('SELECT sku FROM products')}
        for i,r in enumerate(payload.rows,2):
            try:
                sku=str(r['sku']).strip();day=date.fromisoformat(str(r['day']).split('T')[0])
                qty=int(str(r['units']));minimum=int(str(r['min_available']));closing=int(str(r['available']))
                if (sku not in skus or not 0<(today-day).days<=1095 or (sku,day) in seen
                    or not 0<=qty<=10000000 or not 0<=minimum<=closing<=10000000):raise ValueError()
            except (KeyError,TypeError,ValueError):
                raise HTTPException(422,f'Row {i}: unknown SKU, duplicate, date or quantity error')
            seen.add((sku,day))
            sales.append((sku,day.isoformat(),qty))
            stock.append((sku,day.isoformat(),closing,minimum))
        # Exact replays are idempotent. Different observations must never silently replace history.
        duplicate=set()
        for sku in {v[0] for v in sales}:
            existing={r["day"]:(r["quantity"],r["available"],r["min_available"]) for r in c.execute("SELECT s.day,s.quantity,d.available,d.min_available FROM sales s LEFT JOIN daily_stock d ON d.day=s.day AND d.sku=s.sku WHERE s.sku=?",(sku,))}
            known={r["day"] for r in c.execute("SELECT day FROM daily_stock WHERE sku=?",(sku,))}
            for (a,b,q),(_,_,v,m) in zip(sales,stock):
                if a!=sku:continue
                if existing.get(b)==(q,v,m):duplicate.add((sku,b))
                elif b in known or b in existing:raise HTTPException(409,"History conflicts with an existing observation")
        sales=[r for r in sales if r[:2] not in duplicate]
        stock=[r for r in stock if r[:2] not in duplicate]
        if c.pg:
            raise HTTPException(409,'Use the authorised stock history loader for Postgres; dashboard role is read-only on stock history.')
        c.executemany('INSERT INTO sales(sku,day,quantity) VALUES(?,?,?)',sales)
        c.executemany('INSERT INTO daily_stock(sku,day,available,min_available) VALUES(?,?,?,?)',stock)
    return dict(products=len({r[0] for r in sales}),rows=len(sales))
