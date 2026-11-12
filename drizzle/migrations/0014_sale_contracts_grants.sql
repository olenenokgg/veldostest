GRANT SELECT, INSERT, UPDATE, DELETE ON public.sale_contracts TO authenticated;
GRANT ALL ON public.sale_contracts TO service_role;
CREATE POLICY "staff update sale_contracts" ON public.sale_contracts FOR UPDATE TO authenticated USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));