ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS additional_phone_owner text;
ALTER TABLE public.rentals ADD COLUMN IF NOT EXISTS other_charge numeric NOT NULL DEFAULT 0;