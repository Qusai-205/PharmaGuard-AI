import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
const read=p=>readFileSync('node_modules/'+p)
const bundle={worker:read('tesseract.js/dist/worker.min.js').toString(),core:read('tesseract.js-core/tesseract-core-lstm.wasm.js').toString()}
for(const lang of ['ara','eng'])bundle[lang]=read('@tesseract.js-data/'+lang+'/4.0.0_best_int/'+lang+'.traineddata.gz').toString('base64')
const dir=process.argv.includes('--dev')?'public':'dist'
mkdirSync(dir,{recursive:true})
writeFileSync(dir+'/reader.js',read('tesseract.js/dist/tesseract.min.js')+'\n;window.PGReader='+JSON.stringify(bundle)+';')
