import os,sys,tempfile,unittest
from datetime import datetime,timezone
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
tmp=tempfile.TemporaryDirectory()
os.environ['PHARMAGUARD_DATA_DIR']=tmp.name
os.environ['PHARMAGUARD_CRON_KEY']='local-test-cron-key-'+'a'*32
os.environ['PHARMAGUARD_POS_KEY']='local-test-pos-key-'+'b'*32
os.environ['PHARMAGUARD_PROVIDER']='local'
from backend import main,tool_service as svc,agents
from fastapi.testclient import TestClient
from fastapi import HTTPException
def call(path,method='GET',data=None):
    try:
        return {'/inventory':lambda:svc.inventory(),'/suppliers':lambda:svc.suppliers(),'/orders':lambda:svc.list_orders(),'/inventory/sync':lambda:svc.sync_inventory(svc.SyncPayload(**data)),'/inventory/sync/status':lambda:svc.sync_status()}[path]()
    except HTTPException as e:raise agents.ToolError(str(e.detail),e.status_code)
main.tool=agents.tool=call
c=TestClient(main.app)
def key(name):return {'Authorization':'Bearer '+os.environ['PHARMAGUARD_'+name+'_KEY']}
def tick():return c.post('/api/automation/tick',headers=key('CRON'))
class Workflow(unittest.TestCase):
    def test_complete(self):
        self.assertEqual(c.post('/api/automation/tick').status_code,401)
        run=tick().json();self.assertEqual(run['state'],'created')
        self.assertEqual(tick().json()['state'],'unchanged')
        row={'sku':'SYNC-DEMO','name':'منتج اختبار','batch_id':'SYNC-A','quantity':3,'expiry':'2099-01-01','cost':1,'minimum':10,'daily_sales':3}
        data=dict(sync_id='example-sync-1',captured_at=datetime.now(timezone.utc).isoformat(),rows=[row])
        path='/api/integrations/pos/sync'
        self.assertEqual(c.post(path,json=data).status_code,401)
        self.assertEqual(c.post(path,json=data,headers=key('POS')).status_code,200)
        self.assertTrue(c.post(path,json=data,headers=key('POS')).json()['duplicate'])
        changed={**data,'rows':[{**row,'quantity':4}]}
        self.assertEqual(c.post(path,json=changed,headers=key('POS')).status_code,409)
        user={'Authorization':'Bearer '+c.post('/api/login',json={}).json()['token']}
        self.assertEqual(c.post('/api/runs/'+run['run_id']+'/decision',json={'action':'approve'},headers=user).status_code,409)
        new=tick().json();self.assertEqual(new['state'],'created')
        self.assertNotEqual(run['run_id'],new['run_id'])
        self.assertEqual(main.get_run(new['run_id'])['result']['delta']['previous'],run['run_id'])
        self.assertEqual(main.get_run(run['run_id'])['status'],'superseded')
        self.assertEqual(main.get_run(new['run_id'])['status'],'awaiting_approval')
        self.assertEqual(c.get('/api/automation',headers=user).json()['run_id'],new['run_id'])
        self.assertEqual(c.get('/api/integrations/pos/status',headers=user).json()['rows'],1)
        self.assertEqual(svc.list_orders()['orders'],[])
if __name__=='__main__':unittest.main()
