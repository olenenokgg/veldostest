CREATE TABLE public.starline_session (id int PRIMARY KEY DEFAULT 1 CHECK (id = 1), slnet text, user_id text, user_token text, updated_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.starline_session TO service_role;
ALTER TABLE public.starline_session ENABLE ROW LEVEL SECURITY;