"""Run against the isolated local build only, on localhost."""
from playwright.sync_api import sync_playwright
from datetime import date,timedelta
import os,io
from openpyxl import load_workbook
from pathlib import Path
import secrets
with sync_playwright() as w:
 b=w.chromium.launch(executable_path=os.getenv('BROWSER_BIN') or None,args=['--no-sandbox','--disable-gpu'])
 p=b.new_page(viewport={'width':1366,'height':860})
 p.set_default_timeout(5500)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.on('dialog',lambda dialog:dialog.accept())
 p.goto('http://127.0.0.1:19762/')
 nav=lambda x:p.get_by_test_id('nav-'+x).click()
 click=lambda x:p.get_by_role('button',name=x,exact=True).first.click()
 def attach(field,name,buf):
  field.set_input_files({'name':name,'mimeType':'text/csv' if name.endswith('csv') else 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','buffer':buf})
 def upload(inp,name,buf):
  with p.expect_response('**/api/import') as res:
   attach(inp,name,buf)
   if name.endswith('.csv'):click('تحقق واستيراد')
  assert res.value.ok,res.value.text()
  p.wait_for_timeout(450)
 try:
  nav('claims');click('شروط التأمين')
  p.get_by_placeholder('اسم الجهة الجديدة').fill('Lab');click('إضافة')
  nav('claims');click('استيراد ملف')
  attach(p.locator('input[type=file]'),'c.csv',Path('tests/claim_review.csv').read_bytes())
  p.locator('.cg-item').first.wait_for()
  vault=p.locator('details').filter(has_text='سجل التدقيق المشفّر').first
  vault.locator('summary').first.click()
  secret=secrets.token_hex(12)
  vault.locator('input').fill(secret);click('حفظ مشفّر')
  p.get_by_text('تم تحديث السجل المشفّر').wait_for()
  saved=p.evaluate("localStorage.getItem('pg.audit.v1')")
  assert saved and all(s not in saved for s in ['T-04','Training Cream',secret,'13.20'])
  p.reload();nav('claims');vault.locator('summary').first.click()
  vault.locator('input').fill('incorrect-passphrase');click('فتح السجل')
  vault.get_by_text('تحقق من كلمة المرور',exact=False).wait_for()
  vault.locator('input').fill(secret);click('فتح السجل')
  vault.locator('details summary').first.click()
  assert '13.20' in vault.inner_text()
  print('Vault encryption, failure, reload OK',flush=True)
  nav('overview');click('إدارة البيانات')
  stock=p.locator('input[type=file]').first
  today=date.today()
  buf=('sku,name,batch_id,quantity,expiry,cost,minimum,daily_sales\nA,منتج,A1,2,'+str(today+timedelta(days=50))+',2,5,3\n').encode()
  upload(stock,'list.csv',buf)
  click('الموردون')
  wb=load_workbook('frontend/public/supplier-offers.xlsx')
  wb.active.append(['A','HH','مورد محلي',1,2,500,1,10,2])
  buf=io.BytesIO();wb.save(buf)
  upload(p.get_by_test_id('offers-file'),'offers.xlsx',buf.getvalue())
  p.get_by_text('مورد محلي',exact=False).first.wait_for()
  print('Inventory + XLSX OK',flush=True)
  click('القرارات المالية');click('اشتري أم أنتظر؟')
  p.get_by_placeholder('سعر البيع').first.fill('4')
  p.get_by_text('الفارق بسبب التأجيل').wait_for()
  assert '84.00' in p.locator('.studio .pg-panel').inner_text() and '42.00' in p.locator('.studio .pg-panel').inner_text()
  print('Finance',p.locator('.studio .pg-panel').inner_text()[-240:],flush=True)
  nav('simulator')
  p.get_by_test_id('scenario-verdict').wait_for()
  summary=p.locator('summary').filter(has_text='قارن الخطط الأربع')
  assert not p.get_by_test_id('scenario-compare-defer').is_visible()
  summary.click();p.get_by_test_id('scenario-compare-defer').click()
  assert 'تأجيل الشراء' in p.get_by_test_id('scenario-selected-summary').inner_text()
  p.set_viewport_size({'width':390,'height':844});p.wait_for_timeout(400)
  print('mobile width',p.evaluate('document.documentElement.scrollWidth'),flush=True)
  assert p.evaluate('document.documentElement.scrollWidth')<=391
  assert not errors,errors
  print('PASS optional comparison and mobile')
 except Exception:
  print(errors,p.locator('body').inner_text()[:680])
  raise
 finally:b.close()
