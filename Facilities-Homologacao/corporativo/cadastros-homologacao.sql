-- Contrato mínimo do cadastro da Higienização para o projeto Supabase isolado.
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id), full_name text NOT NULL, is_active boolean NOT NULL DEFAULT true
);
CREATE TABLE public.clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE, is_active boolean NOT NULL DEFAULT true
);
CREATE TABLE public.client_portfolio_owners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), client_id uuid NOT NULL REFERENCES public.clients(id),
  profile_id uuid NOT NULL REFERENCES public.profiles(id), is_active boolean NOT NULL DEFAULT true,
  started_at date NOT NULL DEFAULT current_date, ended_at date,
  CHECK ((is_active AND ended_at IS NULL) OR (NOT is_active AND ended_at IS NOT NULL))
);
CREATE UNIQUE INDEX facilities_hml_um_vinculo_ativo ON public.client_portfolio_owners(client_id,profile_id) WHERE is_active;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_portfolio_owners ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profiles,public.clients,public.client_portfolio_owners FROM PUBLIC,anon,authenticated;
