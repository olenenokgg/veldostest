-- Cities
CREATE TABLE public.cities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cities ENABLE ROW LEVEL SECURITY;

-- Locations (points within a city)
CREATE TABLE public.locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  city_id uuid NOT NULL REFERENCES public.cities(id) ON DELETE CASCADE,
  name text NOT NULL,
  address text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_locations_city ON public.locations(city_id);

-- User <-> location multi-mapping (managers, masters)
CREATE TABLE public.user_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  location_id uuid NOT NULL REFERENCES public.locations(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, location_id)
);
ALTER TABLE public.user_locations ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_user_locations_user ON public.user_locations(user_id);

-- Add location_id to bikes
ALTER TABLE public.bikes ADD COLUMN location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL;
CREATE INDEX idx_bikes_location ON public.bikes(location_id);

-- Helper: does a user have access to a given location
CREATE OR REPLACE FUNCTION public.user_has_location(_user_id uuid, _location_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT
    has_role(_user_id, 'owner'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.user_locations
      WHERE user_id = _user_id AND location_id = _location_id
    )
$$;

-- RLS: cities
CREATE POLICY "auth view cities" ON public.cities
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "owner manage cities" ON public.cities
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'owner'::app_role))
  WITH CHECK (has_role(auth.uid(), 'owner'::app_role));

-- RLS: locations
CREATE POLICY "auth view locations" ON public.locations
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "owner manage locations" ON public.locations
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'owner'::app_role))
  WITH CHECK (has_role(auth.uid(), 'owner'::app_role));

-- RLS: user_locations
CREATE POLICY "owner manage user_locations" ON public.user_locations
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'owner'::app_role))
  WITH CHECK (has_role(auth.uid(), 'owner'::app_role));
CREATE POLICY "user view own locations" ON public.user_locations
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "staff view all user_locations" ON public.user_locations
  FOR SELECT TO authenticated USING (is_staff(auth.uid()));

-- Seed cities
INSERT INTO public.cities (name) VALUES ('Москва'), ('Чебоксары')
ON CONFLICT (name) DO NOTHING;
