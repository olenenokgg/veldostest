
CREATE POLICY "boss manager view logs" ON public.audit_logs FOR SELECT TO authenticated
USING (public.is_boss(auth.uid()) OR (public.has_role(auth.uid(),'manager') AND (location_id IS NULL OR public.user_has_location(auth.uid(), location_id))));
CREATE POLICY "manager edit sales" ON public.product_sales FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'manager')) WITH CHECK (public.has_role(auth.uid(),'manager'));
CREATE POLICY "manager delete sales" ON public.product_sales FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'manager'));
CREATE POLICY "manager update expenses" ON public.expenses FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'manager')) WITH CHECK (public.has_role(auth.uid(),'manager'));
CREATE POLICY "manager delete expenses" ON public.expenses FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'manager'));
CREATE POLICY "manager update extensions" ON public.rental_extensions FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'manager')) WITH CHECK (public.has_role(auth.uid(),'manager'));
CREATE POLICY "manager delete extensions" ON public.rental_extensions FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'manager'));
