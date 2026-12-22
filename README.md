# PharmaGuard AI
Pharmacy inventory decision support | RoboCraft-oriented MVP | December 2026

## Quick start (Windows)
1. Extract this ZIP into a normal folder. Open the PharmaGuardAI folder.
2. Install Python 3.12 and Node.js 20+. Double-click `setup.bat`: it creates the Python environment and builds the frontend (internet needed once).
3. Double-click `start.bat`. Open **http://127.0.0.1:8000** and select **Enter demo**. Keep the console open.
4. Click **Run AI analysis**, leave scope Auto, budget 200 JOD, horizon 14 days and expiry window 60 days. Click **Run agents**, then **Review plan**. Inspect evidence, edit quantities if desired, approve or reject.
5. Approve and check the distinct purchase-order receipt, the supplier-service record, and the CSV export. Recorded orders are demonstration records only, not orders sent to a real supplier.

## Linux/macOS
```sh
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python start.py
```
Build the frontend once: `cd frontend && npm ci && npm run build && cd ..` (Node.js 20+).

## Two deployment modes
Default **demo**: two cooperating deterministic operational agents with actual analytics and HTTP tool execution. A synthetic dataset is generated locally on first launch (12 products, 3 fictional suppliers and 30 dated sales observations per product). No API key required. The UI labels the offline planner and demo data; do not describe this as a live LLM run.

**LLM-enabled (real agents)** — recommended: Groq. Copy `.env.example` to `.env`, put your key from https://console.groq.com/keys in `LLM_API_KEY` (defaults: `LLM_BASE_URL=https://api.groq.com/openai/v1`, `LLM_MODEL=llama-3.3-70b-versatile`, `LLM_STRICT=0`) and run `start.bat`. Any OpenAI-compatible provider with function calling works (OpenAI, OpenRouter, local Ollama).

Each agent runs its own tool loop and decides what to call:
- Inventory Agent: `read_inventory`, `search_products(risk, query)`, `get_product(sku)`, `submit_findings(summary, products[priority, note])`.
- Procurement Agent: `get_offers(skus)` (all products in one call), `quote_offer(offer_id, quantity)`, `suggest_plan()`, `add_lines(lines[])` (batch), `remove_line(sku)`, `submit_plan(summary)`.

All numbers come from tools. Every order line is validated (supplier minimum, stock incl. bonus, budget); rejected calls go back to the model with the reason and the max affordable quantity. The agent can rank findings but cannot hide a computed risk. Orders still need pharmacist approval. A typical Groq run takes ~6 LLM calls. Each request has a timeout (`LLM_TIMEOUT`) and one retry on 429/5xx/timeouts, and the whole run has an LLM time budget (`LLM_RUN_BUDGET`). With `LLM_STRICT=0`, any LLM failure falls back to rule-based logic. The execution trace shows the mode (real LLM / rule-based / fallback) per agent, total runtime, LLM calls, retries and every rejected tool call with its reason.

**Database**: default is local SQLite (`data/app.sqlite`, `data/tool_data.sqlite`). To use Supabase/Postgres set `DATABASE_URL` to the Supabase connection string (Project Settings → Database → URI, pooler port 6543, `sslmode=require`). Tables are created on first start; both services share the database with separate tables.

## Deploy to Vercel
`vercel.json` builds the frontend (`frontend/dist`) and serves the API from one Python function (`api/index.py`). On Vercel the tool service runs in the same process (`PHARMAGUARD_TOOL_URL=inprocess`), still through its own API routes and key check. Set these in Vercel → Project → Settings → Environment Variables:

| Variable | Value |
|---|---|
| `DATABASE_URL` | Supabase transaction-pooler URI (port 6543). **Required for persistence**: without it each serverless instance gets its own temporary SQLite. |
| `LLM_BASE_URL` | `https://api.groq.com/openai/v1` |
| `LLM_MODEL` | `llama-3.3-70b-versatile` |
| `LLM_API_KEY` | your Groq key |
| `LLM_STRICT` | `0` |
| `PHARMAGUARD_SESSION_SECRET` | a long random string |
| `PHARMAGUARD_TOOL_KEY` | a long random string |

Then redeploy: `vercel --prod`.

## Architecture and tools
React/TypeScript/Tailwind and Recharts frontend served by FastAPI (8000). A distinct FastAPI tool service (8001) persists operational inventory/supplier/order records in its own tables (SQLite or Postgres); the core app uses separate tables for settings, sessions (signed token), runs, events, decisions and receipts.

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
