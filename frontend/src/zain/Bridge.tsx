import {useMemo,useState} from 'react'
import {HistoryData} from './Week'
import {SimulatorView} from './components/SimulatorView'
import type {Product} from './inventory-engine.js'
import {CalendarClock,ChevronDown} from 'lucide-react'
type T=(e:string,a:string)=>string
export function Expiry({overview,t}:{overview:any;t:T}){
 if(!overview)return null
 const noticeDays=overview.settings.expiry_days
 const today=overview.local_day||overview.as_of.slice(0,10)
 const rows=overview.items.flatMap((p:any)=>p.batches.map((b:any)=>({...b,name:p.name,days:Math.round((Date.parse(b.expiry)-Date.parse(today))/86400000)}))).filter((b:any)=>b.quantity>0&&b.days<=noticeDays).sort((a:any,b:any)=>a.days-b.days)
 if(!rows.length)return null
 return <details className="expiry-strip"><summary><CalendarClock size={20}/><strong>{t('Expiry alerts','تنبيهات الصلاحية')} · {rows.length}</strong><span>{t('Expired or due within','منتهية أو تنتهي خلال')} {noticeDays} {t('days','يومًا')}</span><ChevronDown size={17}/></summary>
 {rows.map((b:any)=><p key={b.id}><b>{b.name}</b> · {b.id} · {b.quantity} {t('units','وحدة')} · <bdi>{b.expiry}</bdi> {b.days<0?t('Expired','منتهية'):b.days===0?t('Today','اليوم'):''}</p>)}</details>
}
export function Simulation({overview,suppliers,t,ar}:{overview:any;suppliers:any;t:T;ar:boolean}){
 const [version,change]=useState(0)
 const products=useMemo<Product[]>(()=>overview.items.map((p:any)=>({
   id:p.sku,nameAr:p.name,nameEn:p.name,category:p.category,safetyStock:p.minimum,stockCostJod:p.cost,
   synthetic:overview.demo,onHand:p.available,serverDaily:p.daily,projection:p.projection,
   batches:p.batches.filter((b:any)=>b.expiry>=overview.local_day).map((b:any)=>({id:b.id,quantity:b.quantity,expiresOn:b.expiry,unitCostJod:p.cost})),
   pendingReceipts:p.pending?[{id:'pending-'+p.sku,quantity:p.pending,arrivesOn:overview.local_day}]:[],
   offers:(suppliers?.offers||[]).filter((o:any)=>o.sku===p.sku).map((o:any)=>({
     id:o.id,supplier:o.supplier,stockUnits:o.stock,minUnits:o.min_order,leadDays:o.lead_days,
     bonusUnits:o.bonus_units,bonusBuy:o.bonus_every,unitPriceJod:o.price,discountPct:o.discount??0,
     origin:overview.demo&&/^PG-\d+-S-0[123]$/.test(o.id)?undefined:'manual'})),
   sales:p.sales.map((s:any)=>({units:s.quantity,date:s.day,stockout:s.in_stock===false}))
 })),[overview,suppliers])
 const active=overview.items.filter((p:any)=>p.forecast_ml?.seasonal?.factors.some((v:any)=>v!=null))
 return <div className="zin"><div className="model-info">
 <strong>{t('Demand from this pharmacy','الطلب من سجل هذه الصيدلية')}</strong>
 <p>{active.length?t('Same weeks in prior years improved historical estimates for','حسّنت أسابيع المواسم السابقة تقدير الطلب تاريخياً لهذه الأصناف')+' '+active.map((p:any)=>p.name).join('، '):t('Using recorded sales. There is insufficient evidence for an annual adjustment.','نعتمد المبيعات المسجّلة. لم يثبت تحسّن التوقع بتعديل موسمي سنوي بعد.')}</p>
 <small>{t('Known stockouts are excluded. No disease or location assumptions.','نستبعد أيام النفاد المعروفة. لا نفترض انتشار مرض بناءً على المنطقة.')} {overview.items.some((p:any)=>p.pending>0)&&t('Undated pending orders are assumed available at the start.','تفترض المحاكاة توفّر الطلبيات المعلّقة غير المؤرخة في بداية الفترة.')}</small></div>
  {overview.items.filter((p:any)=>p.forecast_ml?.context).map((p:any)=><p key={p.sku}>{p.name} · {p.forecast_ml.context.kind==='flu'?t('Influenza','الإنفلونزا'):t('Temperature','الحرارة')} × {p.forecast_ml.context.factor} · {t('Mean error over 4 test weeks','متوسط الخطأ في 4 أسابيع اختبار')} <bdi dir="ltr">{p.forecast_ml.context.base} → {p.forecast_ml.context.adjusted}</bdi></p>)}
 {products.length===0?<HistoryData t={t}/>:suppliers?<SimulatorView products={products} lang={ar?'ar':'en'} defaults={{budgetJod:overview.settings.budget,horizonDays:Math.min(84,overview.settings.horizon)}} draftsVersion={version} onDraftSaved={()=>change(v=>v+1)}/>:<p>{t('Waiting for supplier data','بانتظار بيانات الموردين')}</p>}</div>
}
