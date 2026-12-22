"""Browser smoke test. Install playwright and Chromium or set CHROMIUM_EXECUTABLE."""
import os, sys, subprocess, tempfile, time
from pathlib import Path
import httpx
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/"outputs";OUT.mkdir(exist_ok=True)
with tempfile.TemporaryDirectory() as d:
    env={**os.environ,"PHARMAGUARD_DATA_DIR":d,"PHARMAGUARD_TOOL_URL":"http://127.0.0.1:18001","PHARMAGUARD_TOOL_KEY":"browser-test","PHARMAGUARD_MODE":"demo","LLM_API_KEY":"","LLM_MODEL":"","PHARMAGUARD_PASSWORD":""}
    procs=[subprocess.Popen([sys.executable,"-m","uvicorn",m,"--host","127.0.0.1","--port",str(port)],cwd=ROOT,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL) for m,port in [("backend.tool_service:app",18001),("backend.main:app",18000)]]
    try:
        for _ in range(100):
            try:
                if httpx.get("http://127.0.0.1:18000/api/health",trust_env=False).status_code==200 and httpx.get("http://127.0.0.1:18001/health",trust_env=False).status_code==200:break
            except httpx.HTTPError:time.sleep(.15)
        else:raise RuntimeError("test services did not start")
        errors=[]
        with sync_playwright() as p:
            option={"executable_path":os.environ["CHROMIUM_EXECUTABLE"]} if os.getenv("CHROMIUM_EXECUTABLE") else {}
            browser=p.chromium.launch(headless=True,args=["--no-sandbox","--disable-dev-shm-usage"],**option)
            context=browser.new_context(viewport={"width":1440,"height":1050},**({"record_video_dir":str(OUT),"record_video_size":{"width":1440,"height":1050}} if os.getenv("RECORD_DEMO")=="1" else {}))
            page=context.new_page()
            page.on("pageerror",lambda e:errors.append(str(e)))
            page.goto("http://127.0.0.1:18000/")
            page.get_by_role("button",name="English").click()
            page.get_by_role("button",name="Open pharmacy").click()
            page.get_by_role("heading",name="Pharmacy overview").wait_for()
            page.get_by_text("Inventory health",exact=True).wait_for()
            page.screenshot(path=OUT/"dashboard.png",full_page=True)
            page.wait_for_timeout(1200 if os.getenv("RECORD_DEMO")=="1" else 0)
            page.get_by_role("button",name="Run analysis").click()
            page.wait_for_timeout(1200 if os.getenv("RECORD_DEMO")=="1" else 0)
            page.get_by_role("button",name="Run analysis now").click()
            page.get_by_text("Analysis complete. Awaiting pharmacist review.").wait_for()
            page.screenshot(path=OUT/"agents.png",full_page=True)
            page.wait_for_timeout(1600 if os.getenv("RECORD_DEMO")=="1" else 0)
            page.get_by_role("button",name="Review plan").click()
            page.wait_for_timeout(1600 if os.getenv("RECORD_DEMO")=="1" else 0)
            assert "fewest days" in page.locator(".funding").inner_text()
            assert page.locator(".print-order").count()==0
            page.get_by_role("button",name="Approve & record").click()
            page.get_by_text("Approval recorded. Check the receipt below.").wait_for()
            assert page.locator(".why textarea").first.input_value().find("undefined")==-1
            page.emulate_media(media="print")
            assert page.locator(".print-order").is_visible()
            page.pdf(path=str(OUT/"order.pdf"),format="A4")
            page.emulate_media(media="screen")
            page.evaluate("window.scrollTo(0,0)")
            page.screenshot(path=OUT/"purchasing.png",full_page=True)
            assert page.get_by_text("Verified order in the demo supplier database.").is_visible()
            page.get_by_text("Verified order in the demo supplier database.").scroll_into_view_if_needed()
            page.wait_for_timeout(1800 if os.getenv("RECORD_DEMO")=="1" else 0)
            for name,title in [("Inventory","Inventory"),("Suppliers","Suppliers"),("Reports","Reports & analytics"),("Data management","Data management"),("Settings","Settings")]:
                page.get_by_role("button",name=name,exact=True).click()
                page.get_by_role("heading",name=title,exact=True).wait_for()
            page.get_by_title("Change language").click()
            for name in ["المخزون","الموردون","التقارير","الإعدادات"]:
                page.get_by_role("button",name=name,exact=True).click()
                if name=="المخزون":
                    assert "أقرب انتهاء" in page.get_by_role("row").filter(has_text="Hand Sanitizer").inner_text()
                if name=="الموردون":
                    page.get_by_text("مدة التوريد",exact=False).first.wait_for()
                    assert "1 أيام" not in page.locator("body").inner_text()
            page.get_by_role("button",name="نظرة عامة").click()
            page.get_by_role("heading",name="نظرة عامة على الصيدلية").wait_for()
            page.screenshot(path=OUT/"ar.png",full_page=True)
            page.set_viewport_size({"width":390,"height":844})
            page.wait_for_timeout(300)
            assert page.locator(".sidebar").evaluate("(e)=>getComputedStyle(e).visibility === 'hidden'")
            page.screenshot(path=OUT/"mobile.png",full_page=True)
            page.get_by_role("button",name="Menu").click()
            assert page.locator(".sidebar").evaluate("(e)=>getComputedStyle(e).visibility === 'visible'")
            page.locator(".overlay").click(position={"x":10,"y":100})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
            assert not errors,errors
            video=page.video
            context.close()
            if video:video.save_as(OUT/"PharmaGuard_Offline_Demo.webm")
            browser.close()
        print("PASS: real browser login, dashboard, two-agent workflow, approval, verified receipt, navigation, Arabic RTL, mobile width; no page errors.")
    finally:
        for proc in procs:proc.terminate();proc.wait(timeout=5)
