-- Apply after supabase_schema.sql as the schema owner. Set a random login
-- password separately through a secret manager. Only synthetic demo tables.
CREATE ROLE pharmaguard_runtime LOGIN NOINHERIT;
GRANT USAGE ON SCHEMA public TO pharmaguard_runtime;
GRANT SELECT, INSERT ON public.products,public.batches,public.sales,public.offers,public.suppliers,public.orders,public.events,public.imports,public.runs,public.claim_mail TO pharmaguard_runtime;
GRANT SELECT ON public.settings TO pharmaguard_runtime;
GRANT UPDATE ON public.products,public.batches,public.sales,public.offers,public.suppliers,public.runs,public.settings,public.claim_mail TO pharmaguard_runtime;
GRANT USAGE ON SEQUENCE public.events_id_seq,public.imports_id_seq TO pharmaguard_runtime;
DO $runtime$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['products','batches','sales','offers','suppliers','orders','events','imports','runs','settings','claim_mail'] LOOP
   EXECUTE format('CREATE POLICY runtime_access ON public.%I FOR ALL TO pharmaguard_runtime USING (true) WITH CHECK (true)',t);
 END LOOP;
END $runtime$;
