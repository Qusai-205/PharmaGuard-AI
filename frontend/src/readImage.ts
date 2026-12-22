let setup:Promise<void>|undefined
export async function readImage(file:File,arabic:boolean,progress:(n:number)=>void){
 const w=window as any
 if(!w.PGReader){
  if(!setup)setup=new Promise<void>((ok,fail)=>{
   const script=document.createElement('script');script.src='./reader.js'
   script.onload=()=>ok();script.onerror=()=>{setup=undefined;fail(Error())}
   document.head.appendChild(script)
  })
  await setup
 }
 const pack=w.PGReader
 const blob=(code:string)=>URL.createObjectURL(new Blob([code],{type:'text/javascript'}))
 const lang=arabic?'ara':'eng'
 // Resolve the worker's single language request from the embedded offline pack.
 const localLanguage="const internalFetch=self.fetch.bind(self);self.fetch=async url=>String(url).endsWith('.traineddata.gz')?new Response(Uint8Array.from(atob('"+pack[lang]+"'),c=>c.charCodeAt(0))):internalFetch(url);\n"
 const workerPath=blob(localLanguage+pack.core+'\n;self.TesseractCore=TesseractCore;\n'+pack.worker)
 let worker
 try{

  worker=await w.Tesseract.createWorker(lang,1,{langPath:'./',workerPath,workerBlobURL:false,corePath:'bundled.js',cacheMethod:'none',logger:(m:any)=>{if(m.status==='recognizing text')progress(Math.round(m.progress*100))}})
  await worker.setParameters({tessedit_pageseg_mode:'6'})
  const result=await worker.recognize(file)
  return String(result.data.text).trim()
 }finally{if(worker)await worker.terminate();URL.revokeObjectURL(workerPath)}
}

// The image itself is the only input to OCR. No fallback field values.
export async function exampleScan(){
 const c=document.createElement('canvas')
 c.width=1080;c.height=580
 const ctx=c.getContext('2d')!
 ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height)
 ctx.fillStyle='#162d3f';ctx.font='46px Arial, sans-serif'
 ;['Member: BX123','Product: Dermal Cream','Strength: 1%','Quantity: 3','Insurer: Demo A','Price: 12','Share: 10'].forEach((text,i)=>ctx.fillText(text,48,70+i*74))
 const blob=await new Promise<Blob>((ok,fail)=>c.toBlob(b=>b?ok(b):fail(Error())))
 return new File([blob],'dispensing.png',{type:'image/png'})
}
