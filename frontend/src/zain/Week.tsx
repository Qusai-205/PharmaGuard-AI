import {useEffect,useState} from 'react'
import {MapPin,RefreshCw,CloudSun,Activity,LocateFixed,CalendarDays} from 'lucide-react'
import series from './public-data.json'
type Tr=(e:string,a:string)=>string
type Loc={name:string;code:string;lat:number;lon:number;country?:string;region?:string}
const key='pg.jadara.area'
export function area(){
 try{const p=JSON.parse(localStorage.getItem(key)||'null');if(p&&/^[A-Z]{2}$/.test(p.code)&&Number.isFinite(p.lat)&&Number.isFinite(p.lon))return p as Loc}catch{}
 return null
}
export function areaHeader(){const p=area();return p?[p.code,p.lat,p.lon].join(','):'JO,,'}
export const drugs=[
 ['Liblab','35 mg/5 ml'],['Rina','5 mg'],['Rina-D','2.5 mg / 120 mg'],['Motrinex','10 mg'],['Pamol Sinus','500 mg / 30 mg'],['Pamol Cold & Flu','2 mg / 30 mg / 500 mg'],['Loratan','10 mg'],['Loratan Syrup','5 mg/5 ml'],
 ['Ophtamolol','0.5%'],['Opti-Tens','2%'],['Oprelex','0.3%'],['Dadcrome','2%']
]
export function Catalogue({t}:{t:Tr}){
 const [q,change]=useState('')
 return <details className="card pad public-data"><summary>{t('Medicine directory · Dar Al Dawa','دليل أسماء الأدوية · دار الدواء')}</summary>
 <p>{t('Manufacturer specifications only. Not local stock, price or medical advice.','الأسماء والتركيزات من المصنّع. لا تدل على توفر المنتج أو سعره ولا تتضمن نصائح علاجية.')}</p>
 <input type="search" placeholder={t('Filter by name','ابحث بالاسم التجاري')} value={q} onChange={e=>change(e.target.value)}/>
 {drugs.map(([name,dose],i)=>name.toLowerCase().includes(q.trim().toLowerCase())&&<a className="drug" dir="ltr" target="_blank" rel="noreferrer" href={'https://www.dadgroup.com/'+(i<8?'respiratory':'ophthalmology')+'/'} key={name}><b>{name}</b><span>{dose} ↗</span></a>)}</details>
}
function condition(code:number,t:Tr){
 if(code===0)return t('Clear','صافٍ')
 if(code<=3)return t('Cloud cover','غيوم')
 if(code<=48)return t('Fog','ضباب')
 if(code>=95)return t('Thunderstorms','عواصف رعدية')
 if((code>=71&&code<=77)||code>=85)return t('Snow','ثلوج')
 return t('Rain or drizzle','مطر أو رذاذ')
}
export function HistoryData({t}:{t:Tr}){
 const [i,select]=useState(8),[idx,choose]=useState(series.sales.length-1)
 const row=series.sales[idx], compare=series.sales[idx-52]
 return <details className="card pad public-data"><summary>{t('Published pharmacy sales · historical only','مبيعات صيدلية منشورة · مرجع تاريخي')}</summary>
 <p>{t('300 full weeks, 2014–2019. Preprocessed category totals from one pharmacy, including imputed missing values. Excluded from your forecasts and orders.','300 أسبوع كامل بين 2014 و2019 لصيدلية واحدة. البيانات مجمّعة حسب الفئة وعوّض الناشر بعض القيم المفقودة. لا تدخل في توقعات صيدليتك أو طلباتها.')}</p>
 <div className="week-form"><select aria-label={t('Group','الفئة')} value={i} onChange={e=>select(+e.target.value)}>{['M01AB','M01AE','N02BA','N02BE','N05B','N05C','R03 · '+t('Obstructive airway diseases','أمراض انسداد مجرى الهواء'),'R06 · '+t('Systemic antihistamines','مضادات الهيستامين الجهازية')].map((x,j)=><option value={j+1} key={x}>{x}</option>)}</select>
 <select aria-label={t('Week','الأسبوع')} value={idx} onChange={e=>choose(+e.target.value)}>{series.sales.map((r,j)=><option key={j} value={j}>{r[0]}</option>).reverse()}</select></div>
 <p>{t('Weekly sales','مجموع المبيعات الأسبوعية')} <b>{row[i]}</b> {compare&&<> · {t('52 weeks earlier','قبل 52 أسبوعاً')} <b>{compare[i]}</b></>}</p>
 <a href="https://www.kaggle.com/datasets/milanzdravkovic/pharma-sales-data" target="_blank" rel="noreferrer">Milan Zdravković · Pharma Sales Data</a> · <a href="https://creativecommons.org/licenses/by-nc/4.0/">CC BY-NC 4.0</a></details>
}
export function Week({api,t,ar,refresh,items}:{api:any;t:Tr;ar:boolean;refresh:()=>Promise<void>;items:any[]}){
 const [place,setPlace]=useState<Loc|null>(area),[q,query]=useState(''),[results,show]=useState<Loc[]>([]),[err,error]=useState(''),[info,set]=useState<any>(null),[tick,bump]=useState(0),[wait,waiting]=useState(false)
 const [lat,setLat]=useState(''),[lon,setLon]=useState(''),[code,country]=useState(place?.code||'JO')
 const save=(p:Loc|null)=>{
   if(p&&(!/^[A-Z]{2}$/.test(p.code)||!Number.isFinite(p.lat)||!Number.isFinite(p.lon)||Math.abs(p.lat)>90||Math.abs(p.lon)>180)){error(t('Check coordinates and country','تحقّق من الإحداثيات ورمز الدولة'));return}
   if(p)localStorage.setItem(key,JSON.stringify(p));else localStorage.removeItem(key)
   setPlace(p);country(p?.code||'JO');show([]);query('');set(null);error('');bump(v=>v+1)
 }
 useEffect(()=>{
   let active=true
   const run=async()=>{waiting(true)
     try{const d=await api('/week');if(active){set(d);if(items.length)await refresh()}}
     catch{if(active)set({failed:true,weeks:[]})}
     finally{if(active)waiting(false)}
   }
   run()
   const timer=setInterval(()=>{if(!document.hidden)bump(v=>v+1)},900000)
   const focus=()=>{if(!document.hidden)bump(v=>v+1)}
   document.addEventListener('visibilitychange',focus)
   return()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',focus)}
 },[tick])
 const rows=info?.weeks||[],latest=rows.at(-1),prev=rows.at(-2),w=info?.weather
 const rate=(r:any)=>100*r[1]/r[2]
 const stale=latest&&(Date.now()-Date.parse(latest[0]))/86400000>20
 const location=place?.name||t('Select your pharmacy area','حدّد موقع الصيدلية')
 const effects=items.filter(p=>p.forecast_ml?.context)
 const useGPS=()=>{if(!navigator.geolocation){error(t('Location unavailable','الموقع غير متاح'));return}
 navigator.geolocation.getCurrentPosition(r=>{setLat(r.coords.latitude.toFixed(2));setLon(r.coords.longitude.toFixed(2))},()=>error(t('Location unavailable. Use search or coordinates.','تعذّر تحديد الموقع. استخدم البحث أو الإحداثيات.')),{timeout:9000})}
 return <section className="week-view">
 <div className="week-head"><div><h1>{t('Respiratory surveillance','الأسبوع المرضي')}</h1><p>{t('Local weather and national influenza surveillance','الطقس في منطقتك وترصّد الإنفلونزا على مستوى الدولة')}</p></div><button disabled={wait} onClick={()=>bump(v=>v+1)}><RefreshCw size={17}/>{wait?t('Checking…','جارٍ التحقق…'):t('Refresh','تحديث')}</button></div>
 <section className="card pad">
 <h2><MapPin size={17}/> {location} {place&&<bdi>{place.code} · {place.lat}, {place.lon}</bdi>}</h2>
 <form className="week-form" onSubmit={async e=>{e.preventDefault();error('');show([])
 try{const a=await api('/places?q='+encodeURIComponent(q.trim())+'&lang='+(ar?'ar':'en'));show(a);if(!a.length)error(t('No match. Try another spelling or coordinates.','لا توجد نتيجة. جرّب تهجئة أخرى أو استخدم الإحداثيات.'))}catch{error(t('Search unavailable','تعذّر البحث'))}}}>
 <input type="search" required minLength={2} maxLength={80} placeholder={t('City, village or district','مدينة، قرية أو حي')} value={q} onChange={e=>query(e.target.value)}/><button>{t('Search','بحث')}</button>{place&&<button type="button" onClick={()=>save(null)}>{t('Clear','مسح')}</button>}</form>
 {results.map((x,i)=><button className="place" key={i} onClick={()=>save(x)}>{[x.name,x.region,x.country].filter(Boolean).join(' · ')} <bdi>{x.lat}, {x.lon}</bdi></button>)}
 <details><summary>{t('Use GPS or enter any coordinates','استخدام موقعي أو إدخال إحداثيات أي منطقة')}</summary>
 <p>{t('Choose the pharmacy location. Confirm the country code for national surveillance. Coordinates are rounded before saving locally and sending to Open-Meteo.','حدّد موقع الصيدلية وتأكد من رمز الدولة للرصد الوطني. نقرّب الإحداثيات لمنزلتين قبل الحفظ في المتصفح وإرسالها لخدمة الطقس.')}</p>
 <form className="week-form" onSubmit={e=>{e.preventDefault();save({name:t('Selected coordinates','الموقع المحدد'),lat:Number(Number(lat).toFixed(2)),lon:Number(Number(lon).toFixed(2)),code})}}>
 <button type="button" onClick={useGPS}><LocateFixed size={16}/>{t('My location','موقعي')}</button>
 <input required type="number" step="any" min="-90" max="90" placeholder={t('Latitude','خط العرض')} value={lat} onChange={e=>setLat(e.target.value)}/>
 <input required type="number" step="any" min="-180" max="180" placeholder={t('Longitude','خط الطول')} value={lon} onChange={e=>setLon(e.target.value)}/>
 <label>ISO <input required maxLength={2} value={code} onChange={e=>country(e.target.value.toUpperCase())}/></label><button>{t('Apply','اعتماد')}</button></form></details>
 {err&&<p role="alert">{err}</p>}</section>
 <div className="week-grid" aria-live="polite">
 <article className="card pad"><CloudSun/><h2>{t('Weather','حالة الطقس')}</h2>
 {w?<><strong dir="ltr">{w.temperature_2m} °C</strong><p>{condition(w.weather_code,t)} · {t('Humidity','الرطوبة')} <bdi>{w.relative_humidity_2m}%</bdi></p><bdi>{w.time.replace('T',' ')} · {w.zone}</bdi></>:<p>{!place?t('Choose a location above','اختر الموقع أعلاه'):wait?t('Checking…','جارٍ التحقق…'):t('Recent weather unavailable','لم تتوفر قراءة حديثة للطقس')}</p>}
 <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo · GeoNames ↗</a></article>
 <article className="card pad"><Activity/><h2>{t('Influenza · national','الإنفلونزا · رصد وطني')} · {place?.code||'JO'}</h2>
 {latest?<><strong dir="ltr">{rate(latest).toFixed(1)}%</strong>
 <p>{latest[1]} {t('positive specimens out of','عينة إيجابية من أصل')} {latest[2]} · {t('Week starting','الأسبوع الذي بدأ في')} <bdi>{latest[0]}</bdi></p>
 {prev&&Date.parse(latest[0])-Date.parse(prev[0])===604800000&&<p>{t('Change in percentage points','التغيّر بالنقاط المئوية')} <bdi dir="ltr">{(rate(latest)-rate(prev)).toFixed(1)}</bdi></p>}
 {(stale||info.offline)&&<b className="old">{t('Archive only · excluded from current adjustments','بيانات أرشيفية · مستبعدة من التعديل الحالي')}</b>}</>:<p>{wait?t('Checking…','جارٍ التحقق…'):t('No comparable sentinel data','لا تتوفر بيانات ترصّد قابلة للمقارنة')}</p>}
 <a href="https://www.who.int/tools/flunet" target="_blank" rel="noreferrer">WHO FluNet ↗</a></article></div>
 <div className="model-info"><b>{t('How it affects orders','كيف يؤثر على طلب الشراء؟')}</b>
 <p>{t('The percentage refers to tested sentinel samples, not population prevalence or local cases. Reporting is weekly and may lag.','النسبة تخصّ العينات المفحوصة في مواقع الترصّد، ولا تمثّل نسبة المصابين بالسكان أو حالات الحي. التقارير أسبوعية وقد تتأخر.')}</p>
 {effects.length?effects.map(p=><p key={p.sku}>{p.name} · {p.forecast_ml.context.kind==='flu'?t('Influenza','الإنفلونزا'):t('Temperature','الحرارة')} × {p.forecast_ml.context.factor}</p>):<p>{t('No external adjustment justified by the available pharmacy history.','لا يوجد تعديل خارجي مدعوم بسجل مبيعات كافٍ وتحسّن مثبت في الاختبار.')}</p>}
 {info?.checked&&<small>{t('Last check · Amman','آخر تحقّق · عمّان')} <bdi>{new Date(info.checked).toLocaleString('en-GB',{timeZone:'Asia/Amman'})}</bdi></small>}</div>
 {rows.length>0&&<details className="card pad"><summary><CalendarDays size={17}/> {t('Weekly records','سجل الأسابيع')}</summary>{rows.slice().reverse().map((r:any)=><p dir="ltr" key={r[0]}>{r[0]} · {r[1]} / {r[2]} · {rate(r).toFixed(1)}%</p>)}</details>}
 <HistoryData t={t}/><Catalogue t={t}/></section>
}
