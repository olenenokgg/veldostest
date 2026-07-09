
CREATE TABLE public.product_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  qty integer NOT NULL CHECK (qty > 0),
  cost numeric,
  note text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_receipts TO authenticated;
GRANT ALL ON public.product_receipts TO service_role;

ALTER TABLE public.product_receipts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff can view receipts" ON public.product_receipts
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'owner'::app_role) OR public.has_role(auth.uid(),'manager'::app_role));

CREATE POLICY "Staff can insert receipts" ON public.product_receipts
  FOR INSERT TO authenticated
  WITH CHECK (
    (public.has_role(auth.uid(),'owner'::app_role) OR public.has_role(auth.uid(),'manager'::app_role))
    AND created_by = auth.uid()
  );

CREATE POLICY "Owners can delete receipts" ON public.product_receipts
  FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(),'owner'::app_role));
