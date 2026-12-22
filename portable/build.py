"""Run after building frontend. Only synthetic data are bundled."""
import json,sys,subprocess,re
from pathlib import Path
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root))
from api.index import main,svc,start_session
start_session()
out=main.overview()
seed=dict(date=out['as_of'][:10],items=svc.inventory()['items'],settings=out['settings'],backtest=out['backtest'],**svc.suppliers())
here=root/'portable'
path=here/'seed.json'
path.write_text(json.dumps(seed))
try:
 engine=subprocess.check_output([str(root/'frontend/node_modules/.bin/esbuild'),'engine.js','--bundle','--minify','--global-name=Offline','--platform=browser','--target=es2020'],cwd=here,text=True)
finally:path.unlink()
dist=root/'frontend/dist'
html=(dist/'index.html').read_text()
js=(dist/re.search(r'src="/(assets/[^"]+.js)"',html)[1]).read_text()
css=(dist/re.search(r'href="/(assets/[^"]+.css)"',html)[1]).read_text()
html=re.sub(r'<link [^>]*>|<script [^>]*></script>','',html)
for a,b in [('Temporary session. Changes may reset. Use fictional data only.','Offline demo · Local processing only. Reloading clears changes.'),('جلسة مؤقتة وقد تُمسح التغييرات. استخدم بيانات وهمية فقط.','نسخة دون إنترنت · المعالجة داخل الجهاز. تُمسح التغييرات عند تحديث الصفحة.'),('خادم التجربة','جهازك'),('on the demo server','on this device'),('قاعدة بيانات الموردين التجريبية','ذاكرة الجلسة المحلية'),('demo supplier database','local session'),('قاعدة بيانات الموردين','ذاكرة الجلسة'),('supplier database','local session'),('Live quotes from the connected supplier tool.','Local demo offers.'),('عروض محدثة من أداة الموردين المتصلة.','عروض تجريبية محلية.'),('لن يُسجل الطلب خارج التطبيق قبل الموافقة.','تُحفظ الموافقة داخل الجلسة فقط.'),('No order is recorded outside this app until approval.','Approval is recorded only in this tab.'),('مساحة تجريبية · بيانات صيدلية مصطنعة','بيانات صيدلية مصطنعة'),('بيئة تجريبية','تجربة محلية'),('Demo environment','Offline demo')]:
 js=js.replace(a,b)
script=engine+'\n;(function(fetch,sessionStorage,localStorage){'+js+'\n})(Offline.localFetch,{getItem(){},setItem(){},removeItem(){}},{getItem(){},setItem(){}});'
html=html.replace('</head>','<style>'+css+'</style></head>').replace('</body>','<script>'+script.replace('</script','<\\/script')+'</script></body>')
(root/'docs/index.html').write_text(html)
import shutil
reader=dist/'reader.js'
shutil.copyfile(reader,root/'docs/reader.js')
(root.parent/'PharmaGuard_AI_V7_Offline.html').write_text(html.replace('</body>','<script>'+reader.read_text().replace('</script','<\\/script')+'</script></body>'))
