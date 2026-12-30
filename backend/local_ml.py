"""Small CPU-only models. No internet, keys or user data in training files."""
import math,re,unicodedata
from collections import Counter
from datetime import date,timedelta
from functools import lru_cache

# Character-level TF-IDF nearest neighbours on bilingual intent examples.
EXAMPLES={
 "stock": "توقع النواقص|كميات ستنفد قريبا|ادوية تنفد خلال الاسبوع|ايش قربت تخلص|الى متى يكفيني المخزون|طلب نواقص|نفاذ الكمية|شو لازم اطلب اليوم|شو قرب يخلص|ايش ناقص بالصيدلية|نفاد الكميات|المواد اللي رح تخلص|ناقصني بضاعة|جهز طلبية للمورد|خطة شراء|مخاطر نقص المخزون|كم علبة اشتري|طلبات التوريد|اعادة تعبئة|بدي اشتري ادوية|مواد على وشك النفاد|شو رح ينقص الاسبوع الجاي|what should I order|stock shortage|stockouts|running out of stock|replenish inventory|buy supplies|restock|purchase plan|low stock|reorder supplies",
 "expiry":"راجع مخاطر الصلاحية|متى بتنتهي صلاحيتها|شو رح ينتهي|قرب ينتهي تاريخه|منتهي الصلاحية|مواد بتنتهي قريب|التشغيلات المنتهية|خسائر انتهاء الصلاحية|ما سينتهي هذا الشهر|ايش قرب يخرب|تاريخ الانتهاء|تشغيلات منتهية|مدة الصلاحية المتبقية|توشك على الانتهاء|قرب تاريخها|خلصت صلاحيته|قربت تخلص صلاحيته|expiry risks|review near expiry products|expiring soon|expired batches|shelf life|expiration dates|about to expire|short dated items",
 "stagnant":"ما بتتحرك|مش عم تنباع|ما بتنباع|شو ما بتحرك|ايش مش ماشي|ما عليه طلب|بضاعة راكدة|المخزون الراكد|بطء الحركة|اصناف بطيئة البيع|ادوية مبيعاتها ضعيفة|مواد نايمة على الرف|اقل الاصناف مبيعا|بضاعة ما انباعت|ايش مكدس|slow moving items|unsold products|stagnant inventory|dead stock|no sales|not selling|least popular|inventory turnover",
 "all":"راجع جميع مخاطر المخزون وجهز خطة شراء|مراجعة شاملة|شوفلي كل المشاكل|اعطيني ملخص|فحص كامل|كل المخاطر|تقرير عن الصيدلية|حلل وضع الصيدلية|راجع الكل|نظرة عامة|review all inventory risks and prepare a purchase plan|full review|check everything|all risks|overview|complete report|summary"
}
def features(s):
    s=''.join(c for c in unicodedata.normalize('NFKD',s.lower()) if not unicodedata.combining(c))
    stop=set("اي ايش شو شوفلي من في عندي الصيدلية بالصيدلية للصيدلية ادوية الادوية اصناف الاصناف اللي the in of my pharmacy items products".split())
    w=re.findall(r'\w+',s)
    return Counter(t[i:i+n] for word in w if word not in stop for t in [' '+word+' '] for n in (3,4,5) for i in range(len(t)-n+1))

def vector(x,idf):
    v={k:math.sqrt(n)*idf[k] for k,n in x.items() if k in idf}
    norm=math.sqrt(sum(a*a for a in v.values())) or 1
    return {k:a/norm for k,a in v.items()}

@lru_cache(maxsize=1)
def index():
    docs=[(label,features(s)) for label,items in EXAMPLES.items() for s in items.split('|')]
    df=Counter(k for _,x in docs for k in x)
    idf={k:1+math.log((len(docs)+1)/(n+1)) for k,n in df.items()}
    return idf,[(label,vector(x,idf)) for label,x in docs]

def intent(text):
    idf,docs=index()
    q=vector(features(text),idf)
    ranks=sorted(((sum(q.get(k,0)*a for k,a in x.items()),label) for label,x in docs),reverse=True)
    score,label=ranks[0]
    second=max(s for s,y in ranks if y!=label)
    # Similarity is not a calibrated probability. Abstain on ambiguous requests.
    return (label if score>=.32 and score-second>=.07 else 'all'),round(score,3)

def usable(sales):
    # Legacy observations with no availability evidence retain their original meaning.
    return [r for r in sales if r.get("in_stock") is not False]

def fit(sales,horizon,outages=()):
    """Regularized day-of-week regression with a recency-weighted intercept.
    Each weekday coefficient shrinks towards the pooled mean (ridge penalty 1).
    Input is reverse chronological. Never manufacture observations for gaps.
    """
    if len(sales)<28:return None
    rows=usable(sales)[:84]
    if len(rows)<28:return None
    try:
        excluded={date.fromisoformat(d) for d in outages}
        excluded.update(date.fromisoformat(r["day"]) for r in sales if r.get("in_stock") is False)
        dates=[date.fromisoformat(r["day"]) for r in rows]
        last=max(excluded|{dates[0]})
        ages=[(last-d).days for d in dates]
        if ages[-1]>=365 or ages!=sorted(set(ages)):return None
        if any(last-timedelta(days=i) not in excluded and i not in ages for i in range(ages[-1])):return None
    except (ValueError,TypeError,KeyError):return None
    y=[float(r['quantity']) for r in rows]
    if sum(q>0 for q in y)<4:return None
    # Robust training: bound isolated spikes only in the fitted series.
    cap=max(1,sorted(y)[math.floor(.95*(len(y)-1))]*1.5)
    n=[0.]*7;total=[0.]*7
    for i,q in zip(ages,y):
        w=.5**(i/35);day=(last.weekday()-i)%7
        n[day]+=w;total[day]+=w*min(q,cap)
    bias=sum(s/(a+1) for s,a in zip(total,n))/sum(a/(a+1) for a in n)
    means=[(s+bias)/(a+1) for s,a in zip(total,n)]
    values=[round(means[(last.weekday()+i+1)%7],3) for i in range(max(7,horizon))]
    return dict(method="weekday_ridge",rows=len(rows),as_of=last.isoformat(),daily=round(sum(values[:horizon])/horizon,2),week=values[:7],values=values)

def seasonal_fit(sales, horizon, outages=()):
    """Gate a 52-week seasonal adjustment against the existing weekday model.
    Only known in-stock sales from this SKU and pharmacy count as seasonal evidence.
    No medical inference, geography multipliers or external patient data.
    """
    blocked=set(outages)
    records=[r for r in sales if r['day'] not in blocked or r.get('in_stock') is False]
    model=fit(records,horizon,blocked)
    if not model or len(records)<100:
        return model
    end=date.fromisoformat(model['as_of'])
    observed={date.fromisoformat(r['day']):r['quantity'] for r in records
              if r.get('in_stock') is True and r['day'] not in blocked}
    if not observed or (end-min(observed)).days<390:
        return model

    def mean(start,days,minimum):
        values=[observed[start+timedelta(days=i)] for i in range(days)
                if start+timedelta(days=i) in observed]
        return sum(values)/len(values) if len(values)>=minimum else None

    def multiplier(start):
        ratios=[]
        for year in (1,2):
            prior=start-timedelta(weeks=52*year)
            week=mean(prior,7,5)
            baseline=mean(prior-timedelta(days=28),28,21)
            if week is not None and baseline and baseline>=0.25:
                ratios.append(week/baseline)
        if not ratios:return None
        # Partial pooling and conservative bounds limit one-off promotions.
        return min(1.45,max(.7,(1+sum(ratios))/(1+len(ratios))))

    # Rolling origin: compare against the exact previous model on unseen weeks.
    base=adjusted=0.
    count=wins=weeks=0
    for lag in range(8,0,-1):
        start=end+timedelta(days=1-7*lag)
        factor=multiplier(start)
        if factor is None:continue
        cut=start.isoformat()
        trial=fit([r for r in records if r['day']<cut],7,[d for d in blocked if d<cut])
        if not trial or trial['as_of']!=(start-timedelta(days=1)).isoformat():continue
        pairs=[(v,observed[d]) for i,v in enumerate(trial['week'])
               if (d:=start+timedelta(days=i)) in observed]
        if len(pairs)<5:continue
        a=sum(abs(v-y) for v,y in pairs)
        b=sum(abs(v*factor-y) for v,y in pairs)
        base+=a; adjusted+=b; wins+=int(b<a); weeks+=1; count+=len(pairs)
    if weeks<4:return model
    passed=base>0 and adjusted<=.95*base and wins>weeks/2
    factors=[multiplier(end+timedelta(days=1+7*i)) if passed else None
             for i in range((len(model['values'])+6)//7)]
    model['seasonal']={'test_days':count,'base_mae':round(base/count,3),
                       'adjusted_mae':round(adjusted/count,3),'passed':passed,
                       'factors':[round(f,4) if f is not None else None for f in factors]}
    if passed and any(f is not None for f in factors):
        values=[round(v*(factors[i//7] or 1),3) for i,v in enumerate(model['values'])]
        model.update(week=values[:7],values=values,daily=round(sum(values[:horizon])/horizon,2))
    return model
