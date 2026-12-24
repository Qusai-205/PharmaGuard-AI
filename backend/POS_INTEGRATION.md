# PharmaGuard inventory synchronization

The hosted project is a shared synthetic demo. Do not send real pharmacy or patient data until tenant isolation, private authentication, and a vendor adapter are installed.

For a private installation, set PHARMAGUARD_POS_KEY (at least 32 random characters) and PHARMAGUARD_CRON_KEY in server environment variables.
For the hosted demo, the database owner can retrieve the POS key privately in the Supabase SQL editor using:
`select secret from pharmaguard_private.connector_secrets where purpose='pos';`
Do not publish that value or paste it into the frontend.

Send a JSON POST with Authorization: Bearer <POS key> to /api/integrations/pos/sync.
Body:
```json
{"sync_id":"pos-unique-uuid","captured_at":"<current ISO-8601 timestamp with timezone>","rows":[{"sku":"DEMO","name":"صنف تجريبي","category":"General","cost":2.5,"minimum":5,"batch_id":"DEMO-B1","quantity":12,"expiry":"2028-01-01","daily_sales":3}]}
```
Map the vendor's identifiers to stable SKU/batch IDs. Values are absolute physical stock and cumulative units sold today, not increments. Supply the same daily_sales across batches of a SKU. Omit daily_sales when unknown. Include zero balances explicitly for depleted batches; omissions do not delete or zero stock. Only current snapshots (within 15 min and current Amman day) accepted. Batch size 500. After retrying the latest successful ID with identical rows, the API returns duplicate=true; older timestamps or conflicting IDs are rejected. Capture timestamp must increase for each distinct snapshot. Status is visible on Data Management.

For a vendor that can automatically export current inventory CSV, run the included POS adapter on the POS computer using its own scheduler (read-only access to the exported file). For a vendor with API/webhooks, map its payload and send directly. The generic adapter does not fabricate a connection with a commercial vendor.

The hosted Supabase cron checks inventory, sales, batches, supplier quotes, and settings every 15 minutes. The same data produces no new draft until the next Amman day. New automatic drafts supersede older pending automatic drafts. Purchases still require explicit review.
