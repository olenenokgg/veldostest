
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS passport_type text;

CREATE TABLE IF NOT EXISTS public.battery_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.battery_types ENABLE ROW LEVEL SECURITY;

CREATE POLICY "authenticated read battery_types"
  ON public.battery_types FOR SELECT TO authenticated USING (true);

CREATE POLICY "owner/manager manage battery_types"
  ON public.battery_types FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'owner'::app_role) OR has_role(auth.uid(), 'manager'::app_role))
  WITH CHECK (has_role(auth.uid(), 'owner'::app_role) OR has_role(auth.uid(), 'manager'::app_role));

INSERT INTO public.battery_types (name) VALUES ('60V21Ah'), ('60V30Ah'), ('48V20Ah')
  ON CONFLICT (name) DO NOTHING;
