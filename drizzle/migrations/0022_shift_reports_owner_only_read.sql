DROP POLICY IF EXISTS "Staff view shift reports" ON public.shift_reports;
CREATE POLICY "Owner view shift reports" ON public.shift_reports FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'owner'));