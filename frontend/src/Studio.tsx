import React,{useState} from 'react'
import Papa from 'papaparse'
import {Wallet,ArrowLeftRight,CalendarDays,MessagesSquare,Plug,Download} from 'lucide-react'
import {Stock,Offer,exposure,matchRequests,simulate,quotes,round} from './planning'
import './studio.css'
type T=(en:string,ar:string)=>string
type Props={items:Stock[];offers:Offer[]|undefined;horizon:number;windowDays:number;today:string;t:T;commit:(file:File)=>Promise<void>;demo:boolean}
const icons=[Wallet,ArrowLeftRight,CalendarDays,MessagesSquare,Plug]
const requestExample='pharmacy,sku,quantity\nBranch B,PG-109,35\nBranch C,PG-109,80'
const offerExample='sku,supplier,price,discount,stock,lead_days,min_order,bonus_every,bonus_units\nPG-101,Demo A,2.5,10,130,2,1,10,1\nPG-101,Demo B,2.2,5,150,2,1,0,0'
const posExample='رمز الصنف,اسم الصنف,الفئة,التكلفة,حد الأمان,التشغيلة,الرصيد,الصلاحية,مبيعات اليوم\nPOS-501,صابون يدين,نظافة,1.25,5,EX-501,12,2029-01-31,2'
const keys=['sku','name','category','cost','minimum','batch_id','quantity','expiry','daily_sales']
const aliases=[['barcode','code','رمز الصنف','باركود'],['product','اسم الصنف','الاسم'],['الفئة','group'],['unit_cost','التكلفة'],['min','حد الأمان','الحد الأدنى'],['batch','lot','التشغيلة'],['qty','stock','الرصيد','الكمية'],['expiration','الصلاحية','تاريخ الانتهاء'],['مبيعات اليوم','sales_today']]
const str=(v:unknown)=>String(v??'').trim()
const number=(x:string,max=1e7)=>{if(!/^\d+(\.\d+)?$/.test(x)||+x>max)throw Error();return +x}
const int=(x:string,min=0,max=1e7)=>{const n=number(x,max);if(!Number.isInteger(n)||n<min)throw Error();return n}
function parse(text:string){
 const a=Papa.parse<string[]>(text.replace(/^\uFEFF/,''),{skipEmptyLines:'greedy',delimitersToGuess:[',',';','\t']})
 const header=a.data.shift()?.map(str)||[]
 if(a.errors.length||header.some(h=>!h)||new Set(header).size!==header.length||!a.data.length||a.data.length>500||a.data.some(row=>row.length!==header.length))throw Error()
 return {header,rows:a.data.map(row=>Object.fromEntries(header.map((h,i)=>[h,str(row[i])])))}
}
function download(content:string,name:string){
 const url=URL.createObjectURL(new Blob(['\uFEFF',content],{type:'text/csv;charset=utf-8'}))
 const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000)
}
function Table({head,children}:{head:string[];children:React.ReactNode}){
 return <div className="table-wrap"><table><thead><tr>{head.map((h,i)=><th key={i}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>
}
function Upload({t,example,read,title}:{t:T;example:string;read:(data:ReturnType<typeof parse>)=>void;title:string}){
 const [status,set]=useState('')
 async function change(file:File){
  try{if(file.size>2000000)throw Error();const data=parse(await file.text());read(data);set(t('Loaded rows','الصفوف المقروءة')+' · '+data.rows.length)}
  catch{set(t('File rejected. Check the sample format. Previous data unchanged.','رُفض الملف. راجع صيغة النموذج. البيانات السابقة لم تتغيّر.'))}
 }
 return <div className="intake"><label>{title} · CSV<input aria-label={title} type="file" accept=".csv" onChange={e=>{const f=e.target.files?.[0];if(f)change(f);e.target.value=''}}/></label>
 <button className="btn secondary" onClick={()=>download(example.split('\n')[0],'template-'+example.split(',')[0]+'.csv')}><Download size={16}/>{t('Download template','تنزيل قالب')}</button><small role="status">{status}</small></div>
}
function Num({label,value,on,max,min=0}:{label:string;value:number;on:(v:number)=>void;max:number;min?:number}){
 return <label>{label}<input type="number" min={min} max={max} value={value} onChange={e=>on(Math.min(max,Math.max(min,Math.floor(Number(e.target.value)))))}/></label>
}
function POS({t,commit,items}:Pick<Props,'t'|'commit'|'items'>){
 const [data,setData]=useState<ReturnType<typeof parse>>(),[map,setMap]=useState<string[]>([]),[msg,setMsg]=useState(''),[busy,wait]=useState(false)
 function load(d:ReturnType<typeof parse>){setData(d);setMsg('');setMap(keys.map((k,i)=>d.header.find(h=>[k,...aliases[i]].includes(h.toLowerCase()))||''))}
 const active=map.filter(Boolean)
 const ready=data&&map.slice(0,8).every(Boolean)&&new Set(active).size===active.length
 const rows=data?.rows.map(row=>map.map(h=>row[h]||''))||[]
 const overlaps=rows.filter(r=>items.some(p=>p.sku===r[0])).length
 async function submit(){
  wait(true);setMsg('')
  try{
   const seen=new Set(),metadata=new Map()
   for(const row of rows){
    const [sku,,,cost,min,batch,qty,date,sales]=row
    if(row.slice(0,8).some(x=>!x)||row.some(x=>/^[=+@-]/.test(x)||x.length>150)||seen.has(batch)||!/^\d{4}-\d\d-\d\d$/.test(date)||new Date(date).toISOString().slice(0,10)!==date)throw Error()
    number(cost);int(min);int(qty);if(sales)int(sales)
    const info=JSON.stringify([...row.slice(1,5),sales]);if(metadata.has(sku)&&metadata.get(sku)!==info)throw Error()
    metadata.set(sku,info);seen.add(batch)
   }
   await commit(new File([Papa.unparse([keys,...rows])],'pos-mapped.csv',{type:'text/csv'}))
   setMsg(t('Inventory updated','تم تحديث المخزون'));setData(undefined)
  }catch{setMsg(t('Import failed. Verify IDs, dates, quantities and duplicate rows.','تعذّر الاستيراد. راجع الرموز والتواريخ والكميات والتكرار.'))}finally{wait(false)}
 }
 return <><p>{t('Map a POS inventory export. Only mapped columns are imported. Dates use YYYY-MM-DD. Use anonymous synthetic data only.','طابق أعمدة ملف المخزون من برنامج الصيدلية. نستورد الأعمدة المحددة فقط. صيغة التاريخ YYYY-MM-DD. استخدم بيانات تجريبية دون معلومات شخصية.')}</p>
 <Upload t={t} title={t('POS export','ملف نقاط البيع')} example={posExample} read={load}/>
 {data&&<><div className="mapping">{keys.map((k,i)=><label key={k}>{t(k,aliases[i].find(a=>/[ء-ي]/.test(a))||k)} {i===8?t('(optional)','(اختياري)'):''}<select value={map[i]} onChange={e=>setMap(map.map((v,j)=>i===j?e.target.value:v))}><option value="">—</option>{data.header.map(h=><option key={h}>{h}</option>)}</select></label>)}</div>
 {ready?<><Table head={keys}>{rows.slice(0,3).map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j}>{v}</td>)}</tr>)}</Table>
 <p>{t('Matching SKU rows','صفوف برموز موجودة')} · {overlaps} / {rows.length} — {t('Matching batches will be updated. Other batches stay unchanged.','التشغيلات المتطابقة ستتحدث، وباقي التشغيلات ستبقى كما هي.')}</p>
 <button className="btn primary" disabled={busy} onClick={submit}>{t('Confirm import','تأكيد الاستيراد')}</button></>:<p>{t('Assign each required field to a distinct column.','اختر عمودًا مختلفًا لكل حقل مطلوب.')}</p>}</>}
 <p role="status">{msg}</p></>
}
export default function Studio({items,offers,horizon,windowDays,today,t,commit,demo}:Props){
 const [tab,choose]=useState(0),[rate,setRate]=useState(50),[cash,setCash]=useState(500),[delay,setDelay]=useState(7)
 const [requests,setRequests]=useState(()=>demo?parse(requestExample).rows.map(r=>({pharmacy:r.pharmacy,sku:r.sku,quantity:+r.quantity})):[])
 const [custom,setCustom]=useState<Offer[]|null>(null),[sku,setSku]=useState(items.find(p=>p.sku==='PG-101')?.sku||items[0]?.sku),[qty,setQty]=useState(50),[ask,setAsk]=useState(5),[selected,select]=useState(''),[approval,approve]=useState('')
 const money=(x:number)=>x.toFixed(2)+t(' JOD',' د.أ')
 const names=[t('Capital recovery','استرداد رأس المال'),t('Stock matching','مطابقة الفائض'),t('Buy or wait','اشتري أم أنتظر؟'),t('Negotiate','التفاوض'),t('POS import','ربط البرامج')]
 const capital=items.map(p=>exposure(p,horizon)).filter(x=>x.frozen||x.risk).sort((a,b)=>b.value-a.value)
 const total=(k:'frozen'|'risk'|'candidates')=>capital.reduce((sum,x)=>sum+x[k]*x.p.cost,0)
 const matches=matchRequests(items,requests,horizon,today)
 const simulation=simulate(items,offers||[],cash,horizon,delay,today)
 const [retail,setRetail]=useState<Record<string,string>>({})
 const riskRows=simulation.lines.filter(x=>x.now.shortage||x.later.shortage)
 const complete=simulation.lines.every(x=>x.p.observations>0)&&riskRows.every(({p})=>retail[p.sku]&&Number.isFinite(+retail[p.sku])&&+retail[p.sku]>=0)
 const loss=(period:'now'|'later',gross:boolean)=>riskRows.reduce((v,x)=>v+x[period].shortage*(Number(retail[x.p.sku])-(gross?x.p.cost:0)),0)
 const choices=custom||offers||[]
 const item=items.find(p=>p.sku===sku)
 const bids=item?quotes(item,choices,qty):[]
 const bid=bids.find(b=>b.id===selected)||bids[0]
 const msg=bid&&item?[t('Demo · Request for quotation only','تجربة · طلب عرض سعر فقط'),bid.supplier,item.name+' · '+item.sku,t('Paid units','وحدات مدفوعة')+' '+bid.paid+' + '+(bid.units-bid.paid)+' '+t('free','مجانًا'),t('Current total','المبلغ الحالي')+' '+money(bid.cost),t('Can you offer an additional discount of','هل يمكنكم تقديم خصم إضافي قدره')+' '+ask+'% '+t('for a total of','بإجمالي')+' '+money(round(bid.cost*(1-ask/100)))+'؟',t('Please confirm availability, expiry and delivery. This is not an order.','يرجى تأكيد التوفر والصلاحية وموعد التسليم. لا يُعد هذا طلب شراء.')].join('\n'):''
 const card=(label:string,value:string)=> <div className="studio-stat"><span>{label}</span><strong>{value}</strong></div>
 const product=t('Product','الصنف'),units=t('Units','الوحدات'),supplier=t('Supplier','المورد')
 return <section className="studio">
 <div className="page-heading"><div><h1>{t('Financial decisions','القرارات المالية')}</h1><p>{t('Planning estimates · no automatic transactions','تقديرات للتخطيط · لا تنفيذ تلقائي للمعاملات')}</p></div></div>
 <div className="studio-nav">{names.map((name,i)=>{const Icon=icons[i];return <button key={i} aria-pressed={tab===i} onClick={()=>{choose(i);approve('')}}><Icon size={19}/>{name}</button>})}</div>
 <section className="card pad"><h2>{names[tab]}</h2>
 {tab===0&&<>
 <p>{t('Stagnant stock and expiry exposure can overlap. The scenario counts each unit once and reserves expected demand and safety stock.','قد تتداخل قيمة الراكد مع مخاطر الصلاحية. يحسب السيناريو كل وحدة مرة واحدة ويحتفظ بطلب فترة التغطية ومخزون الأمان.')}</p>
 <div className="studio-stats">{card(t('Stagnant at cost','قيمة الراكد بالتكلفة'),money(total('frozen')))}{card(t('Expected unsold by expiry','فائض متوقع عند الانتهاء')+' · '+windowDays+t('d',' يومًا'),money(total('risk')))}{card(t('Illustrative recovery','استرداد افتراضي'),money(total('candidates')*rate/100))}</div>
 <div className="studio-row"><Num label={t('Assumed recovery %','نسبة الاسترداد المفترضة %')} value={rate} on={setRate} max={100}/><b>{money(total('candidates'))} × {rate}%</b></div>
 <p>{t('Assumption only. No supplier commitment or realized savings. Items with fewer than 14 observations are excluded from recovery.','هذه فرضية دون التزام من المورد أو توفير محقق. نستبعد من الاسترداد الأصناف بأقل من ١٤ مشاهدة.')}</p>
 <Table head={[product,t('Eligible surplus','الفائض المحتسب'),t('At cost','التكلفة'),t('Scenario','قيمة افتراضية'),t('Next step','الخطوة التالية')]}>{capital.map(x=><tr key={x.p.sku}><td>{x.p.name}</td><td>{x.candidates}</td><td>{money(x.value)}</td><td>{money(x.value*rate/100)}</td><td>{!x.candidates?t('Review data and reserves','مراجعة البيانات والاحتياطي'):x.risk?t('Ask about return eligibility','استفسر عن إمكانية الإرجاع'):t('Review reordering and surplus','راجع إعادة الطلب والفائض')}</td></tr>)}</Table>
 {!capital.length&&<p>{t('No identified exposure','لا توجد مخاطر محسوبة')}</p>}</>}
 {tab===1&&<>
 <p>{t('Planning only. Match incoming requests by exact SKU against devices and hygiene stock with at least 30 days of shelf life and 14 observations. Confirm product, pack, storage and permissions with a pharmacist. No transfers.','اقتراحات فقط. نطابق رمز الصنف للأجهزة والنظافة مع صلاحية متبقية لا تقل عن ٣٠ يومًا و١٤ مشاهدة. تحقّق مع الصيدلي من تطابق المنتج والعبوة والتخزين والموافقات. لا يتم أي تحويل.')}</p>
 <Upload t={t} title={t('Partner requests','احتياجات الصيدليات')} example={requestExample} read={({rows})=>setRequests(rows.map(r=>{if(!r.pharmacy||!r.sku)throw Error();return {pharmacy:r.pharmacy,sku:r.sku,quantity:int(r.quantity,1)}}))}/>
 <p>{t('Session requests, including demo data','طلبات الجلسة وقد تشمل أمثلة تجريبية')} · {requests.length} — {t('Units matched','الوحدات المطابقة')} {matches.reduce((s,x)=>s+x.qty,0)} / {requests.reduce((s,x)=>s+x.quantity,0)}</p>
 <Table head={[t('Pharmacy','الصيدلية'),product,t('Batch','التشغيلة'),t('Expiry','الصلاحية'),t('For review','للمراجعة')]}>{matches.map((x,i)=><tr key={i}><td>{x.pharmacy}</td><td>{x.p.name}</td><td>{x.b.id}</td><td>{x.b.expiry}</td><td>{x.qty}</td></tr>)}</Table>
 {!matches.length&&<p>{t('No eligible match after reservations.','لا تتوفر مطابقة بعد حجز الاحتياطي.')}</p>}
 {matches.length>0&&<button className="btn secondary" onClick={()=>download(Papa.unparse(matches.map(x=>({status:'REVIEW ONLY',pharmacy:x.pharmacy,sku:x.sku,batch:x.b.id,expiry:x.b.expiry,units:x.qty})),{escapeFormulae:true}),'review.csv')}>{t('Export review sheet','تصدير ورقة المراجعة')}</button>}</>}
 {tab===2&&<>
 <div className="studio-row"><Num label={t('Budget in JOD','الميزانية بالدينار')} value={cash} on={setCash} max={100000}/><Num label={t('Delay in days','أيام التأجيل')} value={delay} on={setDelay} min={1} max={90}/></div>
 <p>{t('Same basket and prices over','نفس السلة والأسعار على مدى')} {horizon} {t('days. Constant daily demand, stock issued by earliest expiry. New stock assumed valid. Pending orders reduce purchases but have no assumed arrival.','يومًا. نفترض طلبًا يوميًا ثابتًا وصرف الأقرب انتهاءً أولًا وصلاحية الوارد الجديد. تُخصم الطلبات المعلقة من حاجة الشراء دون افتراض موعد وصولها.')}</p>
 {!offers?<p>{t('Waiting for supplier data','بانتظار بيانات الموردين')}</p>:<>
 <div className="studio-stats">{card(t('Basket cost','تكلفة السلة'),money(simulation.spent))}{card(t('Unspent','المتبقي'),money(simulation.left))}{card(t('Extra unmet units if delayed','وحدات عجز إضافية بالتأجيل'),round(simulation.lines.reduce((s,x)=>s+x.later.shortage-x.now.shortage,0)).toString())}</div>
 {riskRows.length>0&&<div className="pg-panel"><h3>{t('Potential lost sales and gross profit','المبيعات والربح الإجمالي المحتمل فقدانهما')}</h3>
 <p>{t('Enter selling prices for this session. Unmet units × selling price or unit margin. Assumes unmet demand is lost.','أسعار البيع لهذه الجلسة فقط. نضرب العجز بسعر البيع أو هامش الوحدة بعد طرح التكلفة. تقدير يفترض أن الطلب الفائت لن يُعوّض.')}</p>
 <div className="form-grid">{riskRows.map(({p})=><label key={p.sku}>{p.name} · {p.sku}<input type="number" min="0" step="0.001" placeholder={t('Selling price','سعر البيع')} value={retail[p.sku]??''} onChange={e=>setRetail({...retail,[p.sku]:e.target.value})}/></label>)}</div>
 {complete?<Table head={[t('Scenario','الخيار'),t('Lost sales','مبيعات فائتة'),t('Lost gross profit','ربح إجمالي فائت')]}>
 {(['now','later'] as const).map(q=><tr key={q}><td>{q==='now'?t('Buy today','شراء اليوم'):t('Delay','تأجيل')}</td><td>{money(loss(q,false))}</td><td>{money(loss(q,true))}</td></tr>)}
 <tr><td>{t('Additional loss from delay','الفارق بسبب التأجيل')}</td><td>{money(loss('later',false)-loss('now',false))}</td><td>{money(loss('later',true)-loss('now',true))}</td></tr></Table>:<p>{t('Complete selling prices and sales history to calculate.','أكمل أسعار البيع وسجل المبيعات لحساب التقدير.')}</p>}</div>}
 <Table head={[product,t('Supplier · lead days','المورّد · أيام التوريد'),units,t('Shortage today*','عجز الشراء اليوم*'),t('Shortage if delayed*','عجز التأجيل*'),t('Shortage days · now / later','أيام العجز · اليوم / التأجيل')]}>{simulation.lines.map(({p,offer,now,later})=><tr key={p.sku}><td>{p.name}</td><td>{offer?offer.supplier+' · '+offer.lead_days:t('Outside budget or unavailable','خارج الميزانية أو غير متاح')}</td><td>{offer?.units||0}</td><td>{now.shortage}</td><td>{later.shortage}</td><td dir="ltr">{now.days} / {later.days}</td></tr>)}</Table>
 <p>{t('* Expected unmet units over the entire horizon. Cases without sales data cannot quantify demand.','* وحدات الطلب غير الملبّى طوال الفترة لكل خيار. لا يمكن تقدير الطلب دون بيانات مبيعات.')}</p>
 {!simulation.lines.length&&<p>{t('No current replenishment needs','لا توجد احتياجات شراء حاليًا')}</p>}</>}</>}
 {tab===3&&<>
 <p>{t('Compare offers by coverage, delay beyond current supply, then cost. Importing replaces the comparison here only.','المقارنة حسب التغطية ثم تأخر الوصول عن موعد النفاد ثم الكلفة. استيراد العروض يغيّر المقارنة هنا فقط.')}</p>
 <Upload t={t} title={t('Supplier quotes','عروض الموردين')} example={offerExample} read={({rows})=>{
  const parsed=rows.map((r,i)=>{
   if(!r.supplier||!items.some(p=>p.sku===r.sku)||!number(r.price,100000)||!!int(r.bonus_every)!==!!int(r.bonus_units))throw Error()
   return {id:'import-'+i,sku:r.sku,supplier:r.supplier,price:+r.price,discount:number(r.discount,99),stock:int(r.stock),min_order:int(r.min_order,1),lead_days:int(r.lead_days,0,365),bonus_every:+r.bonus_every,bonus_units:+r.bonus_units}
  })
  setCustom(parsed);setSku(parsed[0].sku);select('');approve('')
 }}/>
 {custom&&<button className="btn secondary" onClick={()=>{setCustom(null);select('');approve('')}}>{t('Restore session quotes','استعادة عروض الجلسة')}</button>}
 <div className="studio-row"><label>{product}<select value={sku} onChange={e=>{setSku(e.target.value);select('');approve('')}}>{items.map(p=><option key={p.sku} value={p.sku}>{p.name}</option>)}</select></label>
 <Num label={t('Requested units','الوحدات المطلوبة')} value={qty} min={1} max={100000} on={n=>{setQty(n);approve('')}}/>
 <Num label={t('Ask for extra %','خصم إضافي مطلوب %')} value={ask} min={1} max={90} on={n=>{setAsk(n);approve('')}}/></div>
 <Table head={[supplier,t('List price','سعر الوحدة'),t('Discount','الخصم'),t('Paid + free','مدفوع + مجاني'),t('Lead days','أيام التوريد'),t('Total','الإجمالي'),t('Per received unit','كلفة الوحدة المستلمة')]}>{bids.map(b=><tr key={b.id}><td><label><input type="radio" name="quote" checked={bid?.id===b.id} onChange={()=>{select(b.id);approve('')}}/> {b.supplier}</label></td><td>{money(b.price)}</td><td>{b.discount||0}%</td><td dir="ltr">{b.paid} + {b.units-b.paid}</td><td>{b.lead_days}</td><td>{money(b.cost)}</td><td>{money(b.effective)}</td></tr>)}</Table>
 {bid&&msg?<><h3>{t('Draft for review','مسودة للمراجعة')}</h3><textarea readOnly rows={7} value={msg}/>
 {approval!==msg?<button className="btn primary" onClick={()=>approve(msg)}>{t('Approve draft only','اعتماد المسودة فقط')}</button>:<div className="studio-row"><a className="btn primary" href={'https://wa.me/?text='+encodeURIComponent(msg)} target="_blank" rel="noreferrer">{t('Open WhatsApp draft','فتح مسودة واتساب')}</a><button className="btn secondary" onClick={()=>approve('')}>{t('Undo approval','إلغاء الاعتماد')}</button></div>}
 <p>{t('No automatic sending. Opening WhatsApp shares the draft with that service. Verify the recipient yourself.','لا إرسال تلقائي. فتح واتساب ينقل النص للخدمة، وتختار أنت المستلم وتراجع الرسالة قبل إرسالها.')}</p></>:<p>{t('No feasible quote for this product','لا يوجد عرض متاح لهذا الصنف')}</p>}</>}
 {tab===4&&<POS t={t} commit={commit} items={items}/>}
 </section></section>
}
