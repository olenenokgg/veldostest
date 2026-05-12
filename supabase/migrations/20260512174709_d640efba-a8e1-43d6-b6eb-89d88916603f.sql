
CREATE TABLE public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  action text not null,
  entity text not null,
  entity_id uuid,
  details jsonb,
  created_at timestamptz not null default now()
);

CREATE INDEX idx_audit_user ON public.audit_logs(user_id, created_at DESC);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users view own logs" ON public.audit_logs
FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE POLICY "owner views all logs" ON public.audit_logs
FOR SELECT TO authenticated USING (has_role(auth.uid(), 'owner'::app_role));

CREATE OR REPLACE FUNCTION public.log_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  rec_id uuid;
  rec_data jsonb;
BEGIN
  IF TG_OP = 'DELETE' THEN
    rec_data := to_jsonb(OLD);
    rec_id := (OLD).id;
  ELSE
    rec_data := to_jsonb(NEW);
    rec_id := (NEW).id;
  END IF;

  INSERT INTO public.audit_logs(user_id, action, entity, entity_id, details)
  VALUES (auth.uid(), TG_OP, TG_TABLE_NAME, rec_id, rec_data);

  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END; $$;

CREATE TRIGGER audit_bikes AFTER INSERT OR UPDATE OR DELETE ON public.bikes
FOR EACH ROW EXECUTE FUNCTION public.log_audit();

CREATE TRIGGER audit_bookings AFTER INSERT OR UPDATE OR DELETE ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.log_audit();

CREATE TRIGGER audit_rentals AFTER INSERT OR UPDATE OR DELETE ON public.rentals
FOR EACH ROW EXECUTE FUNCTION public.log_audit();

CREATE TRIGGER audit_repairs AFTER INSERT OR UPDATE OR DELETE ON public.repairs
FOR EACH ROW EXECUTE FUNCTION public.log_audit();

CREATE TRIGGER audit_products AFTER INSERT OR UPDATE OR DELETE ON public.products
FOR EACH ROW EXECUTE FUNCTION public.log_audit();

CREATE TRIGGER audit_customers AFTER INSERT OR UPDATE OR DELETE ON public.customers
FOR EACH ROW EXECUTE FUNCTION public.log_audit();

CREATE TRIGGER audit_user_roles AFTER INSERT OR UPDATE OR DELETE ON public.user_roles
FOR EACH ROW EXECUTE FUNCTION public.log_audit();
