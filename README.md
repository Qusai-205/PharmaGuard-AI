# PharmaGuard AI · V7

## نتائج اختبار القراءة

جرّب رفع الصور الأربع المولّدة من tests/test_ocr.py باللغة المناسبة. تظهر النتائج في outputs/ocr/results.json. على Chromium في بيئة الاختبار قرأ النظام ٤ من ٤ في الصورة المائلة بسبع درجات، و٤ من ٤ عند تبديل الترتيب، و٣ من ٤ في الصورة الضبابية، و١ من ٤ بالعربية. هذه عيّنة مصطنعة صغيرة ولا تقيس دقة المستندات الحقيقية. لا تستخدم صور مرضى حقيقيين.

Each field shows the minimum Tesseract word score on the corresponding line. No score is assigned to missing, ambiguous, manually changed or unaligned lines. Scores are not calibrated probabilities. OCR uses automatic deskew and label-based parsing. The comparison rules are deterministic. This module has no LLM or autonomous planning. All beneficiary codes, Arabic numeric fields, inconsistencies and scores below 85 trigger review. The blur fixture misreads O as zero at 90/100. The SMTP video in docs/ is a recording of the local sandbox UI and does not indicate that the static website sends email.

## تجربة التدقيق والبريد

- من **ابدأ التدقيق** اختر **جرّب صورة جاهزة**. الوصفة والموافقة معبأتان للتجربة. يقرأ Tesseract صورة سجل صرف مولّدة داخل الجهاز ويعرض النص والاقتراحات. راجعها ثم استخدم القيم المقترحة وأكمل المراجعة اليدوية. ما زال التوقيع والمرفق يتطلبان تحقق الصيدلي.
- في CG-105 نغيّر الكمية ثم السعر ثم نسبة التحمّل ونحسب فرق كل خطوة بالفلس. يوضح CG-101 سبب إيقاف الحساب. لا تعتمد أي نتيجة دون مراجعة الأصل.
- على Windows شغّل setup.bat مرة واحدة ثم start-sandbox.bat وافتح http://127.0.0.1:8000 . اختر **CG-103** ثم **اعتماد المراجعة**، وافق على الإرسال واضغط **إرسال الإيصال**. راقب سجل البريد. لا يرسل خادم الاختبار لأي صندوق خارجي.
- على Linux أو macOS بعد تثبيت requirements.txt شغّل الأمر التالي من مجلد المشروع.

```sh
MAIL_MODE=sandbox MAIL_TO=demo@example.test MAIL_FROM=sender@example.test SMTP_PORT=1025 python start.py
```

## Server-side delivery

The mail path only accepts explicit authenticated approval of the synthetic receipts CG-103 (2.40 JOD) and corrected CG-105 (19.20 JOD). The server fixes the amounts, destination and envelope. No documents, comments or patient fields enter the message. Browser-only builds do not send. The sandbox opens a local SMTP listener on loopback, with an in-memory inbox and no relay. The mail audit survives restarts in data/claim-mail.sqlite. Approval of each send is explicit. The demo login is shared and does not verify professional identity.

For real SMTP use start.py or start.bat with server environment variables or an untracked .env copied from .env.example. Set MAIL_MODE=smtp, MAIL_TO to a controlled test inbox, MAIL_FROM to a verified sender, SMTP_HOST, SMTP_PORT (implicit TLS, default 465), SMTP_USER, SMTP_PASSWORD and PHARMAGUARD_PASSWORD. Use HTTPS and a strong login. Never put secrets in VITE variables. Use MAIL_DATABASE_URL for a protected persistent PostgreSQL database, required on Vercel. Vercel does not run the loopback sandbox. Login sessions there are temporary. The PostgreSQL and real SMTP options need deployment-specific validation.

Three logged attempts per rolling minute per mode across the installation. Successful, in-flight and ambiguous submissions block repeat sends per reference and mode. A connection or explicit SMTP refusal can be retried after review. An interrupted pending/unknown result requires checking the SMTP logs before any administrative reconciliation. Acceptance does not prove inbox delivery. Local and live channels have separate deduplication keys.

Run python tests/test_mail.py for the isolated SMTP browser, connection failure, retry, persistence, rate and concurrency checks. Use a fresh isolated data directory for independently repeated demos.

واجهة واحدة بالعربي والإنجليزي. اختر **ابدأ التدقيق** لمراجعة التأمين أو **دخول الصيدلية** للمخزون والمشتريات. اضغط مساعدة لشرح البداية. استخدم بيانات وهمية فقط.

## تجربة في دقيقتين

1. افتح **CG-105**. راجع الفرق بين الموافقة وسجل الصرف. في هذا المثال الوهمي فقط، صحّح سجل الصرف من 3 إلى 2 ونسبة التحمل من 10 إلى 20 وفق الأصل، ثم أكّد المراجعة واحفظ. فرق 13.20 دينار يصبح صفرًا.
2. اعتمد المراجعة وسجّل إجمالي ما دُفع حتى الآن، مثل 18 من 19.20. سيظهر المتبقي 1.20 دينار. استخدم طباعة أو PDF للاحتفاظ بالنتيجة. لا تغيّر مستندًا حقيقيًا لمجرد تحقيق التطابق.
3. افتح **CG-101**. اختلاف رمز المنتفع يمنع عرض تقدير مالي. جرّب استيراد ملف عبر تنزيل نموذج CSV وإعادة رفعه. مرجع مستقل لكل بند، 200 بند كحد أقصى للملف.
4. ارجع للرئيسية واختر دخول الصيدلية ثم القرارات المالية. جرّب تغيير الميزانية ومهلة الشراء، أو استورد نموذج ربط البرامج.

## Scope and data handling

ClaimGuard compares three transcribed sources per line. Local Tesseract OCR reads one printed Arabic or English image at a time. Choose the image language and check the text against the original before applying fields. Labels such as Member, Product, Strength and Quantity followed by a colon work best. Handwriting, signatures, attachment contents and insurer eligibility are not verified. The signature and attachment checks use manual declarations. Demo A/B have fictional rules. Payment entries replace the cumulative total. Claims, rules and notes stay in tab memory until reload. There is no payer submission, patient database, clinical advice or certified compliance. Review flags use deterministic rules and exact normalized text. The displayed difference is not a confirmed saving.

The financial workspace uses estimates, manually provided offers and CSV field mapping. Matching is illustrative. It does not authorize stock transfers, send messages or connect to a live POS. The pharmacy server demo uses temporary storage. Never enter identifiable or confidential data. The original V1–V4 documents below describe the earlier inventory module. Competition eligibility remains unverified.

For the static edition serve docs/ including reader.js. The optional OCR bundle loads on demand. The build also produces PharmaGuard_AI_V7_Offline.html one directory above the repo with the reader embedded. Run python tests/test_claims.py after installing Pillow, Playwright, Chromium and DejaVu Sans. TEST_URL overrides the default static file. See docs/LICENSES.txt for OCR, font and parser notices.


## Quick start (Windows)
1. Extract this ZIP into a normal folder. Open the PharmaGuardAI folder.
2. Install Python 3.11 or 3.12 if needed. Double-click `setup.bat` to create an isolated environment and install dependencies (internet needed once).
3. Double-click `start.bat`. Open **http://127.0.0.1:8000** and select **Open pharmacy**. Keep the console open.
4. Click **Run AI analysis**, leave scope Auto, budget 200 JOD, horizon 14 days and expiry window 60 days. Click **Run agents**, then **Review plan**. Inspect evidence, edit quantities if desired, approve or reject.
5. Approve and check the distinct purchase-order receipt, the supplier-service record, and the CSV export. Recorded orders are demonstration records only, not orders sent to a real supplier.

## Linux/macOS
```sh
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python start.py
```
The production frontend is included. To modify/rebuild its source: install Node.js 20+, run `cd frontend && npm ci && npm run build` and return to root. Then restart.

## Two deployment modes
Default **demo**: two cooperating deterministic operational agents with actual analytics and HTTP tool execution. A synthetic dataset is generated locally on first launch (12 products, 3 fictional suppliers and 84 dated sales observations per product). No API key required. The UI labels the offline planner and demo data; do not describe this as a live LLM run.

**LLM-enabled (real agents, recommended: Groq)**: copy `.env.example` to `.env` and set `LLM_API_KEY` (key from https://console.groq.com/keys), `LLM_BASE_URL=https://api.groq.com/openai/v1`, `LLM_MODEL=llama-3.3-70b-versatile`, `LLM_STRICT=0`. Any OpenAI-compatible provider with function calling works (OpenAI, OpenRouter, local Ollama). Each agent runs its own tool loop and decides what to call:
- Inventory Agent: `read_inventory`, `search_products(risk, query)`, `get_product(sku)`, `submit_findings(summary, products[priority, note])`.
- Procurement Agent: `get_offers(skus)` (one call for all products), `quote_offer(offer_id, quantity)`, `suggest_plan()`, `add_lines(lines[])` (batch), `remove_line(sku)`, `submit_plan(summary)`.

All numbers come from the analytics/tools; every order line is validated (supplier minimum, stock incl. bonus, budget) and rejected calls go back to the model with the reason and the max affordable quantity. The agent can rank findings but cannot hide a computed risk; orders still need pharmacist approval. Typical Groq run: ~6 LLM calls. Each request has a timeout (`LLM_TIMEOUT`) and one retry on 429/5xx/timeouts; the run has an LLM time budget (`LLM_RUN_BUDGET`). With `LLM_STRICT=0`, any LLM failure falls back to the rule-based agents; `LLM_STRICT=1` shows the failure instead (use for judging). The execution trace shows the mode per agent (real LLM / rule-based / fallback), runtime, LLM calls, retries and every rejected tool call.

**Database**: local SQLite by default. Set `DATABASE_URL` to a Supabase/Postgres URI (Supabase → Project Settings → Database → Transaction pooler, port 6543) to store everything in Postgres; tables are created on first start. To create them yourself first, run [`supabase_schema.sql`](supabase_schema.sql) in Supabase → SQL Editor (idempotent; it enables Row Level Security so Supabase's public REST API cannot read the tables). Claim e-mail uses `MAIL_DATABASE_URL`, or `DATABASE_URL` when that is not set.

## Architecture and tools
React/TypeScript/Tailwind and Recharts frontend served by FastAPI (8000). A distinct FastAPI tool service (8001) persists operational inventory/supplier/order records in its own tables (SQLite, or Postgres via DATABASE_URL); the core app uses a separate SQLite DB for settings, sessions (signed token), runs, events, decisions and receipts.

- Tool 1: GET /inventory — real database query for products, expiry batches, sales, outstanding quantities and timestamps.
- Tool 2: GET /suppliers — real query for prices, minimum orders, bonuses, lead times and current stock.
- Action: POST /orders — writes an idempotent purchase-order record to the separate service only after approval, checks updated quotes and pending orders, reserves demo supplier stock, then GET /orders independently verifies the write.
- The two tools are distinct functions on a locally hosted external-to-core API service; they are not separate third-party vendors. All sample data and supplier identities are fictional. Confirm with the RoboCraft jury whether this satisfies their external-tool criterion. Set PHARMAGUARD_TOOL_URL to an authorized compatible external service to integrate real operations.

## Input and settings
Import CSV / XLSX from Data management. Download the template. Required headers: sku,name,category,cost,minimum,batch_id,quantity,expiry. Optional daily_sales supplies one observation for the current date; it does not fabricate a historical time series. Expiry format YYYY-MM-DD. Duplicate batch IDs within a file and inconsistent product fields are rejected. Existing batch IDs update quantities/expiry. Existing records remain unless explicitly updated. Supplier offers are editable via Suppliers; use supplier ID, product, current price, availability, lead times and bonus rules. No patient data is permitted.
 
Default budget and thresholds can be changed from Settings. Use English/Arabic switch (RTL). Aggregate sales series and inventory risk are derived from actual stored demo observations. Dates in generated data follow local system clock. 

## Tests
```sh
python tests/test_integration.py
```
Starts isolated temporary databases and both HTTP services on 18000/18001. For real-browser smoke checks, install Playwright and Chromium:
```sh
pip install playwright
python -m playwright install chromium
python tests/test_browser.py
```
Set CHROMIUM_EXECUTABLE to an available browser executable if necessary. Screenshots in outputs/ are evidence of one local demo test, not a live provider verification. Use a fresh data directory for a clean demonstration: stop the app, back up data/*.sqlite, then run with a new PHARMAGUARD_DATA_DIR. Do not delete operational data.

## Security and limitations
Default localhost only. For private mode configure PHARMAGUARD_MODE=private, PHARMAGUARD_PASSWORD, PHARMAGUARD_SESSION_SECRET and PHARMAGUARD_TOOL_KEY; no default sample data are seeded. This is a single-pharmacist workspace; production accounts, roles, tenant isolation, HTTPS, rate limiting, backups, procurement receiving/cancellation, POS connectors, external notifications, and real supplier integration are not completed. Demo supplier availability is reserved after approval, not a real financial transaction. Statistical forecasts are approximate and limited by recorded history; no medical recommendations. Stale quote and pending-order changes require a fresh analysis. Full live LLM testing and third-party integrations need credentials and authorization. 

## Competition restriction
See docs/COMPLIANCE.md. The previously supplied RoboCraft 2.0.0 Phase Two guide specifies deadline December 15, 2026, and requires written approval for changing the original problem/track. This package does not establish eligibility, official submission, or judge acceptance.

## Evidence
`outputs/PharmaGuard_Offline_Demo.mp4` contains a screen recording of the actual offline demo workflow (not an animated mockup). See `outputs/` for screenshots and `docs/COMPLIANCE.md` for outstanding judging criteria. Browser testing used a headless Chromium engine and validated desktop/RTL mobile navigation; a live model was not tested.

## Vercel hosted demo
Import the repository root with the Other preset and leave build overrides off. vercel.json builds the frontend and sends API requests to api/index.py, which runs the analytics and supplier tools in one function. Two modes:
- **Without `DATABASE_URL`**: isolated temporary SQLite per visitor (sessions reset on cold start; imports limited to 2 MB / 500 rows).
- **With `DATABASE_URL` (Supabase)**: one shared persistent workspace.

Project environment variables: `DATABASE_URL`, `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`, `LLM_STRICT=0`, `PHARMAGUARD_SESSION_SECRET`, `PHARMAGUARD_TOOL_KEY` (plus the `MAIL_*` / `SMTP_*` settings for claim e-mail). Without `LLM_API_KEY` the agents run rule-based. No real supplier orders are sent. See [V2](docs/V2.md). Use fictional data only.

## Independent browser demo (V7)

Open docs/index.html directly in a modern desktop browser, or serve docs/ as a static site (GitHub Pages). The main file includes React, CSS, example data and the portable JS planner. No application server or login account is needed. Only use synthetic files. The demo processes CSV and XLSX in the browser. Reload to erase the session. Approved orders are recorded in tab memory only. PDF printing uses the browser. WhatsApp and mail links open separate apps if selected. No external tool or LLM execution is claimed for this edition. The synthetic historical comparison is captured at build time and hidden after imports.

Rebuild with Python dependencies installed, npm ci --prefix frontend, npm run build --prefix frontend, npm ci --prefix portable, then python portable/build.py from the repository root. For offline regression tests run python tests/test_portable.py with Python Playwright and Chromium. Set CHROMIUM_EXECUTABLE to a custom Chromium path if necessary.

The Vercel edition continues to run Python and temporary per-visitor SQLite. The demo login now returns its first overview in the same response. The Excel parser loads only on XLSX import. Both editions draw the sales chart with inline SVG.
