from datetime import date,timedelta
import unittest
from backend.local_ml import fit, seasonal_fit

def history(n=550):
    # Repeating peaks with different weeks of high and low demand.
    return [dict(day=(date(2026,12,30)-timedelta(i)).isoformat(),
                 quantity=12 if (i%364)//7%4<2 else 4,in_stock=True) for i in range(n)]

class Seasons(unittest.TestCase):
    def test_repeated(self):
        rows=history()
        model=seasonal_fit(rows,14)
        self.assertTrue(model['seasonal']['passed'])
        self.assertLess(model['seasonal']['adjusted_mae'],model['seasonal']['base_mae'])
        self.assertNotEqual(model['daily'],fit(rows,14)['daily'])
    def test_short(self):
        for n in (0,25,84,150):
            self.assertEqual(seasonal_fit(history(n),14),fit(history(n),14))
    def test_no_unverified(self):
        rows=history()
        for r in rows:r['in_stock']=None
        self.assertEqual(seasonal_fit(rows,14),fit(rows,14))
    def test_stable_and_outages(self):
        rows=history()
        for i,r in enumerate(rows):r.update(quantity=0 if i<10 else 3,in_stock=i>=10)
        model=seasonal_fit(rows,14)
        self.assertEqual(model['daily'],3)
        self.assertFalse(model['seasonal']['passed'])
    def test_previous_season_missing(self):
        rows=history()
        for r in rows[357:364]:r.update(in_stock=False,quantity=0)
        model=seasonal_fit(rows,14)
        self.assertIsNone(model['seasonal']['factors'][0])
        self.assertEqual(model['week'],fit(rows,14)['week'])
