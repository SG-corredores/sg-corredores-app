-- Personal addresses of the office staff whose «Relación de compras» sheets are accepted. The addresses are kept only in the database.
create table if not exists public.sg10_sheet_senders (
  workspace_id uuid not null references public.sg_workspaces(id) on delete cascade,
  email text not null check (email=lower(btrim(email)) and email like '%_@_%'),
  primary key (workspace_id,email)
);
alter table public.sg10_sheet_senders enable row level security;
revoke all on public.sg10_sheet_senders from public, anon, authenticated;
grant select, insert, update, delete on public.sg10_sheet_senders to service_role;
