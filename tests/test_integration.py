"""Run actual HTTP services with an isolated database; no fabricated tool results."""
import base64, io, os, subprocess, sys, tempfile, time, unittest
from pathlib import Path
import httpx
from openpyxl import Workbook
ROOT=Path(__file__).resolve().parents[1]
class Integration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp=tempfile.TemporaryDirectory()
        cls.env={**os.environ,"PHARMAGUARD_DATA_DIR":cls.temp.name,"PHARMAGUARD_TOOL_URL":"http://127.0.0.1:18001","PHARMAGUARD_TOOL_KEY":"test-tool-key","PHARMAGUARD_MODE":"demo","LLM_API_KEY":"","LLM_MODEL":"","PHARMAGUARD_PASSWORD":""}
        cls.processes=[subprocess.Popen([sys.executable,"-m","uvicorn",module,"--host","127.0.0.1","--port",str(port)],cwd=ROOT,env=cls.env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL) for module,port in [("backend.tool_service:app",18001),("backend.main:app",18000)]]
        cls.client=httpx.Client(base_url="http://127.0.0.1:18000",timeout=30,trust_env=False)
        for _ in range(240):
            try:
                if cls.client.get("/api/health").status_code==200 and httpx.get("http://127.0.0.1:18001/health",trust_env=False).status_code==200:break
            except httpx.HTTPError:time.sleep(.15)
        else:raise RuntimeError("Services unavailable")
        token=cls.client.post("/api/login",json={}).json()["token"];cls.client.headers["Authorization"]="Bearer "+token
    @classmethod
    def tearDownClass(cls):
        cls.client.close()
        for p in cls.processes:p.terminate();p.wait(timeout=5)
        cls.temp.cleanup()
    def run_agent(self,scope="all",budget=200,goal="Review all risks"):
        r=self.client.post("/api/runs",json={"scope":scope,"goal":goal,"budget":budget,"horizon":14,"expiry_days":60})
        self.assertEqual(r.status_code,200,r.text);data=r.json();self.assertEqual(data["status"],"awaiting_approval",data);return data
    def test_01_auth_and_inventory(self):
        self.assertEqual(httpx.get("http://127.0.0.1:18000/api/overview",trust_env=False).status_code,401)
        data=self.client.get("/api/overview").json();self.assertGreater(data["metrics"]["products"],0);self.assertTrue(data["demo"])
    def test_02_two_tools_and_approval(self):
        before=len(self.client.get("/api/overview").json()["orders"]);run=self.run_agent(budget=150)
        self.assertGreater(len(run["result"]["lines"]),0)
        trace=" ".join(e["detail"] for e in run["events"]);self.assertIn("/inventory",trace);self.assertIn("/suppliers",trace)
        self.assertEqual(len(self.client.get("/api/overview").json()["orders"]),before)
        r=self.client.post("/api/runs/"+run["id"]+"/decision",json={"action":"approve"});self.assertEqual(r.status_code,200,r.text)
        self.assertTrue(r.json()["receipt"]["verified"]);self.assertEqual(len(self.client.get("/api/overview").json()["orders"]),before+1)
        self.assertEqual(self.client.post("/api/runs/"+run["id"]+"/decision",json={"action":"approve"}).status_code,409)
        self.assertEqual(self.client.get("/api/runs/"+run["id"]+"/export").status_code,200)
    def test_03_reject(self):
        before=len(self.client.get("/api/overview").json()["orders"]);run=self.run_agent()
        r=self.client.post("/api/runs/"+run["id"]+"/decision",json={"action":"reject"});self.assertEqual(r.json()["status"],"rejected")
        self.assertEqual(len(self.client.get("/api/overview").json()["orders"]),before)
    def test_04_budget_and_scope(self):
        zero=self.run_agent(budget=0);self.assertEqual(zero["result"]["total"],0)
        review=self.run_agent(scope="auto",goal="Review near expiry products",budget=100);self.assertEqual(review["result"]["plan"]["focus"],"expiry");self.assertEqual(review["result"]["lines"],[])
    def test_05_invalid_input(self):
        self.assertEqual(self.client.post("/api/runs",json={"goal":"a","budget":-1}).status_code,422)
        run=self.run_agent();self.assertEqual(self.client.post("/api/runs/"+run["id"]+"/decision",json={"action":"approve","quantities":{"invalid":9}}).status_code,422)
    def test_06_csv_import_and_unseen_input(self):
        sample="sku,name,category,cost,minimum,batch_id,quantity,expiry,daily_sales\nNEW-1,Unseen test item,General,3,10,NEW-BATCH,2,2028-01-01,4\n"
        r=self.client.post("/api/import",json={"filename":"new.csv","content":base64.b64encode(sample.encode()).decode()});self.assertEqual(r.status_code,200,r.text)
        data=self.client.get("/api/overview").json();p=next(x for x in data["items"] if x["sku"]=="NEW-1");self.assertEqual(p["available"],2)
        run=self.run_agent(scope="stock");self.assertTrue(any(x["sku"]=="NEW-1" for x in run["result"]["findings"]))
        self.assertTrue(any(x["sku"]=="NEW-1" for x in run["result"]["gaps"]))
    def test_07_excel_import(self):
        wb=Workbook();ws=wb.active;ws.append(["sku","name","category","cost","minimum","batch_id","quantity","expiry","daily_sales"]);ws.append(["NEW-2","Excel item","General",1.5,5,"NEW-B2",7,"2028-01-01",1]);b=io.BytesIO();wb.save(b)
        r=self.client.post("/api/import",json={"filename":"new.xlsx","content":base64.b64encode(b.getvalue()).decode()});self.assertEqual(r.status_code,200,r.text)
    def test_08_settings(self):
        r=self.client.put("/api/settings",json={"budget":77,"horizon":8,"expiry_days":30,"language":"ar"});self.assertEqual(r.status_code,200);self.assertEqual(self.client.get("/api/overview").json()["settings"]["budget"],77)
    def test_09_tool_auth(self):
        self.assertEqual(httpx.get("http://127.0.0.1:18001/inventory",trust_env=False).status_code,401)
    def test_10_add_supplier_offer(self):
        r=self.client.put("/api/suppliers/offer",json={"sku":"NEW-1","supplier_id":"TEST-S","supplier":"Test supplier","lead_days":1,"price":2,"stock":200,"min_order":1,"bonus_every":10,"bonus_units":1})
        self.assertEqual(r.status_code,200,r.text)
        run=self.run_agent(scope="stock",budget=500)
        self.assertTrue(any(x["sku"]=="NEW-1" for x in run["result"]["lines"]))
    def test_11_import_history(self):
        data=self.client.get("/api/imports").json()
        self.assertEqual(len(data),2)
if __name__=="__main__":unittest.main(verbosity=2)
