export type Stock={sku:string;name:string;category:string;available:number;cost:number;minimum:number;daily:number;at_risk:number|null;pending:number;stagnant:boolean;observations:number;need:number;days_cover:number|null;risks:string[];batches:{id:string;quantity:number;expiry:string}[]}
export type Offer={sku:string;id:string;supplier:string;price:number;discount?:number;stock:number;lead_days:number;min_order:number;bonus_every:number;bonus_units:number}
export const round=(n:number)=>Math.round((n+1e-9)*100)/100
export function exposure(p:Stock,horizon:number){
 const frozen=p.stagnant?p.available:0
 const risk=p.at_risk??0
 const spare=Math.max(0,p.available-p.minimum-Math.ceil(p.daily*horizon))
 // Risk and stagnation may refer to the same units.
 const candidates=p.observations>=14?Math.min(spare,Math.max(frozen,risk)):0
 return {p,frozen,risk,candidates,value:round(candidates*p.cost)}
}
export function priceOffer(o:Offer,need:number,cash:number){
 const unit=o.price*(1-(o.discount||0)/100)
 const delivered=(q:number)=>q+(o.bonus_every?Math.floor(q/o.bonus_every)*o.bonus_units:0)
 const valid=(q:number)=>delivered(q)<=o.stock&&round(q*unit)<=cash
 if(!need||!valid(o.min_order)||!(unit>0))return null
 let a=o.min_order,b=Math.min(o.stock,Math.max(need,a))
 while(a<b){const mid=Math.ceil((a+b)/2);if(valid(mid))a=mid;else b=mid-1}
 const covered=Math.min(need,delivered(a))
 b=a;a=o.min_order
 while(a<b){const mid=Math.floor((a+b)/2);if(delivered(mid)>=covered)b=mid;else a=mid+1}
 const cost=round(unit*a)
 return {...o,paid:a,units:delivered(a),covered,cost,effective:cost/delivered(a)}
}
export function quotes(p:Stock,offers:Offer[],qty:number,budget=Infinity){
 const late=(o:Offer)=>Math.max(0,o.lead_days-(p.days_cover??Infinity))
 return offers.filter(o=>o.sku===p.sku).map(o=>priceOffer(o,qty,budget)).filter(x=>x!==null)
 .sort((a,b)=>b.covered-a.covered||late(a)-late(b)||a.cost-b.cost||a.lead_days-b.lead_days)
}
export function simulate(items:Stock[],offers:Offer[],budget:number,length:number,delay:number,today:string){
 let left=budget
 const list=items.filter(p=>p.risks.includes('stock')&&p.need>0).sort((a,b)=>(a.days_cover??Infinity)-(b.days_cover??Infinity)||b.need-a.need)
 const basket=new Map<string,NonNullable<ReturnType<typeof priceOffer>>>()
 const urgent=(p:Stock)=>Math.max(0,p.need-p.minimum)
 const reserve=list.flatMap(p=>{
  const best=quotes(p,offers,urgent(p)).filter(o=>o.covered===urgent(p)&&o.lead_days<length).sort((a,b)=>a.cost-b.cost)[0]
  return best?[{p,best}]:[]
 }).sort((a,b)=>a.best.cost-b.best.cost)
 for(const {p,best} of reserve)if(best.cost<=left){basket.set(p.sku,best);left=round(left-best.cost)}
 for(const safety of [false,true])for(const p of list){
  const current=basket.get(p.sku),target=safety?p.need:urgent(p)
  if(!target||(current&&current.units>=target))continue
  const cap=round(left+(current?.cost||0))
  const candidate=quotes(p,offers,target,cap).find(o=>o.lead_days<length)
  if(candidate&&(!current||current.units<candidate.units)){
   basket.set(p.sku,candidate);left=round(cap-candidate.cost)
  }
 }
 const lines=list.map(p=>{
  const offer=basket.get(p.sku)
  function project(wait:number){
   const lots=p.batches.map(b=>({end:(Date.parse(b.expiry)-Date.parse(today))/86400000,q:b.quantity})).filter(b=>b.end>=0).sort((a,b)=>a.end-b.end)
   let shortage=0,days=0,expired=0
   for(let i=0;i<length;i++){
    if(offer&&i===wait+offer.lead_days)lots.push({end:Infinity,q:offer.units})
    let demand=p.daily
    for(const lot of lots){
     if(lot.end<i){expired+=lot.q;lot.q=0;continue}
     const used=Math.min(lot.q,demand);lot.q-=used;demand-=used
    }
    if(demand>1e-7){shortage+=demand;days++}
   }
   return {days,shortage:round(shortage),expired:round(expired*p.cost)}
  }
  return {p,offer,now:project(0),later:project(delay)}
 })
 return {lines,spent:round(budget-left),left}
}
export function matchRequests(items:Stock[],requests:{pharmacy:string;sku:string;quantity:number}[],horizon:number,today:string){
 const remaining=new Map<string,number>()
 return requests.flatMap(r=>{
  const p=items.find(i=>i.sku===r.sku)
  if(!p||p.observations<14||!['Hygiene','Devices','نظافة','أجهزة'].includes(p.category))return []
  const eligible=p.batches.filter(b=>Date.parse(b.expiry)-Date.parse(today)>=Math.max(30,horizon)*86400000).sort((a,b)=>b.expiry.localeCompare(a.expiry))
  let skip=p.minimum+Math.ceil(p.daily*horizon),need=r.quantity
  return eligible.flatMap(b=>{
   const reserved=Math.min(skip,b.quantity);skip-=reserved
   const key=JSON.stringify([p.sku,b.id])
   const free=remaining.get(key)??b.quantity-reserved
   const qty=Math.min(need,free);need-=qty;remaining.set(key,free-qty)
   return qty?[{...r,p,b,qty}]:[]
  })
 })
}
