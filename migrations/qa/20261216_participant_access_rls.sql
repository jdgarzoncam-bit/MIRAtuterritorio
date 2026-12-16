-- Defensa en profundidad: RLS activo (sin FORCE) en las tablas de acceso de participantes.
-- Sin políticas => ningún rol de la API (authenticated) puede leerlas ni escribirlas.
-- Las funciones public_* son SECURITY DEFINER del mismo dueño (neondb_owner) y siguen funcionando.
-- Reversible: ALTER TABLE mira.<tabla> DISABLE ROW LEVEL SECURITY;
BEGIN;
ALTER TABLE mira.participant_access_attempts   ENABLE ROW LEVEL SECURITY;
ALTER TABLE mira.participant_access_pin_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE mira.participant_access_sessions   ENABLE ROW LEVEL SECURITY;
COMMIT;
