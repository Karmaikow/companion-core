-- Chamado à Áster (Admin → Chamado à Áster): o catálogo de NPCs, moradores e Defesa de Áster.
-- Regras em shared/rules/npcs.ts. Só acrescenta: nenhuma tabela existente muda.
-- Igual aos outros catálogos do ADM: o jogador só lê o que está publicado; só o ADM escreve.
create table if not exists public.npcs (
  slug text primary key check (slug ~ '^[a-z0-9][a-z0-9-]{1,40}$'),
  name text not null check (char_length(name) between 1 and 60),
  data jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'published')),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
alter table public.npcs enable row level security;
drop policy if exists npcs_read on public.npcs;
create policy npcs_read on public.npcs for select to anon, authenticated
  using (status = 'published' or (select public.is_studio_admin()));
drop policy if exists npcs_admin_insert on public.npcs;
create policy npcs_admin_insert on public.npcs for insert to authenticated with check ((select public.is_studio_admin()));
drop policy if exists npcs_admin_update on public.npcs;
create policy npcs_admin_update on public.npcs for update to authenticated
  using ((select public.is_studio_admin())) with check ((select public.is_studio_admin()));
drop policy if exists npcs_admin_delete on public.npcs;
create policy npcs_admin_delete on public.npcs for delete to authenticated using ((select public.is_studio_admin()));
grant select on table public.npcs to anon, authenticated;
grant insert, update, delete on table public.npcs to authenticated;
grant all on table public.npcs to service_role;
