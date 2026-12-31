import {useState} from 'react'
import type {Product,StrategyResult} from './zain/inventory-engine.js'
type T=(en:string,ar:string)=>string
type Props={items:any[],t:T}
export function Idle({items,t}:Props){
 const rows=items.filter(p=>p.idle_stage).sort((a,b)=>b.idle_days-a.idle_days)
 return <details className="card pad pg-panel" open={rows.length>0}>
 <summary>{t('Idle inventory','المخزون الراكد')} · {rows.length} · {rows.reduce((v,p)=>v+p.idle_value,0).toFixed(2)} {t('JOD at cost','د.أ بالتكلفة')}</summary>
 <p>{t('30 / 60 / 90 days. Only complete, consecutive in-stock days with recorded zero sales count. Gaps reset the count.','30 / 60 / 90 يومًا. نحتسب الأيام الكاملة المتتالية بتوفّر مثبت ومبيعات صفرية مسجّلة. ينقطع العدّ عند غياب البيانات أو النفاد.')}</p>
 {rows.map(p=><div className="finding" key={p.sku}><div><strong>{p.name} · {p.idle_days} {t('days','يومًا')} · {p.idle_value.toFixed(2)} {t('JOD','د.أ')}</strong>
 <p>{p.idle_stage===90?t('90+ · Review eligibility for supplier return.','90+ · راجع شروط الإرجاع للمورّد.'):p.idle_stage===60?t('60+ · Revisit the minimum and check pending orders.','60+ · راجع الحد الأدنى والطلبات المعلّقة.'):t('30+ · Verify counts and review before reordering.','30+ · طابق الرصيد وراجع الحاجة قبل إعادة الطلب.')}</p></div></div>)}
 </details>
}
export function Delta({delta,t}:{delta:any,t:T}){
 if(!delta)return null
 const names:Record<string,string>={available:'الرصيد',usable:'القابل للاستخدام',daily:'الطلب اليومي',minimum:'الأمان',pending:'المعلّق',need:'الاحتياج',stock:'رصيد المورد',supplier:'المورد',quantity:'الكمية',bonus:'البونص',price:'السعر',cost:'الإجمالي',lead_days:'التوريد بالأيام',horizon:'أيام التخطيط',budget:'الميزانية'}
 return <section className="card pad pg-panel"><strong>{t('Automatic review','المراجعة التلقائية')} · {delta.previous||t('First plan','أول خطة')}</strong>
 {delta.previous&&!delta.changes.length&&<p>{t('Order lines unchanged','لم تتغيّر بنود الطلب')}</p>}
 {delta.changes.map((r:any)=><div key={r.sku}><h4>{r.name}</h4>{[...r.keys,...r.factors].map((k:string)=><span key={k}>{t(k,names[k])} <bdi dir="ltr">{r.before[k]??'—'} → {r.after[k]??'—'}</bdi>　</span>)}
 <p>{!r.after.name?t('No longer in risk list','خرج من قائمة المخاطر'):!r.before.name?t('New risk','دخل قائمة المخاطر'):r.factors.length?t('Planning inputs changed as shown above.','تغيّرت مدخلات التخطيط المبيّنة أعلاه.'):t('Check competing priorities and supplier terms.','راجع أولويات الأصناف الأخرى وشروط العروض.')}</p></div>)}</section>
}
export function BatchManager({items,t,remove}:Props&{remove:(ids:string[])=>Promise<void>}){
 const [ids,set]=useState<string[]>([])
 return <details className="card pad pg-panel"><summary>{t('Remove batches','حذف تشغيلات محدّدة')}</summary>
 <p>{t('Sales history stays intact. Removing the last batch hides the item unless an order is pending.','يبقى سجل المبيعات. يختفي الصنف عند حذف آخر تشغيلة ما لم يكن هناك طلب معلّق.')}</p>
 <div style={{maxHeight:230,overflow:'auto'}}>{items.flatMap(p=>p.batches.map((b:any)=><label key={b.id} style={{display:'block'}}><input type="checkbox" checked={ids.includes(b.id)} onChange={e=>set(e.target.checked?[...ids,b.id]:ids.filter(v=>v!==b.id))}/> {p.name} · {b.id} · {b.quantity}</label>))}</div>
 <button className="btn secondary" disabled={!ids.length} onClick={async()=>{if(confirm(t('Remove selected batches?','تأكيد حذف التشغيلات المحددة؟')+' '+ids.length)){await remove(ids);set([])}}}>{t('Remove selected','حذف المحدّد')} ({ids.length})</button></details>
}
export function Exposure({products,plans,lang,selected}:{products:Product[],plans:StrategyResult[],lang:string,selected:string}){
 const t:T=(e,a)=>lang==='ar'?a:e
 const [prices,set]=useState<Record<string,string>>({})
 const missingHistory=products.some(p=>!p.sales.some(s=>!s.stockout))
 const priced=products.filter(p=>plans.some(s=>s.lines.some(l=>l.productId===p.id&&l.unmetUnits>1e-8)))
 function risk(s:StrategyResult){
  let sales=0,margin=0,missing=0
  const lines=new Map(s.lines.map(l=>[l.productId,l]))
  for(const p of priced){
   const units=lines.get(p.id)?.unmetUnits||0,raw=prices[p.id],price=Number(raw)
   if(units<1e-8)continue
   if(!raw||!Number.isFinite(price)||price<0||p.stockCostJod==null){missing++;continue}
   sales+=units*price; margin+=units*(price-p.stockCostJod)
  }
  return {sales,margin,missing}
 }
 const now=risk(plans.find(p=>p.id==='buyNow')!),later=risk(plans.find(p=>p.id==='defer')!)
 if(missingHistory)return <p className="model-info">{t('Financial exposure is unavailable until each product has sales observations.','لا يمكن حساب إجمالي الفاقد المالي حتى يتوفر سجل مبيعات لكل صنف.')}</p>
 return <details className="panel pg-panel" style={{padding:20}}><summary>{t('Sales and gross profit at risk','المبيعات والربح الإجمالي المعرّضان للفقد')}</summary>
 <p>{t('Session prices in JOD. Unmet units × selling price or (selling price − inventory unit cost). Assumes no substitution or later recovery.','أدخل أسعار البيع بالدينار لهذه الجلسة. نضرب العجز المتوقع بسعر البيع للمبيعات، وبفرق سعر البيع وتكلفة الوحدة للربح الإجمالي. نفترض عدم التعويض ببديل أو شراء لاحق.')}</p>
 <div className="scenario-input-grid">{priced.map(p=><label key={p.id}>{lang==='ar'?p.nameAr:p.nameEn}<input type="number" min="0" step="0.001" value={prices[p.id]??''} placeholder={t('Selling price','سعر البيع')} onChange={e=>set({...prices,[p.id]:e.target.value})}/></label>)}</div>
 {plans.map(s=>{const r=risk(s);return <p key={s.id}><b>{s.id===selected?'● ':''}{s.label[lang==='ar'?'ar':'en']}</b> · {r.missing?t('Missing prices','أسعار ناقصة')+' ('+r.missing+')':t('Sales','مبيعات')+' '+r.sales.toFixed(2)+' · '+t('Gross profit','ربح إجمالي')+' '+r.margin.toFixed(2)}</p>})}
 {!now.missing&&!later.missing&&<strong>{t('Additional exposure from delay vs buying now, sales / gross profit','فارق التعرّض عند التأجيل مقارنة بالشراء الآن، مبيعات / ربح إجمالي')} <bdi dir="ltr">{(later.sales-now.sales).toFixed(2)} / {(later.margin-now.margin).toFixed(2)}</bdi> {t('JOD','د.أ')}</strong>}</details>
}
