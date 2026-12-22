"""Local SMTP integration. No external recipients or provider credentials."""
import os,sys,subprocess,tempfile,time,email,email.policy, socket
from pathlib import Path
import httpx
from playwright.sync_api import sync_playwright,expect
from aiosmtpd.controller import Controller
from concurrent.futures import ThreadPoolExecutor
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from backend.mail_sandbox import Inbox
def free():
    with socket.socket() as s:
        s.bind(('127.0.0.1',0))
        return s.getsockname()[1]
port=free()
os.environ['MAIL_TO']='demo@example.test'
box=Inbox()
server=Controller(box,hostname='127.0.0.1',port=port)
server.start()
with tempfile.TemporaryDirectory() as d:
    env={**os.environ,'MAIL_MODE':'sandbox','MAIL_DATABASE_URL':'','VERCEL':'','SMTP_PORT':str(port),'MAIL_FROM':'sender@example.test','PHARMAGUARD_PASSWORD':'','PHARMAGUARD_MODE':'demo','PHARMAGUARD_DATA_DIR':d}
    web=free()
    base='http://127.0.0.1:'+str(web)
    proc=subprocess.Popen([sys.executable,'-m','uvicorn','backend.main:app','--port',str(web)],env=env,cwd=ROOT,stdout=subprocess.DEVNULL)
    try:
        c=httpx.Client(base_url=base,trust_env=False)
        for _ in range(100):
            try:
                health=c.get('/api/health')
                break
            except httpx.HTTPError:time.sleep(.1)
        assert health.json()['mail']['enabled'] and 'demo@example.test' not in health.text
        url='/api/receipts/CG-103'
        payload={'amount_fils':2400,'approved':True}
        assert c.post(url,json=payload).status_code==401
        c.headers['Authorization']='Bearer '+c.post('/api/login',json={}).json()['token']
        for change in [{'approved':False},{'amount_fils':2300},{'to':'someone@example.test'}]:
            assert c.post(url,json={**payload,**change}).status_code in [403,422]
        with sync_playwright() as p:
            b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_EXECUTABLE'),args=['--no-sandbox'])
            page=b.new_page(viewport={'width':390,'height':860})
            page.set_default_timeout(7000)
            def btn(name):return page.get_by_role('button',name=name,exact=True)
            def review():
                page.goto(base)
                btn('ابدأ التدقيق').click()
                page.locator('.cg-item').filter(has_text='CG-103').click()
                btn('اعتماد المراجعة').click()
            review()
            assert btn('إرسال الإيصال').is_disabled() and not box.messages
            server.stop()
            page.locator('.cg-send input').check()
            btn('إرسال الإيصال').click()
            log=page.locator('.cg-mail-log')
            expect(log).to_contain_text('تعذّر الاتصال')
            assert not box.messages
            server=Controller(box,hostname='127.0.0.1',port=port)
            server.start()
            page.locator('.cg-send input').check()
            btn('إرسال الإيصال').click()
            expect(log).to_contain_text('استلم خادم الاختبار')
            assert len(box.messages)==1
            msg=email.message_from_bytes(box.messages[0],policy=email.policy.default)
            assert msg['To']==env['MAIL_TO'] and msg.get_content().strip()=='CG-103 | 2.40 JOD'
            assert env['MAIL_TO'] not in page.locator('body').inner_text()
            print(log.inner_text())
            review()
            expect(log).to_contain_text('استلم خادم الاختبار')
            assert not btn('إرسال الإيصال').count()
            b.close()
        assert c.post(url,json=payload).json()['status']=='duplicate'
        assert c.post(url,json=payload).json()['status']=='limited'
        assert len(box.messages)==1
        from backend import claim_mail
        os.environ.update(env)
        with tempfile.TemporaryDirectory() as other,ThreadPoolExecutor(2) as pool:
            results=list(pool.map(lambda _:claim_mail.dispatch(other,'CG-105',claim_mail.Approval(approved=True,amount_fils=19200))['status'],range(2)))
            assert sorted(results)==['accepted','duplicate'] and len(box.messages)==2
        print('PASS live sandbox SMTP, refusal, retry, redaction, persistence, concurrent dedupe and rate limit')
    finally:
        proc.terminate();proc.wait()
        server.stop(no_assert=True)
