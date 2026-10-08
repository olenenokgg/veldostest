CREATE TABLE public.rental_extensions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rental_id uuid NOT NULL REFERENCES public.rentals(id) ON DELETE CASCADE,
  location_id uuid REFERENCES public.locations(id),
  days integer NOT NULL DEFAULT 0,
  amount numeric NOT NULL DEFAULT 0,
  payment_source text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.rental_extensions TO authenticated;
GRANT ALL ON public.rental_extensions TO service_role;
ALTER TABLE public.rental_extensions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff view extensions" ON public.rental_extensions FOR SELECT TO authenticated
  USING (has_role(auth.uid(),'owner') OR has_role(auth.uid(),'manager'));
CREATE POLICY "Staff add extensions" ON public.rental_extensions FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(),'owner') OR has_role(auth.uid(),'manager'));
CREATE POLICY "Owner delete extensions" ON public.rental_extensions FOR DELETE TO authenticated
  USING (has_role(auth.uid(),'owner'));

CREATE TABLE public.cash_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id uuid NOT NULL REFERENCES public.locations(id),
  kind text NOT NULL CHECK (kind IN ('set','withdrawal','deposit')),
  amount numeric NOT NULL CHECK (amount >= 0),
  note text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.cash_movements TO authenticated;
GRANT ALL ON public.cash_movements TO service_role;
ALTER TABLE public.cash_movements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff view cash" ON public.cash_movements FOR SELECT TO authenticated
  USING (has_role(auth.uid(),'owner') OR has_role(auth.uid(),'manager'));
CREATE POLICY "Staff add cash" ON public.cash_movements FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(),'owner') OR has_role(auth.uid(),'manager'));
CREATE POLICY "Owner delete cash" ON public.cash_movements FOR DELETE TO authenticated
  USING (has_role(auth.uid(),'owner'));

CREATE TABLE public.shift_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id uuid NOT NULL REFERENCES public.locations(id),
  report_date date NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  revenue numeric NOT NULL DEFAULT 0,
  cash_balance numeric NOT NULL DEFAULT 0,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.shift_reports TO authenticated;
GRANT ALL ON public.shift_reports TO service_role;
ALTER TABLE public.shift_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff view shift reports" ON public.shift_reports FOR SELECT TO authenticated
  USING (has_role(auth.uid(),'owner') OR has_role(auth.uid(),'manager'));
CREATE POLICY "Staff add shift reports" ON public.shift_reports FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(),'owner') OR has_role(auth.uid(),'manager'));
CREATE POLICY "Owner delete shift reports" ON public.shift_reports FOR DELETE TO authenticated
  USING (has_role(auth.uid(),'owner'));

INSERT INTO public.cash_movements (location_id, kind, amount, note, created_by) VALUES
  ('49a7a7ec-3194-4982-8b0e-3af713a6c0eb','set',53150,'Начальный остаток', NULL),
  ('b72c3259-d5e1-4020-935e-95cd37403947','set',16200,'Начальный остаток', NULL);