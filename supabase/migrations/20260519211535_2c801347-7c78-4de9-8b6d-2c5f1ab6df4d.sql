
-- Backups storage bucket
INSERT INTO storage.buckets (id, name, public) 
VALUES ('backups', 'backups', false)
ON CONFLICT (id) DO NOTHING;

-- Only owners can list/read backups
CREATE POLICY "owner read backups"
ON storage.objects FOR SELECT
TO authenticated
USING (bucket_id = 'backups' AND has_role(auth.uid(), 'owner'::app_role));

CREATE POLICY "owner delete backups"
ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'backups' AND has_role(auth.uid(), 'owner'::app_role));

-- Enable pg_cron and pg_net for scheduled hourly backups
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;
