CREATE TABLE public.calendar_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id uuid REFERENCES public.locations(id) ON DELETE CASCADE,
  note_date date NOT NULL,
  text text NOT NULL,
  done boolean NOT NULL DEFAULT false,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.calendar_notes TO authenticated;
GRANT ALL ON public.calendar_notes TO service_role;
ALTER TABLE public.calendar_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff all calendar notes" ON public.calendar_notes FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'owner') OR (public.has_role(auth.uid(),'manager') AND (location_id IS NULL OR public.user_has_location(auth.uid(), location_id))))
  WITH CHECK (public.has_role(auth.uid(),'owner') OR (public.has_role(auth.uid(),'manager') AND (location_id IS NULL OR public.user_has_location(auth.uid(), location_id))));

CREATE TABLE public.bike_swaps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rental_id uuid NOT NULL REFERENCES public.rentals(id) ON DELETE CASCADE,
  from_bike_id uuid,
  to_bike_id uuid,
  location_id uuid REFERENCES public.locations(id),
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.bike_swaps TO authenticated;
GRANT ALL ON public.bike_swaps TO service_role;
ALTER TABLE public.bike_swaps ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff view swaps" ON public.bike_swaps FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'owner') OR public.has_role(auth.uid(),'manager'));
CREATE POLICY "staff insert swaps" ON public.bike_swaps FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(),'owner') OR public.has_role(auth.uid(),'manager'));

CREATE OR REPLACE FUNCTION public.log_bike_swap() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.bike_id IS DISTINCT FROM OLD.bike_id THEN
    INSERT INTO public.bike_swaps(rental_id, from_bike_id, to_bike_id, location_id, created_by)
    VALUES (NEW.id, OLD.bike_id, NEW.bike_id, (SELECT location_id FROM public.bikes WHERE id = NEW.bike_id), auth.uid());
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_log_bike_swap AFTER UPDATE OF bike_id ON public.rentals FOR EACH ROW EXECUTE FUNCTION public.log_bike_swap();