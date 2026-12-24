"""Scheduled adapter for a POS system's automatically exported current inventory CSV."""
import csv, json, os, uuid, urllib.request, sys
from datetime import datetime,timezone
from pathlib import Path

def sync(path,url,key):
    if len(key)<32 or not url.startswith(("https://","http://127.0.0.1:")):raise ValueError("Configure a private POS key and HTTPS endpoint")
    with open(path,encoding="utf-8-sig",newline="") as f:
        rows=list(csv.DictReader(f))
    if not 0<len(rows)<=500:raise ValueError("Expected 1–500 rows")
    if datetime.now(timezone.utc).timestamp()-Path(path).stat().st_mtime>900:raise ValueError("Export stale")
    body=dict(sync_id=uuid.uuid4().hex,captured_at=datetime.fromtimestamp(Path(path).stat().st_mtime,timezone.utc).isoformat(),rows=rows)
    req=urllib.request.Request(url.rstrip("/")+"/api/integrations/pos/sync",data=json.dumps(body).encode(),headers={"Authorization":"Bearer "+key,"Content-Type":"application/json"})
    with urllib.request.urlopen(req,timeout=40) as response:return json.load(response)
if __name__=="__main__":
    print(sync(sys.argv[1],os.environ["PHARMAGUARD_URL"],os.environ["PHARMAGUARD_POS_KEY"]))
