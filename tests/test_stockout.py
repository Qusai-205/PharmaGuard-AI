import sys, unittest
from datetime import date,timedelta
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from backend import agents,local_ml

def history(available=False):
    return [dict(day=(date(2026,12,24)-timedelta(days=i)).isoformat(),quantity=0 if i<10 else 3,in_stock=i>=10 or available) for i in range(50)]

def analyze(data):
    p=dict(sku='T',name='Test',minimum=0,lead=2,category='test',cost=1,updated='test',sales=data,batches=[])
    return agents.inventory_analysis(dict(items=[p]),14,60)[0]

class Stockouts(unittest.TestCase):
    def test_ten_days(self):
        item=analyze(history())
        self.assertEqual((item['daily'],item['need'],item['forecast_ml']['rows']),(3,42,40))
        self.assertEqual(item['forecast_ml']['as_of'],'2026-12-24')
        self.assertEqual(agents.forecast(history()[:15])[0],3)
    def test_real_zeros(self):
        self.assertLess(analyze(history(True))['daily'],3)
        self.assertLess(agents.forecast(history(True))[0],3)
    def test_unknown(self):
        data=history()
        for row in data:row.pop('in_stock')
        self.assertEqual(analyze(data)['unknown_days'],50)
        self.assertLess(analyze(data)['daily'],3)
    def test_no_history(self):
        self.assertTrue(analyze(history()[:10])['limited'])
        self.assertEqual(agents.backtest([dict(sales=history(),minimum=0,cost=1)])['count'],0)
    def test_no_sale_rows_during_outage(self):
        rows=history()
        self.assertEqual(local_ml.fit(rows[10:],14,[x['day'] for x in rows[:10]]),local_ml.fit(rows,14))
    def test_interrupted_weekday(self):
        rows=history(True)
        for i,x in enumerate(rows):x.update(quantity=2+i%7,in_stock=i not in (3,5,8))
        self.assertEqual(local_ml.fit(rows,14)['rows'],47)
        self.assertEqual(local_ml.fit(rows,14)['week'].index(max(local_ml.fit(rows,14)['week'])),0)
if __name__=='__main__':unittest.main()
