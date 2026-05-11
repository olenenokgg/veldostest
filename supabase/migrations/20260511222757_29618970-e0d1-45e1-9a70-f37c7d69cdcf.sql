
-- Roles
CREATE TYPE public.app_role AS ENUM ('owner', 'manager', 'repair_master');

CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role app_role NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE OR REPLACE FUNCTION public.is_staff(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id)
$$;

-- Profiles
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name) VALUES (NEW.id, NEW.raw_user_meta_data->>'full_name');
  -- First user becomes owner
  IF NOT EXISTS (SELECT 1 FROM public.user_roles) THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'owner');
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Customers
CREATE TABLE public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  phone TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;

-- Bikes
CREATE TYPE public.bike_status AS ENUM ('available', 'rented', 'maintenance', 'retired');

CREATE TABLE public.bikes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  model TEXT NOT NULL,
  serial_number TEXT UNIQUE,
  status bike_status NOT NULL DEFAULT 'available',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.bikes ENABLE ROW LEVEL SECURITY;

-- Rentals
CREATE TYPE public.rental_period AS ENUM ('week_1', 'week_2', 'month_1');
CREATE TYPE public.rental_status AS ENUM ('active', 'returned', 'overdue');

CREATE TABLE public.rentals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bike_id UUID NOT NULL REFERENCES public.bikes(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  period rental_period NOT NULL,
  start_date TIMESTAMPTZ NOT NULL DEFAULT now(),
  end_date TIMESTAMPTZ NOT NULL,
  amount_paid NUMERIC(12,2) NOT NULL DEFAULT 0,
  status rental_status NOT NULL DEFAULT 'active',
  returned_at TIMESTAMPTZ,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.rentals ENABLE ROW LEVEL SECURITY;
CREATE INDEX ON public.rentals (end_date) WHERE status = 'active';

-- Products
CREATE TABLE public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  sku TEXT UNIQUE,
  price NUMERIC(12,2) NOT NULL DEFAULT 0,
  cost NUMERIC(12,2) NOT NULL DEFAULT 0,
  stock INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.product_sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(12,2) NOT NULL,
  total NUMERIC(12,2) NOT NULL,
  sold_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.product_sales ENABLE ROW LEVEL SECURITY;

-- Decrement stock on sale
CREATE OR REPLACE FUNCTION public.handle_product_sale()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.products SET stock = stock - NEW.quantity WHERE id = NEW.product_id;
  IF (SELECT stock FROM public.products WHERE id = NEW.product_id) < 0 THEN
    RAISE EXCEPTION 'Недостаточно товара на складе';
  END IF;
  RETURN NEW;
END; $$;

CREATE TRIGGER on_product_sale
AFTER INSERT ON public.product_sales
FOR EACH ROW EXECUTE FUNCTION public.handle_product_sale();

-- Repairs
CREATE TYPE public.repair_status AS ENUM ('in_progress', 'completed');

CREATE TABLE public.repairs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bike_id UUID REFERENCES public.bikes(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  bike_label TEXT, -- для внешних велосипедов
  master_id UUID REFERENCES auth.users(id),
  description TEXT NOT NULL,
  parts_cost NUMERIC(12,2) NOT NULL DEFAULT 0,
  labor_cost NUMERIC(12,2) NOT NULL DEFAULT 0,
  status repair_status NOT NULL DEFAULT 'in_progress',
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.repairs ENABLE ROW LEVEL SECURITY;

-- ============ RLS POLICIES ============

-- user_roles: only owners manage; users can see their own
CREATE POLICY "owners manage roles" ON public.user_roles FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'owner')) WITH CHECK (public.has_role(auth.uid(), 'owner'));
CREATE POLICY "view own roles" ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- profiles: staff sees all, users see self
CREATE POLICY "staff view profiles" ON public.profiles FOR SELECT TO authenticated
  USING (public.is_staff(auth.uid()));
CREATE POLICY "update own profile" ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid());

-- customers: staff (owner/manager) full access; masters read
CREATE POLICY "owner/manager all customers" ON public.customers FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'owner') OR public.has_role(auth.uid(),'manager'))
  WITH CHECK (public.has_role(auth.uid(),'owner') OR public.has_role(auth.uid(),'manager'));
CREATE POLICY "masters view customers" ON public.customers FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'repair_master'));

-- bikes: same
CREATE POLICY "owner/manager all bikes" ON public.bikes FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'owner') OR public.has_role(auth.uid(),'manager'))
  WITH CHECK (public.has_role(auth.uid(),'owner') OR public.has_role(auth.uid(),'manager'));
CREATE POLICY "masters view bikes" ON public.bikes FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'repair_master'));

-- rentals: owner full; manager insert/update; manager cannot delete
CREATE POLICY "owner all rentals" ON public.rentals FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'owner')) WITH CHECK (public.has_role(auth.uid(),'owner'));
CREATE POLICY "manager view rentals" ON public.rentals FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'manager'));
CREATE POLICY "manager create rentals" ON public.rentals FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(),'manager'));
CREATE POLICY "manager update rentals" ON public.rentals FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'manager'));

-- products: owner all; manager view+update stock; masters view
CREATE POLICY "owner all products" ON public.products FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'owner')) WITH CHECK (public.has_role(auth.uid(),'owner'));
CREATE POLICY "staff view products" ON public.products FOR SELECT TO authenticated
  USING (public.is_staff(auth.uid()));
CREATE POLICY "manager update products" ON public.products FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'manager'));

-- product_sales: owner all; manager create+view
CREATE POLICY "owner all sales" ON public.product_sales FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'owner')) WITH CHECK (public.has_role(auth.uid(),'owner'));
CREATE POLICY "manager view sales" ON public.product_sales FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'manager'));
CREATE POLICY "manager create sales" ON public.product_sales FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(),'manager'));

-- repairs: owner all; manager view; master sees + creates own
CREATE POLICY "owner all repairs" ON public.repairs FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'owner')) WITH CHECK (public.has_role(auth.uid(),'owner'));
CREATE POLICY "manager view repairs" ON public.repairs FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'manager'));
CREATE POLICY "master view own repairs" ON public.repairs FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'repair_master') AND master_id = auth.uid());
CREATE POLICY "master create repairs" ON public.repairs FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(),'repair_master') AND master_id = auth.uid());
CREATE POLICY "master update own repairs" ON public.repairs FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'repair_master') AND master_id = auth.uid());
