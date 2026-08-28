-- Products: allow managers to create new parts
DROP POLICY IF EXISTS "manager insert products" ON public.products;
CREATE POLICY "manager insert products" ON public.products FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'manager'::app_role));

-- Bikes: managers can insert/update but not delete
DROP POLICY IF EXISTS "owner/manager all bikes" ON public.bikes;

DROP POLICY IF EXISTS "owner all bikes" ON public.bikes;
CREATE POLICY "owner all bikes" ON public.bikes FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'owner'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'owner'::app_role));

DROP POLICY IF EXISTS "manager insert bikes" ON public.bikes;
CREATE POLICY "manager insert bikes" ON public.bikes FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'manager'::app_role));

DROP POLICY IF EXISTS "manager update bikes" ON public.bikes;
CREATE POLICY "manager update bikes" ON public.bikes FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'manager'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'manager'::app_role));

DROP POLICY IF EXISTS "manager view bikes" ON public.bikes;
CREATE POLICY "manager view bikes" ON public.bikes FOR SELECT TO authenticated
  USING (public.is_staff(auth.uid()));