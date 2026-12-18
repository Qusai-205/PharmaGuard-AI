import os,io
from pathlib import Path
from openpyxl import Workbook
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_EXECUTABLE'),args=['--no-sandbox'])
 for width in [390,1366]:
  c=b.new_context(offline=True,viewport={'width':width,'height':870})
  t=c.new_page();t.set_default_timeout(3000);errors=[];net=[]
  t.on('pageerror',lambda e:errors.append(str(e)))
  t.on('request',lambda r:net.append(r.url) if r.url.startswith('http') else None)
  t.goto((root/'docs/index.html').as_uri())
  def click(name):t.get_by_role('button',name=name,exact=True).click()
  def nav(name):
   if width==390:click('Menu')
   click(name)
  print(width,errors,t.locator('body').inner_text()[:120],flush=True)
  click('الدخول للتجربة')
  click('تشغيل التحليل')
  click('بدء التحليل')
  click('مراجعة الخطة')
  print(t.locator('.funding').inner_text())
  assert t.locator('.qty').count()==2
  click('اعتماد وتسجيل')
  t.locator('.receipt').first.wait_for()
  nav('محرك القرار')
  t.get_by_role('spinbutton').first.fill('0')
  click('بدء التحليل');click('مراجعة الخطة')
  t.locator('.funding').first.wait_for();assert t.locator('.qty').count()==0
  click('رفض الخطة')
  nav('إدارة البيانات')
  for ext in ['csv','xlsx']:
   rows=[['sku','name','category','cost','minimum','batch_id','quantity','expiry','daily_sales'],['NEW-'+ext,'معقم '+ext,'نظافة',2,5,ext,1,'2028-01-01',2]]
   buf=io.BytesIO()
   if ext=='xlsx':
    book=Workbook()
    for row in rows:book.active.append(row)
    book.save(buf)
   else:buf.write(('\n'.join(','.join(map(str,row)) for row in rows)).encode())
   t.locator('input[type=file]').set_input_files({'name':'sample.'+ext,'mimeType':'application/octet-stream','buffer':buf.getvalue()})
   click('تحقق واستيراد')
   t.get_by_text('sample.'+ext,exact=True).filter(visible=True).first.wait_for()
   t.locator('td').filter(has_text='sample.'+ext).first.wait_for()
  nav('المخزون');assert 'معقم xlsx' in t.locator('body').inner_text()
  for page in ['الموردون','التقارير','الإعدادات']:nav(page)
  assert not errors and not net,(errors,net)
  print('PASS offline',width)
  c.close()
 b.close()
