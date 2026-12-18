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
raw=c.get('/api/template',headers=a).content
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
