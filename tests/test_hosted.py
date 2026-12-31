"""Run independently with python tests/test_hosted.py in a fresh process."""
import base64, csv, io, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from api.index import app
from fastapi.testclient import TestClient
from openpyxl import Workbook
c=TestClient(app)
def session():
    return {'Authorization':'Bearer '+c.post('/api/login',json={}).json()['token']}
a,b=session(),session()
raw=(c.get('/api/template',headers=a).content.decode().strip()+'\nPG-NEW,معقم اليدين,نظافة,1,5,PG-NEW-A,3,2099-12-31,1\n').encode()
def upload(name,data):
    return c.post('/api/import',headers=a,json={'filename':name,'content':base64.b64encode(data).decode()})
assert upload('demo.csv',raw).status_code==200
wb=Workbook()
for row in csv.reader(io.StringIO(raw.decode().replace('PG-NEW','PG-XLS'))):wb.active.append(row)
stream=io.BytesIO()
wb.save(stream)
assert upload('demo.xlsx',stream.getvalue()).status_code==200
assert upload('bad.csv',raw+raw.splitlines(True)[1]).status_code>=400
assert len(c.get('/api/imports',headers=a).json())==2
assert c.get('/api/imports',headers=b).json()==[]
for auth in (a,b):
    overview=c.get('/api/overview',headers=auth).json()
    assert ('PG-XLS' in str(overview))==(auth==a)
    print(overview['backtest'])
print('PASS CSV, XLSX, duplicate rejection and session separation')
items=c.get('/api/overview',headers=a).json()['items']
assert sum(i['name']=='معقم اليدين' and i['category']=='نظافة' for i in items)==2
offer=dict(sku='PG-NEW',supplier_id='AR',supplier='مستودع الأمل',lead_days=1,price=2,stock=24,min_order=1,bonus_every=10,bonus_units=2)
assert c.put('/api/suppliers/offer',headers=a,json=offer).status_code==200
offers=c.get('/api/suppliers',headers=a).json()['offers']
assert any(x['supplier']=='مستودع الأمل' for x in offers)
from backend.agents import funding_estimate
p=dict(sku='PG-NEW',risks=['stock'],days_cover=2,name='معقم اليدين',need=12,pending=0)
assert funding_estimate([p],offers,13)==dict(extra=7,total=20,blocked=[])
assert funding_estimate([dict(p,need=25)],offers,13)['blocked'][0]['missing']==1
assert funding_estimate([p],[],13)['blocked'][0]['missing']==12
print('PASS Arabic CSV, Excel, supplier, budget including bonuses and unavailable stock')
demo=c.get('/api/overview',headers=b).json()
print(funding_estimate(demo['items'],c.get('/api/suppliers',headers=b).json()['offers'],200))
