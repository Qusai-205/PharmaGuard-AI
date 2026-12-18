import readExcel from 'read-excel-file'
import Papa from 'papaparse'
import seed from './seed.json'
const round=n=>Math.round((n+1e-9)*100)/100, time=()=>new Date().toISOString(), day=()=>time().slice(0,10)
const sum=(xs,f)=>xs.reduce((n,x)=>n+f(x),0)
const check=(ok,msg='بيانات غير صالحة / Invalid data')=>{if(!ok)throw Error(msg)}
const clone=x=>JSON.parse(JSON.stringify(x))
const integer=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e7
const template='sku,name,category,cost,minimum,batch_id,quantity,expiry,daily_sales'
let db
function reset(){
 db=clone(seed)
 const shift=Date.parse(day())-Date.parse(db.date)
 for(const p of db.items){
   for(const b of p.batches)b.expiry=new Date(Date.parse(b.expiry)+shift).toISOString().slice(0,10)
   for(const v of p.sales)v.day=new Date(Date.parse(v.day)+shift).toISOString().slice(0,10)
   p.updated=time()
 }
 db.orders=[]; db.runs=[];db.imports=[]
}
const bonus=(o,q)=>o.bonus_every?Math.floor(q/o.bonus_every)*o.bonus_units:0
function inventory({horizon,expiry_days}){
 return db.items.map(p=>{
  const avg=n=>sum(p.sales.slice(0,n),s=>s.quantity)/Math.max(1,Math.min(n,p.sales.length))
  const daily=round(.65*avg(7)+.35*avg(30)),observations=p.sales.length
  const quotes=db.offers.filter(o=>o.sku===p.sku&&o.stock>=o.min_order)
  const lead=quotes.length?Math.min(...quotes.map(x=>x.lead_days)):null
  const period=Math.max(lead||0,horizon), safety=p.minimum, near_batches=[]
  let available=0,expired=0,expiry_qty=0,waste=0,at_risk=0,sold=0
  for(const b of [...p.batches].sort((a,b)=>a.expiry.localeCompare(b.expiry))){
   const days=(Date.parse(b.expiry)-Date.parse(day()))/86400000
   if(days<0){expired+=b.quantity;continue}
   available+=b.quantity
   if(days>Math.max(period,expiry_days))continue
   const used=Math.min(b.quantity,Math.max(0,Math.floor((days+1)*daily)-sold))
   sold+=used
   const unsold=observations?b.quantity-used:null
   near_batches.push({days,quantity:b.quantity,batch:b.id,unsold})
   if(days<period)waste+=unsold||0
   if(days<=expiry_days){expiry_qty+=b.quantity;at_risk+=unsold||0}
  }
  const target=Math.ceil(daily*period)+safety,usable=available-waste,days_cover=daily?Math.round(10*available/daily)/10:null
  const need=Math.max(0,target-usable-p.pending),reorder=lead===null?null:Math.ceil(daily*lead)+safety
  const stagnant=available>0&&observations>=14&&sum(p.sales.slice(0,30),v=>v.quantity)<=1,risks=[]
  if(need&&(usable+p.pending<=(reorder??target)||(days_cover!=null&&days_cover<=horizon)))risks.push('stock')
  if(expiry_qty+expired)risks.push('expiry')
  if(stagnant)risks.push('stagnant')
  return {...p,daily,observations,lead,safety,near_batches,available,expired,expiry_qty,at_risk:observations?at_risk:null,target,usable,days_cover,need,reorder,stagnant,risks,horizon}
 })
}
function overview(){
 const items=inventory(db.settings)
 const count=r=>items.filter(i=>i.risks.includes(r)).length
 return {items,settings:db.settings,backtest:db.imports.length?null:db.backtest,runs:db.runs.map(({id,created,goal,status})=>({id,created,goal,status})),orders:db.orders,demo:true,as_of:time(),metrics:{products:items.length,stock_risk:count('stock'),expiry:count('expiry'),stagnant:count('stagnant'),stock_value:sum(items,i=>i.available*i.cost),expiry_value:sum(items,i=>(i.expiry_qty+i.expired)*i.cost),pending_runs:db.runs.filter(r=>r.status==='awaiting_approval').length}}
}
function allocate(list,budget){
 const lines=[],gaps=[]
 let remaining=budget
 for(const p of list){
  const offers=db.offers.filter(o=>o.sku===p.sku),choices=[]
  for(const o of offers){
   let lo=o.min_order,hi=Math.min(o.stock,Math.max(p.need,lo),Math.floor((remaining+.00001)/o.price))
   const delivery=q=>q+bonus(o,q)
   if(hi<lo||delivery(lo)>o.stock)continue
   while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(delivery(mid)<=o.stock)lo=mid;else hi=mid-1}
   const covered=Math.min(p.need,delivery(lo))
   hi=lo;lo=o.min_order
   while(lo<hi){const mid=Math.floor((lo+hi)/2);if(delivery(mid)>=covered)hi=mid;else lo=mid+1}
   choices.push({...o,offer_id:o.id,quantity:lo,needed:p.need,name:p.name,covered,bonus:bonus(o,lo),cost:round(o.price*lo),late:Math.max(0,o.lead_days-(p.days_cover??Infinity))})
  }
  const line=choices.sort((a,b)=>b.covered-a.covered||a.late-b.late||a.cost-b.cost||a.lead_days-b.lead_days||a.quantity-b.quantity)[0]
  if(line){lines.push(line);remaining=round(remaining-line.cost)}
  const missing=p.need-(line?.covered||0)
  if(missing>0)gaps.push({name:p.name,sku:p.sku,missing,remaining,reason:!offers.length?'quote':offers.some(o=>o.stock>=o.min_order+bonus(o,o.min_order)&&Math.floor((remaining+.00001)/o.price)<o.min_order)||line&&line.quantity+1+bonus(line,line.quantity+1)<=line.stock?'budget':'stock'})
 }
 return {lines,gaps,remaining,total:round(sum(lines,l=>l.cost))}
}
function validSettings(v){
 check(Number.isFinite(v.budget)&&v.budget>=0&&v.budget<=100000&&integer(v.horizon)&&v.horizon>0&&v.horizon<=90&&integer(v.expiry_days)&&v.expiry_days>0&&v.expiry_days<=365)
}
function run(v){
 validSettings(v)
 let focus=v.scope
 if(focus==='auto'){
  const hits=Object.entries({stock:/stock|purchase|buy|budget|نفاد|شراء|توريد/i,expiry:/expir|انتهاء|صلاحي/i,stagnant:/stagnant|slow|راكد|ركود/i}).filter(([,re])=>re.test(v.goal))
  focus=hits.length===1&&!/شامل|جميع|all|overall/i.test(v.goal)?hits[0][0]:'all'
 }
 const events=[]
 function log(agent,action,detail,status='success'){events.push({agent,action,detail,status,created:time(),id:events.length+1})}
 log('Planner','Goal decomposition',focus)
 const all=inventory(v),findings=all.filter(p=>focus==='all'?p.risks.length:p.risks.includes(focus))
 log('Inventory Agent','Read inventory and sales',all.length+' records')
 log('Inventory Agent','Validate & prioritize',findings.length+' affected, '+all.filter(p=>!p.observations).length+' missing')
 const list=focus==='stock'||focus==='all'?findings.filter(p=>p.risks.includes('stock')).sort((a,b)=>(a.days_cover??Infinity)-(b.days_cover??Infinity)||b.need-a.need):[]
 log('Inventory Agent','Handoff to Procurement Agent',list.length+' items')
 const plan=allocate(list,v.budget),full=allocate(list,Infinity)
 log('Procurement Agent','Retrieve live supplier quotes',db.offers.length+' records')
 log('Procurement Agent','Optimize order',plan.lines.length+' lines · '+plan.total+' JOD')
 log('System','Human approval gate','Waiting for review','waiting')
 const result={...plan,findings:clone(findings),budget:v.budget,demo:true,funding:{total:full.total,blocked:full.gaps,extra:round(Math.max(0,full.total-v.budget))},plan:{engine:'deterministic planner',focus}}
 const r={result,events,goal:v.goal,status:'awaiting_approval',id:'RUN-'+(db.runs.length+1),created:time()}
 db.runs.unshift(r);return r
}
function decide(r,v){
 check(r.status==='awaiting_approval')
 const approve=v.action==='approve'
 if(approve){
  const lines=[]
  for(const l of r.result.lines){
   const q=v.quantities[l.sku]??l.quantity
   if(q===0)continue
   const o=db.offers.find(x=>x.id===l.id)
   check(o&&o.price===l.price&&integer(q)&&q>=o.min_order&&q+bonus(o,q)<=o.stock&&bonus(o,q)===bonus(l,q)&&db.items.find(p=>p.sku===l.sku).pending===r.result.findings.find(p=>p.sku===l.sku).pending,'راجع الكمية وأعد التحليل / Check quantities and rerun')
   lines.push({...l,quantity:q,cost:round(q*l.price),bonus:bonus(l,q)})
  }
  const total=round(sum(lines,l=>l.cost));check(total<=r.result.budget)
  for(const l of lines){db.items.find(p=>p.sku===l.sku).pending+=l.quantity+l.bonus;db.offers.find(o=>o.id===l.id).stock-=l.quantity+l.bonus}
  const id='LOCAL-'+r.id,created=time()
  if(lines.length)db.orders.unshift({id,created,details:{lines:clone(lines)}})
  r.receipt={lines,total,id,created,verified:db.orders.some(o=>o.id===id)}
 }
 r.events.push({id:r.events.length+1,agent:'Pharmacist',action:approve?'Approve plan':'Reject plan',detail:v.note||'',created:time(),status:'success'})
 r.status=approve?'approved':'rejected';return r
}
async function loadFile(v){
 const buf=Uint8Array.from(atob(v.content),c=>c.charCodeAt(0))
 check(buf.length<=2000000)
 let table
 if(/\.xlsx$/i.test(v.filename)){
  const view=new DataView(buf.buffer)
  let pos=buf.length-22
  while(pos>=0&&view.getUint32(pos,true)!==0x06054b50)pos--
  check(pos>=0)
  let i=view.getUint32(pos+16,true),total=0
  for(let k=0;k<view.getUint16(pos+10,true);k++){
   check(view.getUint32(i,true)===0x02014b50)
   total+=view.getUint32(i+24,true);check(total<=8000000)
   i+=46+view.getUint16(i+28,true)+view.getUint16(i+30,true)+view.getUint16(i+32,true)
  }
  table=await readExcel(buf.buffer)
 }else{
  check(/\.csv$/i.test(v.filename))
  const csv=Papa.parse(new TextDecoder('utf-8',{fatal:true}).decode(buf),{skipEmptyLines:'greedy',delimiter:','})
  check(!csv.errors.length);table=csv.data
 }
 const head=table.shift().map(v=>String(v).trim()),allowed=template.split(',')
 check(table.length&&table.length<=500&&new Set(head).size===head.length&&head.every(h=>allowed.includes(h))&&allowed.slice(0,8).every(h=>head.includes(h)))
 const items=clone(db.items),seen=new Set(),products=new Map()
 for(const row of table){
  const r=Object.fromEntries(head.map((k,i)=>[k,row[i] instanceof Date?row[i].toISOString().slice(0,10):String(row[i]??'').trim()]))
  const {sku,name,category,batch_id,expiry}=r,cost=Number(r.cost),minimum=Number(r.minimum),quantity=Number(r.quantity)
  check(sku&&name&&category&&batch_id&&!seen.has(batch_id)&&r.cost&&r.minimum&&r.quantity&&integer(quantity)&&integer(minimum)&&cost>=0&&cost<1e7&&/^\d{4}-\d{2}-\d{2}$/.test(expiry)&&new Date(expiry).toISOString().slice(0,10)===expiry)
  seen.add(batch_id)
  const fields={sku,name,category,minimum,cost}
  check(!products.has(sku)||products.get(sku)===JSON.stringify(fields));products.set(sku,JSON.stringify(fields))
  check(!items.some(q=>q.sku!==sku&&q.batches.some(b=>b.id===batch_id)))
  let p=items.find(q=>q.sku===sku)
  if(!p){p={sales:[],batches:[],pending:0};items.push(p)}
  Object.assign(p,fields,{updated:time()})
  p.batches=[...p.batches.filter(b=>b.id!==batch_id),{id:batch_id,quantity,expiry}]
  if(r.daily_sales){check(integer(+r.daily_sales));p.sales=[{day:day(),quantity:+r.daily_sales},...p.sales.filter(x=>x.day!==day())]}
 }
 db.items=items
 const rec={id:db.imports.length+1,created:time(),rows:table.length,products:products.size,filename:v.filename}
 db.imports.unshift(rec);return rec
}
function route(path,v){
 if(path==='/health')return {mode:'demo',temporary:true,llm_configured:false,password_required:false}
 if(path==='/login'){reset();return {token:'local',overview:overview()}}
 if(path==='/overview')return overview()
 if(path==='/settings'){validSettings(v);db.settings=v;return v}
 if(path==='/imports')return db.imports
 if(path==='/import')return loadFile(v)
 if(path==='/suppliers')return {suppliers:db.suppliers,offers:db.offers,as_of:time()}
 if(path==='/suppliers/offer'){
  const {supplier_id:id,sku,supplier:name,lead_days}=v
  check(name.trim()&&id.trim()&&db.items.some(x=>x.sku===sku)&&v.price>=.01&&v.price<=100000&&integer(lead_days)&&lead_days<=90&&[v.stock,v.min_order,v.bonus_every,v.bonus_units].every(integer)&&v.min_order>=1&&(!v.stock||v.stock>=v.min_order)&&!!v.bonus_every===!!v.bonus_units)
  db.suppliers=[...db.suppliers.filter(s=>s.id!==id),{id,name,lead_days}]
  db.offers=db.offers.filter(o=>o.supplier_id!==id||o.sku!==sku)
  db.offers.filter(o=>o.supplier_id===id).forEach(o=>Object.assign(o,{supplier:name,lead_days}))
  db.offers.push({...v,id:JSON.stringify([id,sku]),price:round(v.price)});return v
 }
 if(path==='/template')return template+'\nPG-NEW,معقم اليدين,نظافة,2.50,10,PG-NEW-A,5,2028-12-31,3\n'
 if(path==='/runs')return run(v)
 const [,group,id,action]=path.split('/')
 const r=db.runs.find(r=>r.id===id)
 check(group==='runs'&&r)
 if(action==='decision')return decide(r,v)
 if(action==='export'){check(r.receipt);return Papa.unparse(r.receipt.lines.map(({name,sku,quantity,supplier,bonus,cost})=>({name,sku,quantity,supplier,bonus,cost})),{escapeFormulae:true})}
 return r
}
export async function localFetch(url,options={}){
 try{
  check(url.startsWith('/api/'))
  const data=await route(url.slice(4),JSON.parse(options.body||'{}'))
  return new Response(typeof data==='string'?'\uFEFF'+data:JSON.stringify(data))
 }catch(e){return new Response(JSON.stringify({detail:e.message}),{status:422})}
}
