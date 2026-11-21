CREATE TABLE public.employee_shifts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 location_id uuid NOT NULL REFERENCES public.locations(id),
 employee_id uuid NOT NULL REFERENCES public.profiles(id),
 shift_date date NOT NULL,
 start_time time NOT NULL,
 end_time time NOT NULL,
 note text NOT NULL DEFAULT '',
 created_by uuid NOT NULL DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT employee_shift_time_order CHECK (end_time > start_time),
 CONSTRAINT employee_shift_day_unique UNIQUE (location_id, employee_id, shift_date)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.employee_shifts TO authenticated;
GRANT ALL ON public.employee_shifts TO service_role;
ALTER TABLE public.employee_shifts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff view location schedule" ON public.employee_shifts FOR SELECT TO authenticated USING (public.is_staff(auth.uid()) AND public.user_has_location(auth.uid(), location_id));
CREATE POLICY "Owners create location shifts" ON public.employee_shifts FOR INSERT TO authenticated WITH CHECK ((public.has_role(auth.uid(), 'owner') OR public.is_boss(auth.uid())) AND public.user_has_location(auth.uid(), location_id) AND EXISTS (SELECT 1 FROM public.user_locations ul WHERE ul.user_id = employee_id AND ul.location_id = employee_shifts.location_id) AND public.is_staff(employee_id));
CREATE POLICY "Owners update location shifts" ON public.employee_shifts FOR UPDATE TO authenticated USING ((public.has_role(auth.uid(), 'owner') OR public.is_boss(auth.uid())) AND public.user_has_location(auth.uid(), location_id)) WITH CHECK ((public.has_role(auth.uid(), 'owner') OR public.is_boss(auth.uid())) AND public.user_has_location(auth.uid(), location_id) AND EXISTS (SELECT 1 FROM public.user_locations ul WHERE ul.user_id = employee_id AND ul.location_id = employee_shifts.location_id) AND public.is_staff(employee_id));
CREATE POLICY "Owners delete location shifts" ON public.employee_shifts FOR DELETE TO authenticated USING ((public.has_role(auth.uid(), 'owner') OR public.is_boss(auth.uid())) AND public.user_has_location(auth.uid(), location_id));
CREATE INDEX employee_shifts_location_date ON public.employee_shifts(location_id, shift_date);
CREATE FUNCTION public.get_schedule_staff(_location_id uuid) RETURNS TABLE (id uuid, full_name text, role_label text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT p.id, coalesce(nullif(p.full_name, ''), 'Сотрудник'), string_agg(DISTINCT r.role::text, ', ' ORDER BY r.role::text)
 FROM public.profiles p JOIN public.user_locations ul ON ul.user_id = p.id JOIN public.user_roles r ON r.user_id = p.id
 WHERE ul.location_id = _location_id AND public.is_staff(auth.uid()) AND public.user_has_location(auth.uid(), _location_id)
 GROUP BY p.id, p.full_name ORDER BY p.full_name;
$$;
REVOKE ALL ON FUNCTION public.get_schedule_staff(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_schedule_staff(uuid) TO authenticated, service_role;