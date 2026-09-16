ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS audit_logs_location_idx ON public.audit_logs(location_id);

CREATE OR REPLACE FUNCTION public.log_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  rec_id uuid;
  rec_data jsonb;
  row_json jsonb;
  loc uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    row_json := to_jsonb(OLD);
    rec_data := jsonb_build_object('old', row_json);
    rec_id := (OLD).id;
  ELSIF TG_OP = 'INSERT' THEN
    row_json := to_jsonb(NEW);
    rec_data := jsonb_build_object('new', row_json);
    rec_id := (NEW).id;
  ELSE
    row_json := to_jsonb(NEW);
    rec_data := jsonb_build_object('old', to_jsonb(OLD), 'new', row_json);
    rec_id := (NEW).id;
  END IF;

  BEGIN
    IF row_json ? 'location_id' AND row_json->>'location_id' IS NOT NULL THEN
      loc := (row_json->>'location_id')::uuid;
    ELSIF row_json ? 'bike_id' AND row_json->>'bike_id' IS NOT NULL THEN
      SELECT b.location_id INTO loc FROM public.bikes b WHERE b.id = (row_json->>'bike_id')::uuid;
    ELSIF row_json ? 'product_id' AND row_json->>'product_id' IS NOT NULL THEN
      SELECT p.location_id INTO loc FROM public.products p WHERE p.id = (row_json->>'product_id')::uuid;
    END IF;
  EXCEPTION WHEN others THEN
    loc := NULL;
  END;

  INSERT INTO public.audit_logs(user_id, action, entity, entity_id, details, location_id)
  VALUES (auth.uid(), TG_OP, TG_TABLE_NAME, rec_id, rec_data, loc);

  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$$;

UPDATE public.audit_logs a
SET location_id = COALESCE(
  NULLIF(COALESCE(a.details->'new'->>'location_id', a.details->'old'->>'location_id'), '')::uuid,
  (SELECT b.location_id FROM public.bikes b
    WHERE b.id = NULLIF(COALESCE(a.details->'new'->>'bike_id', a.details->'old'->>'bike_id'), '')::uuid),
  (SELECT p.location_id FROM public.products p
    WHERE p.id = NULLIF(COALESCE(a.details->'new'->>'product_id', a.details->'old'->>'product_id'), '')::uuid)
)
WHERE a.location_id IS NULL;