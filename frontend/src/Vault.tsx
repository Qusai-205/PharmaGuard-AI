import {useState,useRef} from 'react'
const keyName='pg.audit.v1'
const encode=(b:ArrayBuffer|Uint8Array)=>btoa(Array.from(new Uint8Array(b),x=>String.fromCharCode(x)).join(''))
const bytes=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
const utf=new TextEncoder()
async function derive(pass:string,salt:Uint8Array<ArrayBuffer>){
 const key=await crypto.subtle.importKey('raw',utf.encode(pass),'PBKDF2',false,['deriveKey'])
 return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},key,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
type Row={level:string,difference:number|null,issues:{key:string}[]}
type Log={date:string,lines:{status:string,value:number|null,codes:string[]}[]}
export function Vault({stats,t,statuses}:{stats:Row[],t:(en:string,ar:string)=>string,statuses:Record<string,string>}){
 const [pass,set]=useState(''),[logs,show]=useState<Log[]>([]),[msg,say]=useState(''),[busy,wait]=useState(false)
 const scope=useRef(0)
 async function action(mode:'read'|'save'|'remove',index=-1){
  const token=++scope.current
  wait(true);say('');show([])
  try{
   const raw=localStorage.getItem(keyName),old=raw?JSON.parse(raw):null
   if(!old&&mode!=='save'){say(t('No saved audits','لا يوجد سجل محفوظ'));return}
   const salt=old?bytes(old.salt):crypto.getRandomValues(new Uint8Array(16))
   const key=await derive(pass,salt)
   const entries:Log[]=old?JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(old.iv)},key,bytes(old.data)))):[]
   if(token!==scope.current)return
   if(mode==='save')entries.unshift({date:new Date().toISOString(),lines:stats.map(x=>({status:x.level,value:Number.isFinite(x.difference)?x.difference:null,codes:x.issues.map(i=>i.key)}))})
   if(mode==='remove'){
    if(entries[index]?.date!==logs[index]?.date)throw Error()
    entries.splice(index,1)
   }
   if(mode!=='read'){
    const iv=crypto.getRandomValues(new Uint8Array(12))
    const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,utf.encode(JSON.stringify(entries)))
    if(token!==scope.current)return
    if(localStorage.getItem(keyName)!==raw)throw Error()
    if(entries.length)localStorage.setItem(keyName,JSON.stringify({salt:encode(salt),iv:encode(iv),data:encode(data)}))
    else localStorage.removeItem(keyName)
    say(t('Encrypted log updated','تم تحديث السجل المشفّر'))
   }
   show(entries);set('')
  }catch{say(t('Check passphrase, HTTPS and browser storage. No changes saved.','تحقق من كلمة المرور والاتصال الآمن ومساحة المتصفح. لم يُحفظ التغيير.'))}
  finally{wait(false)}
 }
 return <details className="pg-panel cg-box" onToggle={e=>{if(!e.currentTarget.open){scope.current++;set('');show([]);say('')}}}><summary>{t('Encrypted audit log','سجل التدقيق المشفّر')} · {stats.length}</summary>
 <p>{t('Save all results on this browser only. No names, references, drugs or documents. Keep your passphrase. Clearing site data deletes this log.','احفظ نتائج كل البنود على هذا المتصفح فقط دون أسماء أو مراجع أو أدوية أو صور. لا يمكن استعادة كلمة المرور. مسح بيانات الموقع يحذف السجل.')}</p>
 <input type="password" autoComplete="off" value={pass} placeholder={t('Passphrase, 12+ characters','كلمة مرور من 12 حرفًا على الأقل')} onChange={e=>set(e.target.value)}/>
 <button className="cg-plain" disabled={busy||!stats.length||pass.length<12} onClick={()=>action('save')}>{t('Save encrypted','حفظ مشفّر')}</button>
 <button className="cg-plain" disabled={busy||pass.length<12} onClick={()=>action('read')}>{t('Unlock','فتح السجل')}</button>
 <button className="cg-plain" disabled={busy} onClick={()=>{show([]);set('');say('')}}>{t('Lock','قفل')}</button>
 <p role="status">{msg}</p>
 {logs.map((entry,i)=><details key={entry.date}><summary>{new Date(entry.date).toLocaleString('en-GB')} · {entry.lines.length}</summary>
 {entry.lines.map((l,j)=><p key={j}>#{j+1} · {statuses[l.status]} · {l.value==null?t('Not comparable','غير قابل للمقارنة'):l.value.toFixed(2)+' JOD'} · {l.codes.join(', ')}</p>)}
 <button disabled={busy||pass.length<12} className="cg-plain" onClick={()=>confirm(t('Delete this audit?','حذف هذا التدقيق؟'))&&action('remove',i)}>{t('Re-enter passphrase to delete','أعد إدخال كلمة المرور للحذف')}</button></details>)}
 </details>
}
