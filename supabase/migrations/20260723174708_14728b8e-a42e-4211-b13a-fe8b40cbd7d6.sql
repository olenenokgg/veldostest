
-- Masters can see ALL repairs (not only own/unassigned)
DROP POLICY IF EXISTS "master view own repairs" ON public.repairs;
CREATE POLICY "master view all repairs" ON public.repairs
  FOR SELECT TO authenticated
  USING (has_role(auth.uid(), 'repair_master'::app_role));

-- Masters can create/update product sales (so they can sell from the warehouse)
CREATE POLICY "master create sales" ON public.product_sales
  FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(), 'repair_master'::app_role));

CREATE POLICY "master view sales" ON public.product_sales
  FOR SELECT TO authenticated
  USING (has_role(auth.uid(), 'repair_master'::app_role));
