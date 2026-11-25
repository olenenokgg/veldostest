ALTER TABLE public.repairs ADD COLUMN IF NOT EXISTS paid_out_at timestamptz;
UPDATE public.repairs SET paid_out_at = completed_at WHERE status = 'paid_out' AND paid_out_at IS NULL;
CREATE OR REPLACE FUNCTION public.set_repair_paid_out_at() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status = 'paid_out' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'paid_out') AND NEW.paid_out_at IS NULL THEN
    NEW.paid_out_at := now();
  ELSIF NEW.status <> 'paid_out' THEN
    NEW.paid_out_at := NULL;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_repair_paid_out_at ON public.repairs;
CREATE TRIGGER trg_repair_paid_out_at BEFORE INSERT OR UPDATE OF status ON public.repairs FOR EACH ROW EXECUTE FUNCTION public.set_repair_paid_out_at();