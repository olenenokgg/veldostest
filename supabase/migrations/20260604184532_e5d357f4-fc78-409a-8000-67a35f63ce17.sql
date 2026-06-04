
-- 1. Drop overly broad is_staff()-based SELECT policies
DROP POLICY IF EXISTS "staff view bikes" ON public.bikes;
DROP POLICY IF EXISTS "staff view products" ON public.products;
DROP POLICY IF EXISTS "staff view batteries" ON public.batteries;
DROP POLICY IF EXISTS "staff view profiles" ON public.profiles;
DROP POLICY IF EXISTS "staff view all user_locations" ON public.user_locations;

-- Restore narrow access where needed
CREATE POLICY "manager view profiles" ON public.profiles FOR SELECT TO authenticated
  USING (has_role(auth.uid(),'manager'::app_role));

CREATE POLICY "repair_master view batteries" ON public.batteries FOR SELECT TO authenticated
  USING (has_role(auth.uid(),'repair_master'::app_role));

-- Keep authenticated SELECT on products via existing "auth view products" policy
-- Keep "masters view bikes" so repair_masters can still see bikes

-- 2. Restrict masters customer access to only customers linked to their assigned repairs
DROP POLICY IF EXISTS "masters view customers" ON public.customers;
CREATE POLICY "masters view assigned customers" ON public.customers FOR SELECT TO authenticated
  USING (
    has_role(auth.uid(),'repair_master'::app_role)
    AND EXISTS (
      SELECT 1 FROM public.repairs r
      WHERE r.customer_id = customers.id
        AND r.master_id = auth.uid()
    )
  );

-- 3. Restrict rental-docs storage to owner/manager only
DROP POLICY IF EXISTS "staff read rental-docs" ON storage.objects;
DROP POLICY IF EXISTS "staff upload rental-docs" ON storage.objects;
DROP POLICY IF EXISTS "staff update rental-docs" ON storage.objects;
DROP POLICY IF EXISTS "staff delete rental-docs" ON storage.objects;

CREATE POLICY "owner/manager read rental-docs" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id='rental-docs' AND (has_role(auth.uid(),'owner'::app_role) OR has_role(auth.uid(),'manager'::app_role)));

CREATE POLICY "owner/manager upload rental-docs" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id='rental-docs'
    AND (has_role(auth.uid(),'owner'::app_role) OR has_role(auth.uid(),'manager'::app_role))
    AND name ~ '^[A-Za-z0-9/_.,=-]+$'
  );

CREATE POLICY "owner/manager update rental-docs" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id='rental-docs' AND (has_role(auth.uid(),'owner'::app_role) OR has_role(auth.uid(),'manager'::app_role)))
  WITH CHECK (
    bucket_id='rental-docs'
    AND (has_role(auth.uid(),'owner'::app_role) OR has_role(auth.uid(),'manager'::app_role))
    AND name ~ '^[A-Za-z0-9/_.,=-]+$'
  );

CREATE POLICY "owner/manager delete rental-docs" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id='rental-docs' AND (has_role(auth.uid(),'owner'::app_role) OR has_role(auth.uid(),'manager'::app_role)));

-- 4. Public product-images bucket: drop wide SELECT policy.
-- Public buckets serve files via the public CDN endpoint without needing an RLS SELECT policy,
-- so dropping this policy stops bucket listing without breaking direct file access.
DROP POLICY IF EXISTS "public read product-images" ON storage.objects;

-- 5. Restrictive INSERT policy on user_roles (defense in depth against self-escalation)
DROP POLICY IF EXISTS "only owners insert user_roles" ON public.user_roles;
CREATE POLICY "only owners insert user_roles" ON public.user_roles
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(),'owner'::app_role));

-- 6. Revoke EXECUTE on SECURITY DEFINER helpers from anon/public
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.is_staff(uuid) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.get_masters() FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.get_available_bikes(uuid[]) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.claim_repair(uuid) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.bike_profit(uuid) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.user_has_location(uuid, uuid) FROM anon, public;
