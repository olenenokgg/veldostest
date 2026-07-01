
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

CREATE TABLE public.sale_bikes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  sku text,
  image_url text,
  images jsonb NOT NULL DEFAULT '[]'::jsonb,
  price numeric NOT NULL DEFAULT 0,
  cost numeric NOT NULL DEFAULT 0,
  stock integer NOT NULL DEFAULT 0,
  location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sale_bikes TO authenticated;
GRANT ALL ON public.sale_bikes TO service_role;
ALTER TABLE public.sale_bikes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth view sale_bikes" ON public.sale_bikes FOR SELECT USING (true);
CREATE POLICY "owner all sale_bikes" ON public.sale_bikes FOR ALL
  USING (has_role(auth.uid(), 'owner'::app_role))
  WITH CHECK (has_role(auth.uid(), 'owner'::app_role));
CREATE POLICY "manager update sale_bikes" ON public.sale_bikes FOR UPDATE
  USING (has_role(auth.uid(), 'manager'::app_role));

CREATE TABLE public.sale_bike_sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_bike_id uuid NOT NULL REFERENCES public.sale_bikes(id) ON DELETE CASCADE,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price numeric NOT NULL DEFAULT 0,
  total numeric NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sale_bike_sales TO authenticated;
GRANT ALL ON public.sale_bike_sales TO service_role;
ALTER TABLE public.sale_bike_sales ENABLE ROW LEVEL SECURITY;
CREATE POLICY "manager view sale_bike_sales" ON public.sale_bike_sales FOR SELECT
  USING (has_role(auth.uid(), 'manager'::app_role) OR has_role(auth.uid(), 'owner'::app_role));
CREATE POLICY "manager create sale_bike_sales" ON public.sale_bike_sales FOR INSERT
  WITH CHECK (has_role(auth.uid(), 'manager'::app_role) OR has_role(auth.uid(), 'owner'::app_role));
CREATE POLICY "owner all sale_bike_sales" ON public.sale_bike_sales FOR ALL
  USING (has_role(auth.uid(), 'owner'::app_role))
  WITH CHECK (has_role(auth.uid(), 'owner'::app_role));

CREATE OR REPLACE FUNCTION public.handle_sale_bike_sale()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.created_by IS NULL THEN NEW.created_by := auth.uid(); END IF;
  UPDATE public.sale_bikes SET stock = stock - NEW.quantity WHERE id = NEW.sale_bike_id;
  IF (SELECT stock FROM public.sale_bikes WHERE id = NEW.sale_bike_id) < 0 THEN
    RAISE EXCEPTION 'Недостаточно велосипедов на складе';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER trg_sale_bike_sale BEFORE INSERT ON public.sale_bike_sales
  FOR EACH ROW EXECUTE FUNCTION public.handle_sale_bike_sale();

CREATE TRIGGER trg_sale_bikes_updated BEFORE UPDATE ON public.sale_bikes
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_sale_bikes_audit AFTER INSERT OR UPDATE OR DELETE ON public.sale_bikes
  FOR EACH ROW EXECUTE FUNCTION public.log_audit();
CREATE TRIGGER trg_sale_bike_sales_audit AFTER INSERT OR UPDATE OR DELETE ON public.sale_bike_sales
  FOR EACH ROW EXECUTE FUNCTION public.log_audit();
