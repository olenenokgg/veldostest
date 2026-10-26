DROP POLICY IF EXISTS "master create repairs" ON public.repairs;
CREATE POLICY "master create repairs" ON public.repairs FOR INSERT TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'repair_master'::app_role));

CREATE POLICY "masters view customers" ON public.customers FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'repair_master'::app_role));
CREATE POLICY "masters insert customers" ON public.customers FOR INSERT TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'repair_master'::app_role));

CREATE POLICY "master add parts to new repairs" ON public.repair_parts FOR INSERT TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'repair_master'::app_role) AND EXISTS (
  SELECT 1 FROM public.repairs r WHERE r.id = repair_parts.repair_id AND r.status = 'in_progress'));