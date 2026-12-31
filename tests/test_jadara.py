import base64,io,unittest,os
from datetime import date,timedelta
from openpyxl import Workbook
from fastapi.testclient import TestClient
from api.index import app
from backend import agents,review
from backend.tool_service import local_day

class Checks(unittest.TestCase):
 def setUp(self):
  self.c=TestClient(app)
  self.c.headers['Authorization']='Bearer '+self.c.post('/api/login',json={}).json()['token']
 def file(self,text,mode='update'):
  return self.c.post('/api/import',json=dict(filename='input.csv' if isinstance(text,str) else 'input.xlsx',mode=mode,content=base64.b64encode(text.encode() if isinstance(text,str) else text).decode()))
 def stock(self,batches,mode='update'):
  return self.file('sku,name,batch_id,quantity,expiry,cost,minimum\n'+''.join(f'ID,منتج,{bid},4,2099-04-15,2,5\n' for bid in batches),mode)
 def get(self):
  return next(p for p in self.c.get('/api/overview').json()['items'] if p['sku']=='ID')
 def test_history(self):
  self.assertEqual(self.stock(['A','B']).status_code,200)
  d=date.fromisoformat(local_day())
  history='sku,day,units,min_available,available\n'+''.join(f'ID,{d-timedelta(days=i)},0,4,4\n' for i in range(1,91))
  self.assertEqual(self.file(history).status_code,200)
  self.assertEqual(self.file(history).json()['rows'],0)
  self.assertEqual(self.file(history.replace(',0,4,4',',3,4,4')).status_code,409)
  self.assertEqual(self.get()['idle_stage'],90)
  self.assertEqual(self.get()['idle_value'],16)
  self.assertEqual(self.stock(['A','B']).status_code,200)
  self.assertEqual(self.stock(['C'],'replace').status_code,200)
  self.assertEqual(self.get()['available'],4)
  self.assertEqual(self.c.post('/api/batches/remove',json={'ids':['C','missing']}).status_code,409)
  self.assertEqual(self.get()['available'],4)
  self.assertEqual(self.c.post('/api/batches/remove',json={'ids':['C']}).status_code,200)
  self.stock(['D'])
  self.assertEqual(len(self.get()['sales']),90)
 def test_stages(self):
  day=date.today()
  rows=[dict(day=(day-timedelta(i)).isoformat(),in_stock=True,quantity=0) for i in range(1,95)]
  for n in (29,30,59,60,89,90):
   self.assertEqual(review.idle_days(rows[:n],day),n)
  rows[12]['in_stock']=False
  self.assertEqual(review.idle_days(rows,day),12)
 def test_offers(self):
  self.stock(['AA'])
  def workbook(ids):
   w=Workbook();sheet=w.active;sheet.append("sku supplier_id supplier lead_days price stock min_order bonus_every bonus_units".split())
   for sku in ids:sheet.append([sku,'ZZ','مورد',1,2.5,80,1,10,2])
   buf=io.BytesIO();w.save(buf);return self.file(buf.getvalue(),'offers')
  def offers():return [o for o in self.c.get('/api/suppliers').json()['offers'] if o['sku']=='ID']
  self.assertEqual(workbook(['ID','BAD']).status_code,422)
  self.assertFalse(offers())
  self.assertEqual(workbook(['ID','ID']).status_code,422)
  for _ in range(2):self.assertEqual(workbook(['ID']).status_code,200)
  self.assertEqual(len(offers()),1)
  self.assertEqual(agents.quote(offers()[0],10),(2,25))
 def test_budget(self):
  rows=[dict(sku=k,name=k,risks=['stock'],days_cover=0,need=10,minimum=8,pending=0,horizon=14) for k in 'ABC']
  offers=[dict(id=k,sku=k,supplier='X',supplier_id='X',min_order=1,lead_days=1,stock=30,price=v,bonus_every=0,bonus_units=0) for k,v in zip('ABC',[3,1,1])]
  lines,_,left=agents.procurement_plan(rows,offers,4)
  self.assertEqual([(l['sku'],l['quantity']) for l in lines],[('B',2),('C',2)])
  self.assertEqual(left,0)
  self.assertEqual(agents.procurement_plan(rows,offers,0)[0],[])
 def test_delta(self):
  def plan(budget):
   return dict(budget=budget,lines=[dict(sku='P',quantity=budget)],findings=[dict(sku='P',name='P',available=0,usable=0,daily=1,pending=0,minimum=2,need=10,horizon=8)])
  self.assertEqual(review.changes(plan(1),plan(1)),[])
  self.assertEqual(review.changes(plan(1),plan(3))[0]['factors'],['budget'])
 def test_expiry(self):
  expiry=(date.fromisoformat(local_day())+timedelta(days=31)).isoformat()
  self.file(f'sku,name,batch_id,quantity,expiry,cost,minimum\nID,منتج,T1,5,{expiry},2,0\n')
  for limit,count in [(30,0),(31,5),(90,5)]:
   self.c.put('/api/settings',json=dict(budget=10,horizon=14,expiry_days=limit))
   self.assertEqual(self.get()['expiry_qty'],count)
 def test_auth(self):
  self.assertEqual(TestClient(app).post('/api/batches/remove',json={'ids':['X']}).status_code,401)
 def test_changed_batch_rejects_stale_order(self):
  self.stock(['A'])
  offer=dict(sku='ID',supplier_id='HH',supplier='مورد',price=1,lead_days=1,stock=200,min_order=1)
  self.assertEqual(self.c.put('/api/suppliers/offer',json=offer).status_code,200)
  run=self.c.post('/api/runs',json=dict(goal='Review inventory',scope='stock',budget=5000)).json()
  line=next(x for x in run['result']['lines'] if x['sku']=='ID')
  self.assertEqual(line['quantity'],1)
  self.stock(['B'],'replace')
  result=self.c.post('/api/runs/'+run['id']+'/decision',json={'action':'approve'})
  self.assertGreaterEqual(result.status_code,400)
  self.assertFalse(self.c.get('/api/overview').json()['orders'])
