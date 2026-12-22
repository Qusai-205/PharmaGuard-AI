import Papa from 'papaparse'
export type Tr=(en:string,ar:string)=>string
export const sources=['rx','auth','sale'] as const
export type Source=typeof sources[number]
export const fields=['member','product','strength','quantity','insurer','price','share','decision','signed','attachment'] as const
export type Field=typeof fields[number]
export const columns:Record<Source,Field[]>={rx:['member','product','strength','quantity'],auth:['member','product','strength','quantity','insurer','price','share','decision'],sale:['member','product','strength','quantity','insurer','price','share','signed','attachment']}
export type RecordSet=Record<Source,Partial<Record<Field,string>>>
export type Issue={key:string;bad:boolean;text:string}
export type Policy={signed:boolean;attachment:boolean}
export type Entry={id:string;ref:string;data:RecordSet;demo:boolean;stage:'open'|'checked'|'hold'|'partial'|'paid'|'denied';paid:string;history:string[]}
export const policies:Record<string,Policy>={'Demo A':{signed:true,attachment:false},'Demo B':{signed:true,attachment:true}}
export function labels(t:Tr){
 return {rx:t('Prescription','الوصفة'),auth:t('Insurance approval','موافقة التأمين'),sale:t('Dispensing record','سجل الصرف'),member:t('Beneficiary code','رمز المنتفع'),product:t('Product','الصنف'),strength:t('Strength','التركيز'),quantity:t('Quantity','الكمية'),insurer:t('Insurer','شركة التأمين'),price:t('Unit price (JOD)','سعر الوحدة بالدينار'),share:t('Patient share (%)','تحمّل المريض ٪'),decision:t('Approval','قرار التأمين'),signed:t('Signature','التوقيع'),attachment:t('Attachment','المرفق')}
}
export const normalize=(s='')=>s.normalize('NFKC').replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/٫/g,'.').trim().toLowerCase().replace(/\s+/g,' ')
export const decimal=(s='')=>/^\d{1,7}(\.\d{1,3})?$/.test(normalize(s))?Number(normalize(s)):NaN
const mills=(x:number)=>Math.round(x*1000)
export const money=(x:number,t:Tr)=>Number.isFinite(x)?x.toFixed(3).replace(/(\.\d\d)0$/,'$1')+t(' JOD',' د.أ'):'—'
export function assess(row:Entry,all:Entry[],rules:Record<string,Policy>,t:Tr){
 const {data,ref}=row,{auth:a,sale:s}=data,L=labels(t)
 const issues:Issue[]=[]
 const flag=(key:string,bad:boolean,text:string)=>issues.push({key,bad,text})
 if(!ref.trim())flag('ref',false,t('Enter a reference for this claim line.','أدخل مرجعًا لبند المطالبة.'))
 else if(all.some(x=>x.id!==row.id&&normalize(x.ref)===normalize(ref)))flag('ref',true,t('Duplicate line reference. Check the original before proceeding.','مرجع البند مكرر. راجع السجل الأصلي قبل المتابعة.'))
 for(const k of fields.slice(0,7)){
  const src=sources.filter(z=>columns[z].includes(k))
  const numeric=['quantity','price','share'].includes(k)
  const missing=src.filter(z=>{
   const raw=data[z][k],v=decimal(raw)
   return !normalize(raw)||numeric&&(!Number.isFinite(v)||(k==='quantity'&&(!Number.isInteger(v)||v<1))||(k==='share'&&v>100))
  })
  if(missing.length){flag(k,false,t('Check ','راجع ')+L[k]+' · '+missing.map(z=>L[z]).join(' / '));continue}
  const val=src.map(z=>numeric?decimal(data[z][k]):normalize(data[z][k]).replace(k==='strength'?/\s/g:/$^/g,''))
  if(new Set(val).size!==1)flag(k,true,t('Mismatch in ','اختلاف في ')+L[k])
 }
 if(a.decision==='denied')flag('decision',true,t('Insurer declined this line.','هذا البند مرفوض من شركة التأمين.'))
 else if(a.decision!=='approved')flag('decision',false,t('No confirmed approval.','الموافقة غير مؤكدة.'))
 const key=Object.keys(rules).find(k=>normalize(k)===normalize(a.insurer))
 const policy=key?rules[key]:null
 if(!policy)flag('policy',false,t('No checklist for this insurer. Add a verified checklist.','لا توجد قائمة تحقق لهذه الجهة. أضف شروطها بعد التحقق منها.'))
 for(const field of ['signed','attachment'] as const)if(policy?.[field]&&s[field]!=='yes')flag(field,false,L[field]+t(' required. Verify the original.',' مطلوب. راجع الأصل.'))
 const ready=!issues.length
 const calc=(d:typeof s)=>mills(decimal(d.quantity)*decimal(d.price)*(100-decimal(d.share))/100)
 const relevant=issues.every(i=>['quantity','price','share','signed','attachment','decision'].includes(i.key)&&(!['quantity','price','share'].includes(i.key)||i.bad))
 const requested=calc(s),allowed=a.decision==='denied'?0:calc(a)
 const compare=relevant&&['approved','denied'].includes(a.decision||'')&&Number.isSafeInteger(requested)&&Number.isSafeInteger(allowed)
 const difference=compare?Math.abs(requested-allowed)/1000:NaN
 return {issues,ready,level:issues.some(i=>i.bad)?'conflict':ready?'clear':'review',difference,requested:compare?requested/1000:NaN,allowed:compare?allowed/1000:NaN}
}
let counter=0
export function entry(ref='',data:RecordSet={rx:{},auth:{},sale:{}},demo=false):Entry{
 return {id:'cg'+(++counter),ref,data,demo,stage:'open',paid:'',history:[]}
}
export function samples(){
 return ['Dermal Cream','Saline Spray','Hand Gel','Calcium Tablets','Eye Drops'].map((product,i)=>{
 const rx={member:'B-20'+i,product,strength:['1%','0.9%','70%','500 mg','0.5%'][i],quantity:i===0?'2':'1'}
 const auth={...rx,insurer:i===1?'Demo B':'Demo A',decision:i===3?'denied':'approved',price:['12','4.5','3','6','8'][i],share:'20'}
 const sale={...auth,signed:'yes',attachment:'yes'}
 if(!i){sale.quantity='3';sale.share='10'}
 if(i===1)sale.attachment='no'
 if(i===4)sale.member='B-222'
 return entry('CG-10'+(5-i),{rx,auth,sale},true)
 })
}
const header=['ref',...sources.flatMap(z=>columns[z].map(k=>z+'_'+k))]
export const template=()=>Papa.unparse([header,...samples().slice(0,2).map((r,i)=>['TEST-'+(i+1),...sources.flatMap(z=>columns[z].map(k=>r.data[z][k]||''))])])
export function parseCSV(txt:string){
 const csv=Papa.parse<string[]>(txt.replace(/^\uFEFF/,''),{skipEmptyLines:'greedy',delimiter:','})
 const cols=csv.data.shift()
 if(csv.errors.length||!cols||cols.length!==header.length||!header.every(k=>cols.includes(k))||!csv.data.length||csv.data.length>200)throw Error()
 return csv.data.map(values=>{
  if(values.length!==header.length||values.some(v=>v.length>100||/^[=+@-]/.test(v.trim())))throw Error()
  const get=(key:string)=>values[cols.indexOf(key)].trim()
  const e=entry(get('ref'))
  for(const z of sources)for(const k of columns[z])e.data[z][k]=get(z+'_'+k)
  return e
 })
}
export function extract(txt:string,z:Source){
 const result:RecordSet[Source]={}
 const aliases:Record<string,Field>={'رمز المنتفع':'member','رقم المنتفع':'member','رمز المستفيد':'member','اسم الصنف':'product','اسم الدواء':'product','سعر الوحدة':'price','نسبة التحمل':'share','نسبة التحمل %':'share','قرار التأمين':'decision','member id':'member','beneficiary code':'member','product name':'product','unit price':'price','patient share':'share','insurance company':'insurer',member:'member',beneficiary:'member',product:'product',drug:'product',strength:'strength',qty:'quantity',quantity:'quantity',insurer:'insurer',price:'price',share:'share',decision:'decision','المنتفع':'member','الصنف':'product','الدواء':'product','التركيز':'strength','الكمية':'quantity','شركة التأمين':'insurer','السعر':'price','الموافقة':'decision'}
 for(const line of txt.split(/\r?\n/)){
  const clean=line.replace(/[\u200e\u200f\u061c]/g,'').trim()
  const m=clean.match(/^\s*([^:=：]+?)\s*[:=：]\s*(.+?)\s*$/)||clean.match(/^(.+?)\s+[-–—]\s+(.+)$/)
  if(!m)continue
  if(!Object.prototype.hasOwnProperty.call(aliases,normalize(m[1]))&&Object.prototype.hasOwnProperty.call(aliases,normalize(m[2]))) [m[1],m[2]]=[m[2],m[1]]
  const k=aliases[normalize(m[1])];if(!k||!columns[z].includes(k))continue
  if(k==='decision')result[k]=['approved','مقبول'].includes(normalize(m[2]))?'approved':['denied','مرفوض'].includes(normalize(m[2]))?'denied':''
  else result[k]=(k==='share'?m[2].replace(/[%٪]$/,'').trim():m[2]).slice(0,100)
 }
 return result
}

// Replace one input at a time. Round endpoints in fils so signed contributions reconcile.
export function explain(data:RecordSet,t:Tr){
 const {auth:a,sale:s}=data
 const q=decimal(a.quantity),Q=decimal(s.quantity),p=decimal(a.price),P=decimal(s.price)
 const h=decimal(a.share),H=decimal(s.share)
 const cover=+(1-h/100).toFixed(5)
 const cost=(n:number,v:number,k:number)=>mills(n*v*(100-k)/100)
 const steps:{label:string,formula:string,amount:number}[]=[]
 let last=a.decision==='denied'?0:cost(q,p,h)
 function add(label:string,formula:string,end:number){
  steps.push({label,formula,amount:(end-last)/1000});last=end
 }
 if(a.decision==='denied')add(t('Denied coverage','رفض التغطية'),Q+' × '+P+' × '+(+(1-H/100).toFixed(5)),cost(Q,P,H))
 else{
  if(Q!==q)add(t('Quantity','فرق الكمية'),(Q-q)+' × '+p+' × '+cover,cost(Q,p,h))
  if(P!==p)add(t('Unit price','فرق سعر الوحدة'),Q+' × '+(+(P-p).toFixed(3))+' × '+cover,cost(Q,P,h))
  if(H!==h)add(t('Patient share','فرق نسبة التحمّل'),Q+' × '+P+' × '+(+((h-H)/100).toFixed(5)),cost(Q,P,H))
 }
 return steps
}
export function blocked(issues:Issue[],t:Tr){
 const reason=issues.find(i=>i.key==='member')||issues.find(i=>!['signed','attachment'].includes(i.key))
 return t('Cannot calculate: ','لا يمكن الحساب: ')+(reason?.key==='member'&&reason.bad?t('beneficiary mismatch','المنتفع غير متطابق'):reason?.text||t('check values','راجع القيم'))
}

import {compact,type Readout} from './readImage'
export function readFields(text:string,source:Source,result:Readout|null,records:RecordSet,t:Tr){
 const lines=text.split(/\r?\n/).map(line=>({line,values:extract(line,source)}))
 return columns[source].filter(k=>k!=='signed'&&k!=='attachment').map(k=>{
  const found=lines.filter(l=>l.values[k]!==undefined)
  const value=found[0]?.values[k]||''
  const original=found.length===1&&result?.text.split(/\r?\n/).includes(found[0].line)
  const match=original?result?.lines.filter(l=>l.key===compact(found[0].line)):[]
  const score=match?.length===1?match[0].confidence:null
  const numeric=['quantity','share','price'].includes(k)
  const n=decimal(value)
  const conflicts=sources.some(z=>z!==source&&records[z][k]&&(numeric?decimal(records[z][k])!==n:normalize(records[z][k])!==normalize(value)))
  const reason=found.length>1?t('Repeated label','تسمية مكررة'):!value?t('Missing','لم يُقرأ'):
    k==='member'&&/\d[oil]\d/i.test(value)?t('Possible letter / digit mix','اشتباه خلط حرف برقم'):
    numeric&&(!Number.isFinite(n)||k==='quantity'&&(!Number.isInteger(n)||n<1)||k==='share'&&n>100)?t('Invalid number','رقم غير صالح'):
    conflicts?t('Differs from another source','يختلف عن مستند آخر'):
    k==='member'?t('Verify code character by character','دقّق الرمز حرفًا حرفًا'):
    result?.arabic&&(numeric||k==='strength')?t('Verify Arabic numerals','تحقّق من الأرقام العربية'):
    score===null?t('No score','بلا درجة'):score<85?t('Low OCR score','درجة قراءة منخفضة'):''
  return {k,value,score,reason,duplicate:found.length>1}
 })
}
