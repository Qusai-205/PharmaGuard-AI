# Jadara update • 2027-01-01

Local runs on isolated SQLite and a Chromium session. No production writes. Synthetic fixtures only. Older docs and test reports refer to earlier releases. No claim of field validation, live supplier connectivity, or improved forecast accuracy in a real pharmacy.

## Verification

- TypeScript and production Vite build passed. Main JS chunk 503.89 kB before gzip triggered a size advisory.
- 42 backend tests in separate test processes. Integration tests used local services. Provider tool tests used mocks. No live Postgres migration performed.
- Hosted adapter tested locally using isolated visitor databases.
- Arabic desktop flow and 390px simulator viewport in Chromium. Encrypted audit save, rejection of incorrect passphrase, recovery after reload, inventory CSV and supplier XLSX, and optional plan switching.
- Example with 3 daily units, 2 in stock, one day lead time, seven days extra wait and selling price 4 versus unit cost 2. Additional 21 unfilled units imply 84 in missed sales and 42 gross margin at risk in JOD.
- Seasonal positive tests are intentionally constructed signals. They test the acceptance rule, not a real-world improvement claim.

## Run output

```text
Vault encryption, failure, reload OK
Inventory + XLSX OK
Finance ة فقط. نضرب العجز بسعر البيع أو هامش الوحدة بعد طرح التكلفة. تقدير يفترض أن الطلب الفائت لن يُعوّض.

منتج · A
الخيار	مبيعات فائتة	ربح إجمالي فائت
شراء اليوم	4.00 د.أ	2.00 د.أ
تأجيل	88.00 د.أ	44.00 د.أ
الفارق بسبب التأجيل	84.00 د.أ	42.00 د.أ
mobile width 390
PASS optional comparison and mobile
PASS urgent coverage, ties, insufficient evidence, 52 budgets
proactive 0
----------------------------------------------------------------------
Ran 1 test in 0.363s

OK
stockout 0
----------------------------------------------------------------------
Ran 6 tests in 0.003s

OK
weekly 0
----------------------------------------------------------------------
Ran 5 tests in 0.050s

OK
seasonal 0
----------------------------------------------------------------------
Ran 5 tests in 0.025s

OK
integration 0
----------------------------------------------------------------------
Ran 11 tests in 5.684s

OK
local_ml 0
----------------------------------------------------------------------
Ran 4 tests in 0.019s

OK
llm_agents 0
----------------------------------------------------------------------
Ran 2 tests in 4.150s

OK
jadara 0
----------------------------------------------------------------------
Ran 8 tests in 1.473s

OK

PASS CSV, XLSX, duplicate rejection and session separation
PASS Arabic CSV, Excel, supplier, budget including bonuses and unavailable stock
```
