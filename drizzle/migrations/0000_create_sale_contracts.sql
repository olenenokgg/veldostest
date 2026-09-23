CREATE TABLE public.sale_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  sale_bike_id uuid REFERENCES public.sale_bikes(id) ON DELETE SET NULL,
  number text,
  buyer_name text NOT NULL,
  amount numeric NOT NULL DEFAULT 0,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.sale_contracts TO authenticated;
GRANT ALL ON public.sale_contracts TO service_role;
ALTER TABLE public.sale_contracts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff view sale_contracts" ON public.sale_contracts FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE POLICY "staff create sale_contracts" ON public.sale_contracts FOR INSERT TO authenticated WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "owner delete sale_contracts" ON public.sale_contracts FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'owner'));
CREATE INDEX sale_contracts_location_idx ON public.sale_contracts(location_id, created_at DESC);