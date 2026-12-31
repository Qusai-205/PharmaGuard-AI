import assert from 'node:assert/strict'
import {runSimulation} from '../frontend/src/zain/inventory-engine.js'
const product=(id,price)=>({id,nameEn:id,nameAr:id,safetyStock:8,onHand:0,serverDaily:1,batches:[],pendingReceipts:[],sales:[{date:'2026-12-29',units:1,stockout:false}],offers:[{id,supplier:'S',minUnits:1,bonusUnits:0,unitPriceJod:price,leadDays:0,stockUnits:40,discountPct:0}]})
const stock=[product('A',3),product('B',1),product('C',1)]
const run=(items,budget)=>runSimulation(items,{budgetJod:budget,horizonDays:2,purchaseDelayDays:1},'2026-12-31')
const plan=run(stock,4)
const now=plan.strategies.find(p=>p.id==='buyNow')
assert.deepEqual(now.lines.map(l=>l.order?.payUnits??0),[0,2,2])
assert.equal(plan.winnerId,null)
assert.equal(plan.verdictReason,'tie')
assert.equal(run([{...product('D',1),sales:[]}],4).winnerId,null)
for(let limit=0;limit<52;limit++){
 for(const p of run(stock,limit).strategies){
  assert.ok(p.spendJod<=limit)
  assert.equal(p.spendJod+p.remainingBudgetJod,limit)
 }
}
console.log('PASS urgent coverage, ties, insufficient evidence, 52 budgets')
