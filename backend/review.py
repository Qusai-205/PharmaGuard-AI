"""Decision evidence shared between scheduled and interactive reviews."""
from datetime import timedelta

def idle_days(sales, today):
    # Require consecutive complete calendar days with known availability.
    by_day={r["day"]:r for r in sales}
    count=0
    for i in range(1,1096):
        r=by_day.get((today-timedelta(days=i)).isoformat())
        if not r or r.get('in_stock') is not True or r['quantity']!=0:break
        count+=1
    if by_day.get(today.isoformat(),{}).get("quantity",0)>0:return 0
    return count

def changes(old,new):
    def index(plan):
        lines={x['sku']:x for x in plan['lines']}
        return {p['sku']:dict(name=p['name'],available=p['available'],usable=p['usable'],
            daily=p['daily'],pending=p['pending'],minimum=p['minimum'],need=p['need'],
            horizon=p['horizon'],budget=plan['budget'],
            **{k:lines.get(p['sku'],{}).get(k,0) for k in
            ('supplier','quantity','bonus','price','lead_days','stock','cost')})
            for p in plan['findings']}
    a,b=index(old),index(new)
    rows=[]
    for sku in sorted(a.keys()|b.keys()):
        before,after=a.get(sku,{}),b.get(sku,{})
        if not (before.get('quantity') or after.get('quantity')):continue
        keys=[k for k in ('quantity','supplier','cost','bonus','lead_days','price') if before.get(k)!=after.get(k)]
        if not keys:continue
        factors=[k for k in ('available','usable','pending','daily','minimum','horizon','budget','need','stock') if before.get(k)!=after.get(k)]
        rows.append(dict(sku=sku,name=(after or before)['name'],before=before,after=after,keys=keys,factors=factors))
    return rows
