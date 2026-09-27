CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id
      AND (role = _role OR (_role = 'owner'::app_role AND role = 'boss'::app_role))
  )
$$;

CREATE OR REPLACE FUNCTION public.is_boss(_user_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = 'boss'::app_role) $$;
REVOKE EXECUTE ON FUNCTION public.is_boss(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_boss(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.user_has_location(_user_id uuid, _location_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT public.is_boss(_user_id)
    OR EXISTS (SELECT 1 FROM public.user_locations WHERE user_id = _user_id AND location_id = _location_id)
$$;

-- Шарит ли пользователь хотя бы одну точку с владельцем
CREATE OR REPLACE FUNCTION public.owner_manages_user(_owner uuid, _target uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_locations a JOIN public.user_locations b ON a.location_id = b.location_id
    WHERE a.user_id = _owner AND b.user_id = _target
  )
$$;
REVOKE EXECUTE ON FUNCTION public.owner_manages_user(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_manages_user(uuid, uuid) TO authenticated;

-- Города и точки: только BOSS
DROP POLICY IF EXISTS "owner manage cities" ON public.cities;
CREATE POLICY "boss manage cities" ON public.cities FOR ALL TO authenticated
  USING (public.is_boss(auth.uid())) WITH CHECK (public.is_boss(auth.uid()));
DROP POLICY IF EXISTS "owner manage locations" ON public.locations;
CREATE POLICY "boss manage locations" ON public.locations FOR ALL TO authenticated
  USING (public.is_boss(auth.uid())) WITH CHECK (public.is_boss(auth.uid()));

-- Роли: BOSS — всё; владелец точки — только менеджер/мастер
DROP POLICY IF EXISTS "only owners insert user_roles" ON public.user_roles;
DROP POLICY IF EXISTS "owners manage roles" ON public.user_roles;
CREATE POLICY "boss manage roles" ON public.user_roles FOR ALL TO authenticated
  USING (public.is_boss(auth.uid())) WITH CHECK (public.is_boss(auth.uid()));
CREATE POLICY "owner view roles" ON public.user_roles FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'owner'::app_role));
CREATE POLICY "owner insert staff roles" ON public.user_roles FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'owner'::app_role) AND role IN ('manager','repair_master'));
CREATE POLICY "owner delete staff roles" ON public.user_roles FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'owner'::app_role) AND role IN ('manager','repair_master'));

-- Привязка к точкам: владелец точки — только к своим точкам
DROP POLICY IF EXISTS "owner manage user_locations" ON public.user_locations;
CREATE POLICY "boss manage user_locations" ON public.user_locations FOR ALL TO authenticated
  USING (public.is_boss(auth.uid())) WITH CHECK (public.is_boss(auth.uid()));
CREATE POLICY "owner view user_locations" ON public.user_locations FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'owner'::app_role));
CREATE POLICY "owner manage own point staff" ON public.user_locations FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'owner'::app_role) AND public.user_has_location(auth.uid(), location_id)
    AND NOT public.has_role(user_id, 'owner'::app_role));
CREATE POLICY "owner remove own point staff" ON public.user_locations FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'owner'::app_role) AND public.user_has_location(auth.uid(), location_id)
    AND NOT public.has_role(user_id, 'owner'::app_role));