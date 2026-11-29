-- SOLO QA hasta autorización expresa: visor de esquema de solo lectura para el panel de administración.
-- Devuelve únicamente metadatos (tablas, columnas, tipos, PK/FK, índices, restricciones, funciones);
-- nunca filas de datos. Exige administrador activo y tiene EXECUTE solo para authenticated.
create or replace function mira.admin_schema_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, mira
as $fn$
begin
  if not mira.is_active_admin() then
    raise exception 'Solo un administrador activo puede consultar el esquema' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'tables', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', c.relname,
        'rls', c.relrowsecurity,
        'estimated_rows', greatest(c.reltuples, 0)::bigint,
        'columns', (select coalesce(jsonb_agg(jsonb_build_object('name', a.attname, 'type', format_type(a.atttypid, a.atttypmod), 'not_null', a.attnotnull) order by a.attnum), '[]'::jsonb)
                    from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped),
        'constraints', (select coalesce(jsonb_agg(jsonb_build_object('name', k.conname, 'kind', k.contype, 'definition', pg_get_constraintdef(k.oid))), '[]'::jsonb)
                        from pg_constraint k where k.conrelid = c.oid),
        'indexes', (select coalesce(jsonb_agg(jsonb_build_object('name', i.indexname, 'definition', i.indexdef)), '[]'::jsonb)
                    from pg_indexes i where i.schemaname = 'mira' and i.tablename = c.relname)
      ) order by c.relname)
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'mira' and c.relkind in ('r','p')), '[]'::jsonb),
    'functions', coalesce((
      select jsonb_agg(jsonb_build_object('name', p.proname, 'args', pg_get_function_identity_arguments(p.oid), 'security_definer', p.prosecdef) order by p.proname)
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'mira'), '[]'::jsonb)
  );
end;
$fn$;
revoke all on function mira.admin_schema_overview() from public, anon;
grant execute on function mira.admin_schema_overview() to authenticated;
