-- Script idempotente para habilitar Realtime y Storage de recibos en Supabase (indivizia-db).
-- Ejecutar en Supabase Dashboard -> SQL Editor DESPUÉS de que la API haya creado las tablas
-- (events, expenses, person_aliases) o junto a tus migraciones.

-- 1) Seguridad básica en tablas (Row Level Security):
-- La API .NET accede usando la cadena de conexión del backend (Postgres),
-- y este bloque habilita lectura/suscripción Realtime segura desde Android para el dueño del evento.
alter table if exists public.events enable row level security;
alter table if exists public.expenses enable row level security;
alter table if exists public.person_aliases enable row level security;

drop policy if exists "owner_read_events" on public.events;
create policy "owner_read_events"
on public.events
for select
to authenticated
using ("OwnerUserId" = auth.uid()::text);

drop policy if exists "owner_read_expenses" on public.expenses;
create policy "owner_read_expenses"
on public.expenses
for select
to authenticated
using (
    exists (
        select 1
        from public.events e
        where e."Id" = public.expenses."EventId"
          and e."OwnerUserId" = auth.uid()::text
    )
);

drop policy if exists "owner_read_aliases" on public.person_aliases;
create policy "owner_read_aliases"
on public.person_aliases
for select
to authenticated
using (
    exists (
        select 1
        from public.events e
        where e."Id" = public.person_aliases."EventId"
          and e."OwnerUserId" = auth.uid()::text
    )
);

-- 2) Publicación de Supabase Realtime para cambios en vivo desde la app Android:
do $$
begin
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
        if not exists (
            select 1 from pg_publication_tables
            where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'events'
        ) then
            alter publication supabase_realtime add table public.events;
        end if;

        if not exists (
            select 1 from pg_publication_tables
            where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'expenses'
        ) then
            alter publication supabase_realtime add table public.expenses;
        end if;

        if not exists (
            select 1 from pg_publication_tables
            where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'person_aliases'
        ) then
            alter publication supabase_realtime add table public.person_aliases;
        end if;
    end if;
end $$;

-- 3) Bucket privado "receipts" en Supabase Storage para fotos de facturas/comprobantes:
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'receipts',
    'receipts',
    false,
    5242880, -- 5 MB máximo por foto
    array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "receipts_authenticated_insert" on storage.objects;
create policy "receipts_authenticated_insert"
on storage.objects
for insert
to authenticated
with check (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "receipts_authenticated_select" on storage.objects;
create policy "receipts_authenticated_select"
on storage.objects
for select
to authenticated
using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "receipts_authenticated_delete" on storage.objects;
create policy "receipts_authenticated_delete"
on storage.objects
for delete
to authenticated
using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = auth.uid()::text
);
