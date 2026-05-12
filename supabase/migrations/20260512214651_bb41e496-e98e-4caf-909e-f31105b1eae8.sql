CREATE OR REPLACE FUNCTION public.get_masters()
RETURNS TABLE(id uuid, full_name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p.full_name
  FROM public.profiles p
  JOIN public.user_roles r ON r.user_id = p.id
  WHERE r.role = 'repair_master'
$$;
REVOKE EXECUTE ON FUNCTION public.get_masters() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_masters() TO authenticated;