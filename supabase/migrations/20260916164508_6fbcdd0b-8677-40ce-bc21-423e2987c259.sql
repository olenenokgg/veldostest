CREATE TABLE public.contract_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id uuid NOT NULL UNIQUE REFERENCES public.locations(id) ON DELETE CASCADE,
  lessor jsonb NOT NULL DEFAULT '{}'::jsonb,
  contract_overrides jsonb NOT NULL DEFAULT '{}'::jsonb,
  handover_overrides jsonb NOT NULL DEFAULT '{}'::jsonb,
  extra_contract jsonb NOT NULL DEFAULT '[]'::jsonb,
  extra_handover jsonb NOT NULL DEFAULT '[]'::jsonb,
  intro_contract text,
  intro_handover text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.contract_templates TO authenticated;
GRANT ALL ON public.contract_templates TO service_role;

ALTER TABLE public.contract_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff can view contract templates"
ON public.contract_templates FOR SELECT TO authenticated
USING (public.is_staff(auth.uid()));

CREATE POLICY "Owners can manage contract templates"
ON public.contract_templates FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'owner'))
WITH CHECK (public.has_role(auth.uid(), 'owner'));

CREATE TRIGGER update_contract_templates_updated_at
BEFORE UPDATE ON public.contract_templates
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();