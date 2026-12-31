from datetime import date,datetime,timedelta,timezone
from unittest import TestCase
from unittest.mock import patch
from backend import weekly as w
from backend.local_ml import fit

class Weekly(TestCase):
    def test_global(self):
        self.assertEqual(w.location("GB,51.5151,-0.134"),('GB',51.52,-.13))
        self.assertEqual(w.location("JO,,"),('JO',None,None))
        for a in ("JO,91,0","US,1,181","GB,nan,0","ZZZ,0,0"):
            self.assertIsNone(w.location(a))
    def test_series(self):
        raw="""ISO2,ORIGIN_SOURCE,ISO_WEEKSTARTDATE,INF_ALL,SPEC_PROCESSED_NB
JO,SENTINEL,2026-12-21,3,6
JO,SENTINEL,2026-12-28,2,4
JO,SENTINEL,2026-12-14,3,0
JO,SENTINEL,2026-12-07,5,4
JO,OTHER,2026-11-30,2,3
GB,SENTINEL,2026-11-30,2,3"""
        self.assertEqual(w.parse_weekly(raw,'JO',date(2026,12,30)),[['2026-12-21',3,6]])
    @patch.object(w,'get',side_effect=TimeoutError)
    def test_offline(self,_):
        w.weather.cache_clear();w.weekly.cache_clear()
        for code in ['GB','JO']:
            meta,features=w.read((code,32,35))
            self.assertTrue(meta['offline'])
            self.assertEqual(features,({},{}))
            if code=='GB':self.assertFalse(meta['weeks'])
    @patch.object(w,'now',return_value=datetime(2026,12,30,tzinfo=timezone.utc))
    def test_no_evidence(self,_):
        d=date(2026,12,30)
        rows=[dict(day=(d-timedelta(i)).isoformat(),quantity=3,in_stock=True) for i in range(190)]
        model=fit(rows,14)
        temps={d-timedelta(i):i%20 for i in range(1,93)}
        flu={d-timedelta(9+7*i):.2*(i%3) for i in range(24)}
        self.assertNotIn('context',w.adjust(model,rows,14,(flu,temps)))
    @patch.object(w,'now',return_value=datetime(2026,12,31,tzinfo=timezone.utc))
    def test_separate_validated_signals(self,_):
        day=date(2026,12,31)
        sales=[dict(day=(day-timedelta(days=i)).isoformat(),in_stock=True,quantity=15 if (i//7)%2 else 5) for i in range(300)]
        flu={day-timedelta(days=10+7*i):.1 if i%2 else .6 for i in range(25)}
        temps={day-timedelta(days=i+1):5 if (i//7)%2 else 30 for i in range(92)}
        for kind,signals in [('flu',(flu,{})),('temperature',({},temps))]:
            model=fit(sales,14)
            original=model['values'][:]
            evidence=w.adjust(model,sales,14,signals)['context']
            self.assertEqual(evidence['kind'],kind)
            self.assertLess(evidence['adjusted'],evidence['base']*.95)
            self.assertLessEqual(evidence['factor'],1.2)
            self.assertEqual(original[7:],model['values'][7:])
