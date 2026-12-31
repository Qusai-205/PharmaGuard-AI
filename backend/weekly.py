"""Cached public indicators. Do not transmit SKUs, pharmacy identity or sales."""
import csv,io,json,math,re,time,os
from contextvars import ContextVar
from datetime import date,datetime,timedelta,timezone
from pathlib import Path
from urllib.request import urlopen
from urllib.parse import urlencode
from zoneinfo import ZoneInfo
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache

area=ContextVar('area',default=None)
WHO='https://xmart-api-public.who.int/FLUMART/VIW_FNT'
METEO='https://api.open-meteo.com/v1/forecast'
def now():return datetime.now(timezone.utc)
def location(raw):
    raw=raw or os.getenv('PHARMAGUARD_AREA','')
    try:
        code,x,y=raw.split(',')
        if not re.fullmatch('[A-Z]{2}',code):return None
        if not x and not y:return (code,None,None)
        x,y=round(float(x),2),round(float(y),2)
        if -90<=x<=90 and -180<=y<=180:return code,x,y
    except (ValueError,TypeError):pass
    return None

def get(url,params):
    with urlopen(url+'?'+urlencode(params).replace('+','%20'),timeout=7) as r:
        data=r.read(4000001)
        if len(data)>4000000:raise ValueError('oversize')
        return data.decode('utf-8-sig')

def search(q,lang):
    if len(q.strip())<2:return []
    for name in dict.fromkeys([q.strip(),q.strip().replace('أ','ا').replace('إ','ا').replace('آ','ا')]):
        raw=get('https://geocoding-api.open-meteo.com/v1/search',dict(name=name,count=6,language=lang,format='json'))
        rows=[dict(name=i['name'],region=i.get('admin1',''),country=i['country'],code=i['country_code'],
                   lat=round(i['latitude'],2),lon=round(i['longitude'],2)) for i in json.loads(raw).get('results',[]) if i.get('country_code') and i.get('country')]
        if rows:return rows
    return []

def parse_weekly(raw,code,today):
    weeks={}
    for r in csv.DictReader(io.StringIO(raw)):
        if r.get('ISO2')!=code or r['ORIGIN_SOURCE']!='SENTINEL':continue
        try:
            day=date.fromisoformat(r['ISO_WEEKSTARTDATE'])
            pos,total=int(r['INF_ALL']),int(r['SPEC_PROCESSED_NB'])
            if day.weekday()!=0 or day+timedelta(days=7)>today or total<1 or not 0<=pos<=total:continue
        except (KeyError,ValueError,TypeError):continue
        if day in weeks:raise ValueError('ambiguous surveillance series')
        weeks[day]=[day.isoformat(),pos,total]
    return [weeks[k] for k in sorted(weeks)[-110:]]

@lru_cache(maxsize=96)
def weekly(code,bucket):
    today=now().astimezone(ZoneInfo('Asia/Amman')).date()
    try:
        raw=get(WHO,{'$filter':"ISO2 eq '"+code+"'",'$format':'csv'})
        rows=parse_weekly(raw,code,today)
        if rows:return rows,False,now().isoformat()
    except Exception:pass
    backup=Path(__file__).with_name('jordan_flu.json')
    rows=json.loads(backup.read_text()) if code=='JO' and backup.exists() else []
    return [w for w in rows if date.fromisoformat(w[0])+timedelta(days=7)<=today][-110:],True,None

@lru_cache(maxsize=128)
def weather(x,y,bucket):
    if x is None:return None,{}
    try:
        p=json.loads(get(METEO,dict(latitude=x,longitude=y,current='temperature_2m,relative_humidity_2m,weather_code',timezone='auto',past_days=92,daily='temperature_2m_mean',forecast_days=1)))
        c=p['current']
        stamp=datetime.fromisoformat(c['time']).replace(tzinfo=ZoneInfo(p['timezone']))
        if not -900<=(now()-stamp).total_seconds()<=7200:return None,{}
        if not all(math.isfinite(c[k]) for k in ('temperature_2m','relative_humidity_2m','weather_code')):return None,{}
        days={date.fromisoformat(k):v for k,v in zip(p['daily']['time'],p['daily']['temperature_2m_mean']) if isinstance(v,(int,float)) and math.isfinite(v) and -90<=v<=65 and k<c['time'][:10]}
        return {**c,'zone':p['timezone']},days
    except Exception:return None,{}

def read(loc):
    code,x,y=loc
    with ThreadPoolExecutor(2) as pool:
        result=pool.submit(weekly,code,int(time.time()//3600))
        current,days=weather(x,y,int(time.time()//900))
        rows,offline,retrieved=result.result()
    return dict(country=code,weather=current,weeks=rows[-8:],offline=offline,retrieved=retrieved,
                checked=now().isoformat()),({date.fromisoformat(k):p/n for k,p,n in rows} if not offline else {},days)

def adjust(model,records,horizon,signals):
    """Test single-feature corrections against unseen weekly Ridge errors.
    Select one on training windows, then require improvement on holdout weeks."""
    if not model or not signals or model.get('seasonal',{}).get('passed'):return model
    from .local_ml import fit
    flu,temps=signals
    end=date.fromisoformat(model['as_of'])
    if (now().astimezone(ZoneInfo('Asia/Amman')).date()-end).days not in range(0,4):return model
    observations={date.fromisoformat(r['day']):r['quantity'] for r in records if r.get('in_stock') is True}
    if len(observations)<84:return model
    lag=(end-max(flu)).days if flu else 999
    def signal(day,kind):
        if kind=='flu':
            return flu.get(day-timedelta(days=lag)) if 7<=lag<=20 else None
        window=[temps.get(day-timedelta(days=i)) for i in range(1,8)]
        return sum(window)/70 if None not in window else None
    def ratio(samples,v):
        avg=sum(s[0] for s in samples)/len(samples)
        beta=sum((x-avg)*(min(2,y/p)-1) for x,y,p in samples)/(.15+sum((x-avg)**2 for x,_,_ in samples))
        return max(.8,min(1.2,1+beta*(v-avg)))
    residuals=[]
    for i in range(24,0,-1):
        origin=end-timedelta(weeks=i)
        actual=[observations.get(origin+timedelta(days=j)) for j in range(1,8)]
        if None in actual:continue
        train=[r for r in records if r['day']<=origin.isoformat()]
        trial=fit(train,7)
        if trial and trial['as_of']==origin.isoformat() and trial['daily']>=.5:
            residuals.append((origin,sum(actual)/7,trial['daily']))
    options=[]
    for k in ('flu','temperature'):
        value=signal(end,k)
        if value is None:continue
        rows=[(signal(d,k),y,p) for d,y,p in residuals if signal(d,k) is not None]
        if len(rows)<12:continue
        train=rows[:-4]
        score=sum(abs(y-p)-abs(y-p*ratio(train[:i],x)) for i,(x,y,p) in enumerate(train) if i>=5)
        if score>0:options.append((score,k,value,rows))
    if not options:return model
    _,kind,value,rows=max(options)
    old=new=wins=0
    for i in range(len(rows)-4,len(rows)):
        x,y,p=rows[i]
        a,b=abs(y-p),abs(y-p*ratio(rows[:i],x))
        old+=a;new+=b;wins+=int(b<a)
    f=ratio(rows,value)
    if wins<3 or new>=old*.95 or abs(f-1)<.01:return model
    vals=[round(v*f,3) if i<7 else v for i,v in enumerate(model['values'])]
    model.update(week=vals[:7],values=vals,daily=round(sum(vals[:horizon])/horizon,2),
        context={'kind':kind,'factor':round(f,3),'weeks':len(rows),'base':round(old/4,3),'adjusted':round(new/4,3)})
    return model
