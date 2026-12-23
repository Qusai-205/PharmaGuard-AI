"""On-demand local text generation. The only network request downloads pinned weights."""
import hashlib, shutil, subprocess, tempfile, threading, time
from pathlib import Path
import httpx

MODEL="Qwen2.5-0.5B-Instruct Q4_K_M"
URL="https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf"
SHA="74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db"
SIZE=491400032
cache=Path(tempfile.mkdtemp(prefix="pg-text-"))
guard=threading.Lock()
def download():
    dest=cache/"model.gguf"
    if dest.exists():return dest
    start=time.monotonic()
    digest=hashlib.sha256()
    part=cache/"model.part"
    try:
        with httpx.stream("GET",URL,follow_redirects=True,timeout=25) as res, part.open("wb") as f:
            res.raise_for_status()
            for chunk in res.iter_bytes(1024*1024):
                if f.tell()+len(chunk)>SIZE or time.monotonic()-start>72:raise TimeoutError
                digest.update(chunk)
                f.write(chunk)
        if digest.hexdigest()!=SHA:raise ValueError("weights")
        part.replace(dest)
        return dest
    finally:
        part.unlink(missing_ok=True)

import json
from functools import lru_cache

def facts(result):
    rows=result['findings']
    risk=result['plan']['focus']
    if risk=='all':
        risk=next((r for r in ('stock','expiry','stagnant') if any(r in x['risks'] for x in rows)),None)
    count=sum(risk in x['risks'] for x in rows)
    return risk,count,bool(result.get('gaps')) and risk=='stock'

def language(risk,n,gap,lang):
    # Only allow operational actions supported by the findings. Never pass free text to the model.
    ar=lang=='ar'
    kind,objects,ends={
      'stock':('المعرّضة للنفاد',['مواعيد التوريد','الطلبات الواردة','الكميات المتاحة'],['قبل تأكيد الشراء','قبل طلب كميات إضافية']) if ar else
              ('at risk of running out',['incoming orders','supplier lead times','available quantities'],['before ordering more','before approving a purchase']),
      'expiry':('القريبة من انتهاء الصلاحية',['تواريخ التشغيلات','الكميات المتبقية في كل تشغيلة'],['ورتّب التشغيلات حسب أقرب تاريخ انتهاء','وابدأ بالأقرب انتهاءً']) if ar else
               ('nearing expiry',['batch dates','remaining batch quantities'],['and sort by expiry date','and check the earliest expiry first']),
      'stagnant':('بطيئة الحركة',['حركة المبيعات','الرصيد المتبقي','الطلب المتوقع'],['قبل إعادة الطلب','قبل زيادة المخزون']) if ar else
                 ('with slow sales',['sales history','remaining stock','forecast demand'],['before restocking','before increasing inventory'])
    }[risk]
    if gap:
        ends=['وراجع النواقص غير المغطاة','وأعطِ الأولوية للأقرب نفادًا'] if ar else ['and review uncovered demand','and prioritize the shortest stock coverage']
    words=([['عدد الأصناف','إجمالي الأصناف'],[kind],[str(n)+'،'],['راجع','افحص','تحقّق من'],objects,ends] if ar else
           [['Products','Items'],[kind],[str(n)+','],['review','check','verify'],objects,ends])
    words[1]=[kind+(' هو' if ar else ' total')]
    grammar='root ::= '+' '.join('('+' | '.join(json.dumps((' ' if i else '')+s,ensure_ascii=False) for s in opts)+')' for i,opts in enumerate(words))+' "."\n'
    system='اكتب ملخصا عربيا للمخزون مع إجراء عملي واحد.' if ar else 'Write one short inventory summary with a practical next step.'
    prompt=f'<|im_start|>system\n{system}<|im_end|>\n<|im_start|>user\n{kind} = {n}. '+('Uncovered demand.' if gap else '')+'<|im_end|>\n<|im_start|>assistant\n'
    return prompt,grammar,words

@lru_cache(maxsize=64)
def generate(risk,n,gap,lang):
    import itertools
    if not guard.acquire(blocking=False):raise BlockingIOError
    try:
        model=download()
        exe=cache/'qwen'
        if not exe.exists():
            shutil.copyfile(Path(__file__).with_name('qwen-linux'),exe)
            exe.chmod(0o700)
        prompt,grammar,words=language(risk,n,gap,lang)
        answer=subprocess.run([str(exe),str(model),grammar],input=prompt.encode(),capture_output=True,timeout=38,check=True).stdout.decode().strip()
        if not any(answer==' '.join(parts)+'.' for parts in itertools.product(*words)):raise ValueError("generation")
        return answer
    finally:guard.release()
