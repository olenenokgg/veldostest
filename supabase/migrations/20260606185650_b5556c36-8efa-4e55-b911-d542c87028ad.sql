
-- =====================================================================
-- Defense-in-depth: revoke anon DML on all public tables.
-- Every existing RLS policy targets `authenticated`; none grants anon
-- access. Removing the underlying grants closes the gap so a policy
-- mistake cannot accidentally expose data to unauthenticated callers.
-- =====================================================================
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.relname
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind = 'r'
  LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', r.relname);
  END LOOP;
END$$;

-- =====================================================================
-- audit_logs: writes happen only via SECURITY DEFINER trigger
-- (public.log_audit) which bypasses table grants. Clients must never
-- be able to write or tamper with audit rows — revoke at grant level
-- so even a future permissive policy cannot enable it from the API.
-- =====================================================================
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.audit_logs FROM authenticated;
