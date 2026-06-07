
CREATE TABLE IF NOT EXISTS public.rate_limits (
  bucket text NOT NULL,
  window_start timestamptz NOT NULL,
  count integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (bucket, window_start)
);

-- Locked down: written only via SECURITY DEFINER function under service_role.
GRANT ALL ON public.rate_limits TO service_role;
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;
-- No policies: anon/authenticated cannot read or write.

CREATE INDEX IF NOT EXISTS rate_limits_window_idx ON public.rate_limits (window_start);

-- Atomic check-and-increment. Returns TRUE when the request is within limit.
CREATE OR REPLACE FUNCTION public.consume_rate_limit(
  _bucket text,
  _max integer,
  _window_seconds integer
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  win_start timestamptz;
  new_count integer;
BEGIN
  IF _bucket IS NULL OR length(_bucket) = 0 OR length(_bucket) > 200 THEN
    RAISE EXCEPTION 'invalid_bucket';
  END IF;
  IF _max <= 0 OR _window_seconds <= 0 THEN
    RAISE EXCEPTION 'invalid_limit';
  END IF;

  -- Align window to a fixed boundary so concurrent callers share counters.
  win_start := to_timestamp(
    (floor(extract(epoch from now()) / _window_seconds) * _window_seconds)::double precision
  );

  INSERT INTO public.rate_limits (bucket, window_start, count, updated_at)
  VALUES (_bucket, win_start, 1, now())
  ON CONFLICT (bucket, window_start)
  DO UPDATE SET count = public.rate_limits.count + 1, updated_at = now()
  RETURNING count INTO new_count;

  RETURN new_count <= _max;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_rate_limit(text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.consume_rate_limit(text, integer, integer) TO service_role;

-- Housekeeping helper (manual or future cron).
CREATE OR REPLACE FUNCTION public.prune_rate_limits()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.rate_limits WHERE window_start < now() - interval '1 day';
$$;
REVOKE ALL ON FUNCTION public.prune_rate_limits() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prune_rate_limits() TO service_role;
