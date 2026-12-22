"""Reproducible synthetic upload challenge, no personal records."""
import os,json
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont,ImageFilter
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
out=root/'outputs'/'ocr'
out.mkdir(parents=True,exist_ok=True)
cases=[
 ('tilted', ['Member: BX123','Product: Dermal Cream','Strength: 1%','Quantity: 3'],['BX123','Dermal Cream','1%','3']),
 ('arabic',['رمز المنتفع: ١٢٣٤','الصنف: كريم','التركيز: ٥ ملغ','الكمية: ٢'],['١٢٣٤','كريم','٥ ملغ','٢']),
 ('reordered',['Qty = 4','Strength: 10 mg','Product: Eye Drops','Member: B-204'],['B-204','Eye Drops','10 mg','4']),
 ('blur',['Member: B-2O4','Product: Saline Spray','Strength: 0.9%','Quantity: 2'],['B-2O4','Saline Spray','0.9%','2'])]
with sync_playwright() as pl:
 b=pl.chromium.launch(executable_path=os.getenv("CHROMIUM_EXECUTABLE"),args=['--no-sandbox'])
 page=b.new_page(viewport={'width':1080,'height':910})
 page.set_default_timeout(7000)
 page.goto(os.getenv('TEST_URL',(root/'docs/index.html').as_uri()))
 def click(s):page.get_by_role('button',name=s,exact=True).click()
 click('English');click('Open ClaimGuard')
 results=[]
 for name,lines,expected in cases:
  ar=name=='arabic'
  im=Image.new('RGB',(980,430),'#fafafa')
  font=ImageFont.truetype('DejaVuSans.ttf',56 if ar else 48)
  for i,line in enumerate(lines):
   ImageDraw.Draw(im).text((925 if ar else 62,32+92*i),line,font=font,anchor='ra' if ar else 'la',fill='#183344',direction='rtl' if ar else 'ltr')
  if name=='tilted':im=im.rotate(7,resample=Image.Resampling.BICUBIC,expand=True,fillcolor='white')
  if name=='blur':im=im.filter(ImageFilter.GaussianBlur(3.0))
  path=out/(name+'.png');im.save(path)
  click('Upload an image')
  page.get_by_label('Image language').select_option('ar' if ar else 'en')
  page.locator('input[type=file]').set_input_files(path)
  page.wait_for_function("()=>document.querySelector('.cg-trace') && !document.querySelector('.cg-scan input[type=file]').disabled",timeout=35000)
  raw=page.locator('textarea').input_value()
  details=page.locator('.ocr-row').all_inner_texts()
  vals=page.locator('.ocr-row bdi').all_inner_texts()
  assert len(details)==4 and 'Review' in details[0]
  assert page.get_by_role('button',name='Apply suggestions').is_disabled()
  for actual,wanted,status in zip(vals,expected,details):
   assert actual==wanted or 'Review' in status,(name,actual,status)
  if name in ('tilted','reordered'):assert vals==expected
  if name=='blur':
   page.locator('textarea').fill(raw.replace('B-204','B-2O4'))
   assert 'letter / digit' in page.locator('.ocr-row').first.inner_text()
  page.get_by_label('I verified flagged values against the image').check()
  click('Apply suggestions')
  applied=page.locator('.cg-grid input').evaluate_all('els=>els.map(e=>e.value)')
  assert applied==(expected if name=='blur' else vals)
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
  result=dict(name=name,expected=expected,raw=raw,values=vals,details=details)
  print(result,flush=True);results.append(result)
  page.on('dialog',lambda d:d.accept()) if name=='tilted' else None
  click('Back')
 (out/'results.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
 click('Try a sample image')
 page.get_by_role('button',name='Apply suggestions').wait_for(timeout=30000)
 page.get_by_label('I verified flagged values against the image').check()
 click('Apply suggestions')
 page.get_by_label('I checked the entries against the source documents').check()
 click('Save and compare')
 assert '13.20' in page.locator('.cg-amount').inner_text()
 assert page.get_by_role('button',name='Confirm review').is_disabled()
 print('PASS English review, synthetic upload, manual correction, approval guard')
 b.close()
