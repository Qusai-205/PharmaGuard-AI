import {Vault} from './Vault'
import {drugs} from './zain/Week'
import {Activity} from 'lucide-react'
import {RobotMark} from './zain/components/RobotMark'
import {PharmacyScene} from './zain/components/PharmacyScene'
import {WandSparkles} from 'lucide-react'
import React,{useState,useRef,useEffect} from 'react'
import {ShieldCheck,ChevronLeft,ArrowLeft,Globe,FileCheck2,Boxes,Info,ArrowRight,CheckCircle2,X,Plus,FileUp,Download,Search,AlertTriangle,ClipboardCheck,Printer,Settings2,Camera,ChevronRight,ArrowLeftRight,History,Home,Check,FileText,CornerDownLeft,ScanLine,Trash2} from 'lucide-react'
import Papa from 'papaparse'
import {Entry,Tr,Source,Field,Policy,entry,samples,assess,columns,sources,fields,labels,policies,decimal,money,template,parseCSV,readFields,normalize,blocked,explain} from './audit'
import {readImage,exampleScan,type Readout} from './readImage'
type MailEvent={time:string;recipient:string;status:string}
type Props={mail?:{enabled:boolean;sandbox:boolean;recipient:string};receipt:(ref:string,amount?:number)=>Promise<any>;ar:boolean;t:Tr;language:()=>void;stock:(dest?:'overview'|'simulator'|'week')=>void;alerts:React.ReactNode;active:string;busy:boolean;error:string;password?:React.ReactNode;demo:boolean}
function Art({stock=false}:{stock?:boolean}){
 return <svg className="pg-art" viewBox="0 0 260 200" fill="none" aria-hidden="true">
 <defs><linearGradient id="paper"><stop stopColor="#fff"/><stop offset="1" stopColor="#e2f5f5"/></linearGradient><linearGradient id="ink" x2=".8" y2="1"><stop stopColor="#36bdac"/><stop offset="1" stopColor="#097274"/></linearGradient></defs>
 <circle cx="137" cy="101" r="86" fill={stock?'#dfeafb':'#c9f0e7'}/><circle cx="137" cy="101" r="97" stroke="currentColor" opacity=".26" strokeDasharray="2 6"/>
 <ellipse cx="134" cy="177" rx="97" ry="9" fill="#143651" opacity=".1"/>
 {stock?<g strokeLinejoin="round">
 <path fill="#729ec2" d="M74 64l67-24 76 23v86l-70 26-73-25z"/><path fill="#bad3ee" d="M74 64l73 24v87l-73-25z"/><path fill="#f7fbff" d="M74 64l67-24 76 23-70 25z"/><path fill="#5a82a7" d="M100 55l24-9 70 25-24 9z"/><path fill="#385b7e" d="M170 80l24-9v26l-24 9z"/>
 <g transform="translate(36 74)"><rect x="10" y="9" width="52" height="26" rx="9" fill="#bcd4e2"/><rect y="26" width="72" height="79" rx="16" fill="url(#paper)" stroke="#bfdbdf"/><rect x="5" width="62" height="19" rx="5" fill="#27516b"/><path d="M0 43h72v45H0z" fill="#4aa8a2"/><path d="M36 53v25M24 65h24" stroke="white" strokeWidth="8"/></g>
 </g>:<><g transform="rotate(10 140 94)"><rect x="84" y="27" width="114" height="142" rx="13" fill="#67b5af"/></g>
 <g transform="rotate(-8 120 100)"><rect x="57" y="25" width="118" height="152" rx="12" fill="#136d70"/><rect x="64" y="30" width="105" height="141" rx="8" fill="url(#paper)"/><rect x="91" y="18" width="49" height="19" rx="6" fill="#23465c"/><path d="M91 49v23M80 60h23" stroke="#24a899" strokeWidth="8"/><path d="M116 56h36M116 66h25M82 91h68M82 108h51M82 125h58M82 142h31" stroke="#aed6d2" strokeWidth="6" strokeLinecap="round"/></g>
 <path d="M180 91q17 12 39 14v27q0 30-39 48-39-18-39-48v-27q20-2 39-14Z" stroke="#e3faf0" strokeWidth="5" fill="url(#ink)"/><path d="m163 133 12 12 23-27" stroke="white" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round"/></>}
 <path d="M223 30v20m-10-10h20M38 48v14m-7-7h14" stroke="currentColor" opacity=".65" strokeWidth="4" strokeLinecap="round"/>
 </svg>
}
function saveText(data:string,name:string){
 const url=URL.createObjectURL(new Blob(['\uFEFF',data],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500)
}
export function Workspace(p:Props&{mode:string;setMode:(m:string)=>void}){
 const {t,ar,mode,setMode}=p
 const Arrow=ar?ArrowLeft:ArrowRight
 const [rows,setRows]=useState<Entry[]>(()=>p.demo?samples():[]),[rules,setRules]=useState<Record<string,Policy>>(()=>(p.demo?{...policies}:{}))
 const [selected,select]=useState(''),[guide,help]=useState(false)
 const [panel,show]=useState(''),[search,query]=useState(''),[filter,choose]=useState('all'),[flash,say]=useState('')
 const [draft,edit]=useState<Entry|null>(null),[source,src]=useState<Source>('rx'),[company,insurer]=useState('')
 const [note,setNote]=useState(''),[paid,pay]=useState(''),[ocr,scan]=useState(''),[reading,read]=useState(false),[pct,progress]=useState(0),[arabic,arab]=useState(false)
 const [readout,setReadout]=useState<Readout|null>(null),[reviewed,review]=useState(false)
 const [image,preview]=useState(''),[confirm,verify]=useState(false),[dirty,mark]=useState(false)
 const [guided,guideScan]=useState(false),[approved,approve]=useState(false)
 const [sending,sendBusy]=useState(false),[events,setEvents]=useState<Record<string,MailEvent[]>>({})
 const lock=useRef(0)
 const mailLabels:Record<string,string>={
  accepted:p.mail?.sandbox?t('Accepted by isolated test inbox','استلم خادم الاختبار المعزول الرسالة'):t('SMTP accepted the message. Delivery unverified.','قبل خادم البريد الرسالة. الوصول غير مؤكد.'),
  pending:t('Reserved. Do not retry.','قيد المعالجة، لا تعد الإرسال'),duplicate:t('Duplicate blocked','مُنع الإرسال المكرر'),limited:t('Three attempts per minute. Wait.','بلغت حد ٣ محاولات في الدقيقة. انتظر قليلًا.'),
  connection_error:t('Cannot connect to SMTP','تعذّر الاتصال بخادم البريد'),auth_error:t('SMTP authentication failed','رفض خادم البريد تسجيل الدخول'),refused:t('SMTP rejected the message','رفض خادم البريد الرسالة'),unknown:t('Unconfirmed. Check mail logs before retrying.','الحالة غير مؤكدة. راجع سجل الخادم قبل أي محاولة أخرى.'),unavailable:t('Log unavailable','تعذّر تحميل السجل')
 }
 const eligible=selected&&rows.find(x=>x.id===selected&&x.demo)
 const ref=eligible&&eligible.ref
 useEffect(()=>{
  if(!p.mail?.enabled||!ref||!['CG-103','CG-105'].includes(ref))return
  let active=true
  p.receipt(ref).then(log=>{if(active)setEvents(prev=>({...prev,[ref]:log}))}).catch(()=>{if(active)setEvents(prev=>({...prev,[ref]:[{status:'unavailable',recipient:p.mail!.recipient,time:new Date().toISOString()}]}))})
  return ()=>{active=false}
 },[ref,p.mail?.enabled])
 useEffect(()=>()=>{if(image)URL.revokeObjectURL(image)},[image])
 useEffect(()=>{if(mode!=='stock')window.scrollTo(0,0)},[mode,selected,panel])
 const L=labels(t),currency=(n:number)=>money(n,t)
 const stats=rows.map(r=>({r,...assess(r,rows,rules,t)}))
 const current=stats.find(x=>x.r.id===selected)
 const view=stats.filter(x=>(filter==='all'||filter===x.level||filter===x.r.stage)&&[x.r.ref,x.r.data.sale.product,x.r.data.auth.insurer,x.r.data.rx.product].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
 const statuses:Record<string,string>={all:t('All','الكل'),conflict:t('Mismatch','تعارض'),review:t('Missing information','بيانات ناقصة'),clear:t('Matched','متطابق'),checked:t('Reviewed','تم التدقيق'),open:t('New','جديد'),hold:t('On hold','معلّق'),partial:t('Partially paid','مسدّد جزئيًا'),paid:t('Paid','مسدّد'),denied:t('Rejected','مرفوض')}
 const count=(lv:string)=>stats.filter(x=>x.level===lv).length
 const value=(k:Field,v?:string)=>!v?'—':k==='decision'?v==='approved'?t('Approved','مقبول'):v==='denied'?t('Denied','مرفوض'):t('Unknown','غير واضح'):k==='signed'||k==='attachment'?v==='yes'?t('Present','موجود'):v==='no'?t('Missing','غير موجود'):t('Unknown','غير واضح'):v
 function reset(){arab(false);guideScan(false);approve(false);lock.current++;read(false);scan('');setReadout(null);review(false);preview('');verify(false);mark(false);setNote('');pay('');say('');show('');edit(null)}
 function open(id:string){reset();select(id)}
 function home(){if(panel==='edit'&&dirty&&!window.confirm(t('Discard unsaved changes?','تجاهل التغييرات غير المحفوظة؟')))return;open('');setMode('home')}
 function startEdit(r:Entry,z:Source='rx'){reset();src(z);edit(JSON.parse(JSON.stringify(r)));show('edit')}
 function record(r:Entry,change:Partial<Entry>,event:string){
  const updated={...r,...change,history:[new Date().toLocaleString(ar?'ar-JO-u-nu-latn':'en-GB')+' · '+event,...r.history]}
  setRows(prev=>prev.some(x=>x.id===r.id)?prev.map(x=>x.id===r.id?updated:x):[updated,...prev]);open(r.id);say(t('Saved for this session','تم الحفظ في هذه الجلسة'))
 }
 const goClaims=()=>{open('');choose('all');query('');setMode('claims')}
 const notice= <div className="cg-foot"><ShieldCheck size={17}/>{t('Use de-identified records only. Rows reset on reload. Saved encrypted results remain. No insurer connection.','استخدم بيانات منزوعة الهوية فقط. تُمسح البنود عند التحديث، ويبقى سجل النتائج المشفّر إن حفظته. لا يوجد ربط بشركة تأمين.')}</div>
 const actions=<><button className="cg-plain" onClick={()=>help(!guide)}><Info size={17}/>{t('Help','مساعدة')}</button><button className="cg-plain" onClick={p.language}><Globe size={17}/>{ar?'English':'العربية'}</button></>
 const switchTo=(next:string)=>{
   if(panel==='edit'&&dirty&&!window.confirm(t('Discard unsaved changes?','تجاهل التغييرات غير المحفوظة؟')))return
   if(next==='claims')goClaims()
   else {reset();p.stock(next==='week'?'week':next==='simulator'?'simulator':'overview')}
 }
 const head=<div className="zin"><header className="z-top">
 <button className="z-brand" onClick={home}><RobotMark/><span><span className="z-brand-word">PharmaGuard</span><span className="z-brand-sub">{p.demo?t('Demo pharmacy','صيدلية تجريبية'):t('Pharmacy workspace','مساحة الصيدلية')}</span></span></button>
 <nav className="workspace-nav">{[
 {id:'claims',name:t('Insurance audit','تدقيق التأمين'),icon:ShieldCheck},
 {id:'overview',name:t('Inventory','إدارة المخزون'),icon:Boxes},
 {id:'week',name:t('Respiratory week','الأسبوع المرضي'),icon:Activity},
 {id:'simulator',name:t('What if?','ماذا لو؟'),icon:WandSparkles}
 ].map(n=><button key={n.id} data-testid={'nav-'+n.id} disabled={n.id!=='claims'&&p.busy} className={(mode==='stock'?(p.active==='week'?'week':p.active==='simulator'?'simulator':'overview'):mode)===n.id?'active':''} onClick={()=>switchTo(n.id)}><span className="nav-tile"><n.icon size={19}/></span><span className="nav-label">{n.name}</span></button>)}</nav>
 <div className="z-actions">{actions}</div></header>{p.alerts}</div>
 const hints=guide&&<div className="cg-help"><button onClick={()=>help(false)} aria-label={t('Close','إغلاق')}><X size={18}/></button><b>{t('First visit?','أول مرة هون؟')}</b> {t('Open ClaimGuard, select a case and compare the highlighted fields. Try CG-105 first. To view stock and buying plans, choose Pharmacy management.','افتح تدقيق التأمين، واختَر الحالة CG-105 وشوف الحقول الملوّنة. للمخزون وطلبات الشراء اختَر إدارة الصيدلية.')} </div>
 if(mode==='stock')return <>{head}{hints}</>
 if(mode==='home')return <>{head}<div className="zin"><main className="main-wrap">{hints}
 <section className="hero"><div><div className="eyebrow"><span className="eyebrow-line"/>{t('Your pharmacy workspace','مساحة عمل الصيدلي')}</div>
 <h1>{t('Check every claim.','دقّق كل مطالبة.')}<br/><em>{t('Plan every order.','وخطّط لكل طلبية.')}</em></h1>
 <p className="hero-copy">{t('Match prescriptions with approvals and dispensing records. Plan orders around stock, expiry dates and recorded demand.','طابق الوصفة مع موافقة التأمين وسجل الصرف، وخطّط للشراء حسب المخزون والصلاحية والطلب المسجّل.')}</p>
 <div className="hero-actions"><button className="guided-cta" onClick={goClaims}>{t('Open ClaimGuard','ابدأ التدقيق')}<Arrow size={18}/></button><button className="impact-link" disabled={p.busy} onClick={()=>p.stock()}>{t('Open pharmacy','دخول الصيدلية')}<Boxes size={17}/></button></div></div>
 <div className="visual-stage"><PharmacyScene/></div></section>
 <div className="cg">{p.password}{p.error&&<p role="alert" className="cg-warn">{p.error}</p>}</div>
 <div className="launch">{[
 [ShieldCheck,t('Review a claim','راجع مطالبة'),t('Identify quantity, price and copay differences.','اكتشف فرق الكمية والسعر ونسبة التحمّل.'),'claims'],
 [Boxes,t('Check inventory','افحص المخزون'),t('Track batches and prevent shortages.','راجع التشغيلات وتوقّع النواقص.'),'overview'],
 [WandSparkles,t('What if?','ماذا لو؟'),t('Compare four plans within your budget.','قارن 4 خطط شراء ضمن ميزانيتك.'),'simulator']
 ].map(([Icon,title,description,id]:any)=><button key={id} disabled={id!=='claims'&&p.busy} onClick={()=>switchTo(id)}><Icon/><strong>{title}</strong><span>{description}</span><Arrow/></button>)}</div>
 {notice}</main></div></>
 const back=<button className="cg-plain cg-back" onClick={()=>{if(panel){if(dirty&&!window.confirm(t('Discard unsaved changes?','تجاهل التغييرات غير المحفوظة؟')))return;reset()}else if(selected)open('');else home()}}>{ar?<ChevronRight/>:<ChevronLeft/>}{panel||selected?t('Back','رجوع'):t('Home','الرئيسية')}</button>
 const badge=(lv:string)=><span className={'cg-badge '+lv}>{statuses[lv]}</span>
 const columnsTitle=[t('Line reference','مرجع البند'),t('Product','الصنف'),L.insurer,t('Result','نتيجة المطابقة'),t('Difference','الفرق'),t('Follow-up','المتابعة')]
 const filters=['all','conflict','review','clear','hold','checked','partial','paid','denied']
 const mailMode=p.mail?.enabled?(p.mail.sandbox?t('Isolated SMTP test inbox','صندوق اختبار SMTP معزول'):t('SMTP configured','بريد SMTP مهيّأ')):t('Email off · Run start-sandbox.bat for SMTP','البريد غير مفعّل هنا · لتجربته شغّل start-sandbox.bat')
 const summary= <><div className="cg-title"><div><span className="cg-kicker">ClaimGuard AI</span><h1>{t('Insurance review','تدقيق التأمين')}</h1><p>{t('Choose a line to see the evidence, or add your own example.','اختَر بندًا لتشوف سبب النتيجة، أو أضف مثالًا من عندك.')}</p></div>
 <div className="cg-actions"><button className="cg-btn light" onClick={()=>show('upload')}><FileUp/>{t('Import CSV','استيراد ملف')}</button><button className="cg-btn" onClick={()=>startEdit(entry())}><Plus/>{t('New claim','مطالبة جديدة')}</button></div></div>
 {!p.demo&&<section className="cg-try"><ScanLine/><div><b>{t('Read a printed document','قراءة مستند مطبوع')}</b><div>{t('Use a de-identified image and review every extracted field.','ارفع صورة منزوعة الهوية وراجع الحقول المستخرجة قبل اعتمادها.')}</div></div><button className="cg-btn" onClick={()=>{startEdit(entry());guideScan(true)}}>{t('Upload an image','ارفع صورة')}</button></section>}
 {p.demo&&<section className="cg-try"><ScanLine/><div><b>{t('Printed document OCR','قراءة مستند بتقنية OCR')}</b><div>{t('Try a printed dispensing record against a sample prescription and approval.','جرّب استخراج بيانات سجل صرف مطبوع ومقارنتها بوصفة وموافقة تجريبيتين.')}</div></div><button className="cg-btn" onClick={demoRead}>{t('Try a sample image','جرّب صورة جاهزة')}</button><button className="cg-btn light" onClick={()=>{startEdit(entry());guideScan(true)}}>{t('Upload an image','ارفع صورة')}</button></section>}
 {p.demo&&<div className="ocr-mail"><span>{mailMode}</span>{!p.mail?.enabled&&location.protocol!=='file:'&&<a className="cg-plain" href="https://qusai-205.github.io/PharmaGuard-AI/ClaimGuard_SMTP_Demo.mp4" target="_blank" rel="noopener noreferrer">{t('Watch recorded SMTP test · 18s','شاهد تسجيل اختبار البريد · ١٨ ثانية')}</a>}<button className="cg-plain" onClick={()=>{const sample=rows.find(r=>r.ref==='CG-103'&&r.demo);if(sample)open(sample.id)}} disabled={!rows.some(r=>r.ref==='CG-103'&&r.demo)}>{t('Review test receipt CG-103','مراجعة إيصال الاختبار CG-103')}<Arrow size={15}/></button></div>}
 <Vault stats={stats} t={t} statuses={statuses}/>
 <div className="cg-metrics">{['conflict','review','clear','sum'].map((lv,i)=>{const Icon=[AlertTriangle,FileText,CheckCircle2,ArrowLeftRight][i];return <button key={lv} className={lv} onClick={()=>{choose(lv==='sum'?'all':lv);query('')}}><span><Icon size={19}/>{i===3?t('Total differences','مجموع الفروقات'):statuses[lv]}</span><b>{i===3?currency(stats.reduce((s,x)=>s+(Number.isFinite(x.difference)?x.difference:0),0)):count(lv)}</b></button>})}</div>
 <p className="cg-note">{t('Absolute differences in insurer amounts for comparable lines only. Not confirmed losses.','الفروقات هي مجموع القيم المطلقة لفروق حصة التأمين للبنود القابلة للمقارنة فقط، والخسارة الفعلية غير مؤكدة.')}</p>
 <section className="cg-box"><div className="cg-tools"><h2>{t('Claim lines','بنود المطالبات')} ({view.length})</h2><div className="cg-actions"><label className="cg-search"><Search size={18}/><input aria-label={t('Search claims','بحث المطالبات')} value={search} placeholder={t('Search by reference or item','ابحث بالمرجع أو الصنف')} onChange={e=>query(e.target.value)}/></label>
 <select aria-label={t('Filter','تصفية')} value={filter} onChange={e=>choose(e.target.value)}>{filters.map(f=><option value={f} key={f}>{statuses[f]}</option>)}</select></div></div>
 <div className="cg-list cg-head">{columnsTitle.map(h=><span key={h}>{h}</span>)}<span/></div>
 {view.map(({r,level,difference,issues})=><button key={r.id} className="cg-list cg-item" onClick={()=>open(r.id)}><b dir="auto">{r.ref}</b><span dir="auto">{r.data.sale.product||r.data.rx.product||'—'}</span><span>{r.data.auth.insurer||'—'}</span>{badge(level)}<strong className={Number.isFinite(difference)?'':'cg-stop'}>{Number.isFinite(difference)?currency(difference):blocked(issues,t)}</strong>{badge(r.stage)}{ar?<ChevronLeft size={18}/>:<ChevronRight size={18}/>}</button>)}
 {!view.length&&<p className="cg-empty">{t('No matching records. Add a line or clear the filter.','لا توجد بنود مطابقة. أضف بندًا أو غيّر التصفية.')}</p>}</section>
 <div className="cg-actions cg-bottom"><button className="cg-plain" onClick={()=>show('rules')}><Settings2/>{t('Insurance rules','شروط التأمين')}</button>
 <button className="cg-plain" disabled={!view.length} onClick={()=>saveText(Papa.unparse(view.map(x=>({reference:x.r.ref,product:x.r.data.sale.product,result:statuses[x.level],issues:x.issues.map(i=>i.text).join(' | '),difference_jod:Number.isFinite(x.difference)?x.difference:'',stage:statuses[x.r.stage],paid_jod:x.r.paid,history:x.r.history.join(' | ')})),{escapeFormulae:true}),'ClaimGuard.csv')}><Download/>{t('Export results','تصدير النتائج')}</button>
 {p.demo&&<button className="cg-plain" onClick={()=>{if(window.confirm(t('Replace session data and rules with the examples?','استبدال بيانات التأمين وشروط الجلسة بالأمثلة؟'))){setRows(samples());setRules(p.demo?{...policies}:{});goClaims()}}}><History/>{t('Reset examples','استعادة الأمثلة')}</button>}</div></>
 async function handleCSV(file?:File){
  if(!file)return
  try{if(file.size>2000000)throw Error();const added=parseCSV(await file.text());if(added.some(x=>!x.ref))throw Error()
   setRows(old=>[...added,...old.map(r=>added.some(x=>normalize(x.ref)===normalize(r.ref))?{...r,stage:'open' as const,history:[t('Duplicate imported. Review again.','استيراد مرجع مكرر. أعد التدقيق.'),...r.history]}:r)]);goClaims();say(t('Imported lines','تم استيراد البنود')+' · '+added.length)
  }catch{say(t('Check the template, references and limit of 200 rows.','راجع أعمدة النموذج ومراجع البنود والحد الأقصى ٢٠٠ صف.'))}
 }
 const upload=<section className="cg-box cg-pad"><h1>{t('Import claim lines','استيراد بنود المطالبات')}</h1><p>{t('Use one row per item with a unique line reference. Keep the header unchanged and use fictional codes only.','خصّص صفًا لكل صنف ومرجعًا فريدًا لكل بند. حافظ على أسماء الأعمدة واستخدم رموزًا وهمية فقط.')}</p>
 <div className="cg-actions"><button className="cg-btn light" onClick={()=>saveText(template(),'ClaimGuard-sample.csv')}><Download/>{t('Download template','تنزيل قالب فارغ')}</button><label className="cg-input">CSV · 2 MB<input type="file" accept=".csv" onChange={e=>handleCSV(e.target.files?.[0])}/></label></div>
 <p>{t('For a printed image, choose New claim, then Read image for each document.','لصورة مطبوعة اختَر مطالبة جديدة، ثم قراءة صورة لكل مستند.')}</p></section>
 function rule(name:string,field:keyof Policy){
  const r=rules[name]
  return <label className="cg-tick"><input type="checkbox" checked={r[field]} onChange={e=>{
   setRules({...rules,[name]:{...r,[field]:e.target.checked}})
   setRows(prev=>prev.map(x=>normalize(x.data.auth.insurer)===normalize(name)?{...x,stage:'open',history:[...x.history,t('Rules changed. Review again.','تغيرت الشروط. أعد التدقيق.')]}:x))
  }}/>{L[field]}</label>
 }
 const policy=<section className="cg-box cg-pad"><h1>{t('Insurance rules','شروط التأمين')}</h1><p>{t('Choose the required documents for each fictional insurer. Changes reopen affected reviews.','حدّد المستندات المطلوبة لكل جهة تجريبية. تغيير الشروط يعيد فتح البنود المتأثرة للتدقيق.')}</p>
 {Object.keys(rules).map(n=><div className="cg-actions cg-rule" key={n}><b>{n}</b>{rule(n,'signed')}{rule(n,'attachment')}</div>)}
 <form className="cg-actions" onSubmit={e=>{e.preventDefault();if(company.trim()&&!Object.keys(rules).some(n=>normalize(n)===normalize(company))){setRules({...rules,[company.trim()]:{signed:true,attachment:true}});insurer('')}}}><input maxLength={70} placeholder={t('New insurer','اسم الجهة الجديدة')} value={company} onChange={e=>insurer(e.target.value)}/><button className="cg-btn"><Plus/>{t('Add','إضافة')}</button></form></section>
 function update(key:Field,v:string){
  if(draft){verify(false);edit({...draft,data:{...draft.data,[source]:{...draft.data[source],[key]:v}}});mark(true)}
 }
 async function demoRead(){
  const d=samples()[0].data
  d.rx.member=d.auth.member='BX123'
  d.sale={}
  let n=1
  while(rows.some(x=>normalize(x.ref)==='scan-'+n))n++
  startEdit(entry('SCAN-'+n,d,true),'sale')
  guideScan(true);arab(false)
  const active=lock.current
  const file=await exampleScan()
  if(active===lock.current)await recognize(file,false)
 }
 async function recognize(file?:File,language=arabic){
  if(!file)return
  const current=++lock.current
  read(true);scan('');setReadout(null);review(false);progress(0);say('');preview('')
  try{
   if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5000000)throw Error()
   const url=URL.createObjectURL(file);preview(url)
   const img=new Image();img.src=url;await img.decode();if(img.width*img.height>12000000)throw Error()
   const text=await Promise.race([readImage(file,language,n=>{if(current===lock.current)progress(n)}),new Promise<Readout>((_,fail)=>setTimeout(()=>fail(Error()),60000))])
   if(!text.text)throw Error()
   if(current===lock.current){scan(text.text);setReadout(text)}
  }catch{if(current===lock.current)say(t('Image not read. Use a clear printed image or enter the fields manually.','تعذرت القراءة. جرّب صورة مطبوعة أو أدخل البيانات يدويًا.'))}
  finally{if(current===lock.current)read(false)}
 }
 function changeSource(z:Source){lock.current++;src(z);preview('');scan('');setReadout(null);review(false);read(false);say('')}
 const detected=draft&&ocr?readFields(ocr,source,readout,draft.data,t):[]
 const suggested=Object.fromEntries(detected.filter(d=>d.value&&!d.duplicate).map(d=>[d.k,d.value]))
 const needsReview=detected.some(d=>d.reason&&d.value&&!d.duplicate)
 const editor=draft&&<section className="cg-box cg-pad">
 <h1>{rows.some(x=>x.id===draft.id)?t('Review source data','مراجعة البيانات'):t('New claim line','بند مطالبة جديد')}</h1>
 <p>{t('Enter one item at a time. Use an anonymous beneficiary code. Leave uncertain values blank.','أدخل صنفًا واحدًا في كل مرة. استخدم رمزًا وهميًا للمنتفع واترك أي معلومة غير مؤكدة فارغة.')}</p>
 <label className="cg-input">{t('Unique line reference','مرجع فريد للبند')}<input value={draft.ref} maxLength={60}  onChange={e=>{edit({...draft,ref:e.target.value});verify(false);mark(true)}}/></label>
 <div className="cg-steps">{sources.map((z,i)=><button key={z} aria-pressed={source===z} onClick={()=>changeSource(z)}><b>{i+1}</b>{L[z]}</button>)}</div>
 <details className="cg-scan" key={source} open={guided||!!image||reading}><summary><ScanLine size={20}/>{t('Read a printed image','قراءة صورة مطبوعة')} · {L[source]}</summary>
 <p>{t('Local OCR for printed text. Choose a language. Check all suggestions against the original. No handwriting guarantee.','قراءة محلية للنص المطبوع. اختر لغة الصورة وراجع النتيجة مع الأصل. قراءة الخط اليدوي غير مضمونة.')}</p>
 <div className="cg-actions"><select disabled={reading} aria-label={t('Image language','لغة الصورة')} value={arabic?'ar':'en'} onChange={e=>arab(e.target.value==='ar')}><option value="en">English</option><option value="ar">العربية</option></select>
 <input disabled={reading} aria-label={t('Image','الصورة')} type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{recognize(e.target.files?.[0]);e.target.value=''}}/></div>
 {arabic&&<p className="cg-stop">{t('Arabic numerals may be misread. Check codes, quantities and strengths against the original.','قد تُقرأ الأرقام العربية بشكل خاطئ. دقّق الرمز والكمية والتركيز مع الأصل.')}</p>}
 {reading&&<p role="status">{t('Reading…','جارٍ تحليل الصورة…')} {pct}%</p>}
 {image&&<p className="cg-trace" role="status">{reading?t('Tesseract LSTM · Reading pixels','Tesseract LSTM · قراءة الصورة'):ocr?t('OCR complete. Fields detected: ','اكتملت قراءة الصورة. عدد الحقول المستخرجة: ')+Object.keys(suggested).length+t(' · Check the text and apply the values. Verify signatures and attachments manually.',' · راجع النص ثم استخدم القيم المقترحة. تحقّق من التوقيع والمرفق يدويًا.'):t('No text detected','لم يُستخرج نص')}</p>}
 {image&&<div className="cg-compare"><img src={image} alt={L[source]}/><textarea aria-label={t('Extracted text','النص المستخرج')} value={ocr} onChange={e=>{scan(e.target.value);review(false);verify(false)}} rows={6}/></div>}
 {ocr&&<>
 <div className="ocr-list">{detected.map(d=><div key={d.k} data-field={d.k} className={'ocr-row '+(d.reason?'check':'ok')}><b>{L[d.k]}</b><bdi>{d.value||'—'}</bdi><span dir="ltr">{d.score===null?'—':d.score+'/100'}</span><span>{d.reason?t('Review · ','يحتاج مراجعة · ')+d.reason:t('Read','مقروء')}</span></div>)}</div>
 <small>{t('Score = lowest OCR word confidence on the line. Below 85, check the original. Scores do not guarantee accuracy. Edit the text above to correct it. Blank or repeated fields are skipped.','الدرجة هي أقل ثقة لكلمة في السطر. ننبّه تحت ٨٥، والدرجة لا تضمن الصحة. صحّح النص أعلاه عند الحاجة. لا تُنقل الحقول الناقصة أو المكرّرة.')}</small>
 {needsReview&&<label className="cg-tick"><input type="checkbox" checked={reviewed} onChange={e=>review(e.target.checked)}/>{t('I verified flagged values against the image','تحققت من القيم المنبّه عليها في الصورة')}</label>}
 {!!Object.keys(suggested).length&&<button className="cg-btn light" disabled={needsReview&&!reviewed} onClick={()=>{edit({...draft,history:[t('OCR suggestions applied · ','تطبيق اقتراحات القراءة · ')+L[source]+' · '+Object.keys(suggested).length,...draft.history],data:{...draft.data,[source]:{...draft.data[source],...suggested}}});changeSource(source);guideScan(false);mark(true);verify(false);say(t('Check the suggested values before saving.','راجع القيم المقترحة قبل الحفظ.'))}}>{t('Apply suggestions','استخدام القيم المقترحة')}</button>}</>}</details>
 <datalist id="drug-list">{drugs.map(([name,strength])=><option key={name} value={name}>{strength}</option>)}</datalist><div className="cg-grid">{columns[source].map(k=>{
 const options=k==='decision'?['approved','denied']:k==='signed'||k==='attachment'?['yes','no']:null
 return <label key={k} className="cg-input">{L[k]}{options?<select value={draft.data[source][k]||''} onChange={e=>update(k,e.target.value)}><option value="">{t('Unknown','غير مؤكد')}</option>{options.map(o=><option key={o} value={o}>{value(k,o)}</option>)}</select>:<input maxLength={100} value={draft.data[source][k]||''} onChange={e=>update(k,e.target.value)} placeholder={L[k]} list={k==='product'?'drug-list':k==='insurer'?'insurers':undefined}/>}</label>
 })}</div><datalist id="insurers">{Object.keys(rules).map(n=><option key={n} value={n}/>)}</datalist>
 <div className="cg-actions">{source!=='sale'?<button className="cg-btn" onClick={()=>changeSource(source==='rx'?'auth':'sale')}>{t('Next','التالي')} · {source==='rx'?L.auth:L.sale}<Arrow/></button>:<label className="cg-tick"><input type="checkbox" checked={confirm} onChange={e=>verify(e.target.checked)}/>{t('I checked the entries against the source documents','راجعت القيم مع المستندات المتاحة')}</label>}
 {source==='sale'&&<button className="cg-btn" disabled={!confirm||!draft.ref.trim()||reading} onClick={()=>record(draft,{ref:draft.ref.trim(),stage:'open'},t('Data saved and checked','حفظ البيانات وإعادة المطابقة'))}>{t('Save and compare','حفظ ومطابقة')}</button>}</div>
 {source==='sale'&&!draft.ref.trim()&&<p>{t('Add a reference above to continue.','أدخل مرجع البند بالأعلى للمتابعة.')}</p>}</section>
 function renderCase(){
  if(!current)return null
  const {r,level,issues,difference,requested,allowed,ready}=current
  const canShare=ready&&r.demo&&((r.ref==='CG-103'&&allowed===2.4)||(r.ref==='CG-105'&&allowed===19.2))&&['checked','partial','paid'].includes(r.stage)
  const log=events[r.ref]||[]
  const stop=log.some(e=>['accepted','pending','unknown','duplicate','unavailable'].includes(e.status))
  async function send(){
   if(!canShare||!approved||!p.mail?.enabled||sending||stop)return
   sendBusy(true);approve(false)
   let event:MailEvent
   try{event=await p.receipt(r.ref,Math.round(allowed*1000))}
   catch{event={time:new Date().toISOString(),status:'unknown',recipient:p.mail.recipient}}
   setEvents(prev=>({...prev,[r.ref]:[event,...(prev[r.ref]||[])]}))
   sendBusy(false)
  }
  return <><div className="cg-title"><div><span className="cg-kicker" dir="ltr">ClaimGuard AI · {r.ref}</span><h1>{r.data.rx.product||r.data.sale.product||'—'}</h1><div className="cg-actions">{badge(level)}{badge(r.stage)}</div></div>
  <div className="cg-actions no-print"><button className="cg-btn light" onClick={()=>window.print()}><Printer/>{t('Print / PDF','طباعة أو PDF')}</button><button className="cg-btn" onClick={()=>startEdit(r,'sale')}>{t('Review entries','مراجعة البيانات')}</button></div></div>
  <div className="cg-evidence">
   <section className="cg-box"><div className="cg-tools"><h2>{t('Source comparison','مقارنة المستندات')}</h2></div>
   <div className="cg-matrix"><strong>{t('Field','الحقل')}</strong>{sources.map(z=><strong key={z}>{L[z]}</strong>)}</div>
   {fields.map(k=><div key={k} className={'cg-matrix '+(issues.some(i=>i.key===k)?'cg-highlight':'')}><span>{L[k]}</span>{sources.map(z=><span key={z}>{columns[z].includes(k)?value(k,r.data[z][k]):'—'}</span>)}</div>)}
   </section>
   <div><section className="cg-box cg-pad"><h2>{ready?t('All checks passed','اكتملت المطابقة'):t('What needs review?','شو لازم تراجع؟')}</h2>
   {issues.map(i=><button className="cg-reason" key={i.key} onClick={()=>i.key==='policy'?show('rules'):startEdit(r,i.key==='decision'?'auth':'sale')}><AlertTriangle size={17}/>{i.text}</button>)}
   <div className="cg-amount"><span>{t('Insurance difference','فرق حصة التأمين')}</span><b className={Number.isFinite(difference)?'':'cg-stop'}>{Number.isFinite(difference)?currency(difference):blocked(issues,t)}</b></div>
   {Number.isFinite(difference)&&explain(r.data,t).map(step=><div className="cg-part" key={step.label}><b>{step.label}</b><span dir="ltr">{step.formula} = {currency(step.amount)}</span></div>)}
   {Number.isFinite(difference)&&difference>0&&<small>{t('Absolute net difference. Contributions are rounded to fils.','نعرض صافي الفرق بالقيمة المطلقة. المساهمات محسوبة لأقرب فلس.')}</small>}
   {Number.isFinite(difference)?<><p>{t('Approved','المعتمد')} · {currency(allowed)}<br/>{t('Dispensed','المسجل بالصرف')} · {currency(requested)}</p><small>{t('Quantity × unit price × (1 − patient share). A rejected line has zero approved coverage.','الكمية × سعر الوحدة × (١ − نسبة التحمّل). تغطية البند المرفوض تساوي صفرًا.')}</small></>:<p>{t('Resolve missing or conflicting identifiers and amounts to compare.','راجع بيانات الهوية والصنف والقيم الناقصة أولًا.')}</p>}</section>
   <section className="cg-box cg-pad cg-follow"><h2>{t('Pharmacist review','مراجعة الصيدلي')}</h2>
   {r.paid!==''?<p>{t('Received','المبلغ المسدّد')} · {currency(decimal(r.paid))}<br/>{t('Balance','الرصيد المتبقي')} · {currency(allowed-decimal(r.paid))}</p>:null}
   <div className="no-print"><label className="cg-input">{t('Review note','ملاحظة المراجعة')}<input value={note} maxLength={160} onChange={e=>setNote(e.target.value)}/></label>
   <div className="cg-actions">{(r.stage==='checked'||r.stage==='partial'||r.stage==='paid')&&ready?<><label className="cg-input">{t('Total received in JOD','إجمالي المسدّد بالدينار')}<input inputMode="decimal" value={paid} onChange={e=>pay(e.target.value)}/></label><button className="cg-btn" disabled={!Number.isFinite(decimal(paid))||decimal(paid)>allowed||decimal(paid)<=0} onClick={()=>record(r,{stage:decimal(paid)<allowed?'partial':'paid',paid},t('Payment logged','تسجيل السداد')+' '+paid+' '+note)}>{t('Record payment','تسجيل السداد')}</button><button className="cg-btn light" disabled={!!r.paid} onClick={()=>record(r,{stage:'denied',paid:''},t('Rejection logged','تسجيل الرفض')+' '+note)}>{t('Record rejection','تسجيل رفض الجهة')}</button></>:<>
   <button className="cg-btn" disabled={!ready} onClick={()=>record(r,{stage:'checked'},t('Review confirmed','اعتماد المراجعة')+' '+note)}><Check/>{t('Confirm review','اعتماد المراجعة')}</button>
   <button className="cg-btn light" onClick={()=>record(r,{stage:'hold'},t('On hold','تعليق المراجعة')+' '+note)}>{t('Hold','تعليق')}</button></>}</div>
   <p>{ready?t('Review first. Sending requires a separate confirmation.','اعتماد المراجعة خطوة مستقلة. الإرسال يحتاج موافقة ثانية.'):t('Resolve every alert before confirming.','عالج التنبيهات قبل الاعتماد.')}</p></div>
   {canShare&&<div className="cg-send no-print"><h3>{t('Email a test receipt','إرسال إيصال تجريبي بالبريد')}</h3>
   {p.mail?.enabled?<><p dir="ltr">{r.ref} · {currency(allowed)} → {p.mail.recipient}</p>
   <small>{p.mail.sandbox?t('Isolated sandbox. Nothing goes to a public inbox.','خادم اختبار معزول. لن تصل الرسالة لبريد خارجي.'):t('Only the demo reference and amount are sent.','تحتوي الرسالة رقم المطالبة الوهمية ومبلغها فقط.')}</small>
   {!stop&&<><label className="cg-tick"><input type="checkbox" checked={approved} disabled={sending||!events[r.ref]} onChange={e=>approve(e.target.checked)}/>{t('I approve sending this receipt','أوافق على إرسال الإيصال أعلاه')}</label>
   <button className="cg-btn" disabled={!approved||sending} onClick={send}>{sending?t('Sending…','جارٍ الإرسال…'):t('Send receipt','إرسال الإيصال')}</button></>}</>:<p>{t('Mail is disabled here. Use the configured server edition.','الإرسال غير مفعّل في هذه النسخة. استخدم نسخة الخادم المهيأة للبريد.')}</p>}</div>}
   {r.demo&&log.length>0&&<div className="cg-mail-log" role="status"><b>{t('Email log','سجل البريد')}</b>{log.map((e,i)=><p key={i}>{new Date(e.time).toLocaleString(ar?'ar-JO-u-nu-latn':'en-GB')} · <bdi>{e.recipient}</bdi><br/>{mailLabels[e.status]||mailLabels.unknown}</p>)}</div>}
   {r.history.map((x,i)=><small key={i}>{x}</small>)}</section></div></div></>
 }
 return <div className="cg">{head}<main>{back}{hints}{flash&&<div className="cg-help" role="status">{flash}</div>}{panel==='rules'?policy:panel==='upload'?upload:panel==='edit'?editor:current?renderCase():summary}{notice}</main></div>
}
