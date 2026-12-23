import unittest,os,sys
from datetime import date,timedelta
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from backend import local_ml,agents

def series(n=70):
    return [dict(day=(date(2026,12,6)-timedelta(days=i)).isoformat(),quantity=[2,4,6,8,10,12,14][6-i%7]) for i in range(n)]
class LocalModels(unittest.TestCase):
    def test_intents(self):
        for q,expected in [('شو الادوية اللي ما بتنباع','stagnant'),('ايش رح يخلص','stock'),('ايش رح يخلص من الصيدلية؟','stock'),('أي أصناف ستنفد قريباً','stock'),('شوفلي النواقص','stock'),('شو قرب ينتهي','expiry'),('show expiring batches','expiry'),('which items are not selling','stagnant'),('xyz','all')]:
            self.assertEqual(local_ml.intent(q)[0],expected)
    def test_fit(self):
        a=series()
        y=local_ml.fit(a,14)
        self.assertEqual(y['rows'],70)
        self.assertLess(y['week'][0],y['week'][6])
        self.assertEqual(y['week'],y['values'][7:])
        for row in a:row['quantity']*=2
        self.assertAlmostEqual(local_ml.fit(a,14)['daily'],2*y['daily'],delta=.02)
        self.assertIsNone(local_ml.fit(a[:20],14))
        self.assertIsNone(local_ml.fit(a[:7]+a[8:],14))
    def test_holdout(self):
        sales=series()
        with patch.object(local_ml,'fit',wraps=local_ml.fit) as fit:
            result=agents.backtest([dict(sales=sales,minimum=1,cost=1)])
            self.assertEqual(fit.call_args.args[0],sales[14:])
            self.assertLess(result['model']['mae'],result['baseline']['mae'])
    def test_backend_without_provider(self):
        with patch.dict(os.environ,{'VERCEL':'1','LLM_API_KEY':'grok_demo'},clear=True),patch.object(agents.httpx,'post') as remote:
            p=agents.plan_goal('شو قرب ينتهي','auto')
            self.assertTrue(p['ml']);self.assertEqual(p['focus'],'expiry')
            self.assertEqual(agents.plan_goal('شو قرب ينتهي','stock')['focus'],'stock')
            remote.assert_not_called()
if __name__=='__main__':unittest.main()
