-- Endurecimiento de base de datos derivado de la auditoría 2026-11-27/28.
-- Probado en una rama temporal creada desde production; respaldo previo: snapshot
-- "production-antes-de-hardening-2026-11-27". Cada bloque es independiente.

-- 1. Reportes ciudadanos: el rol anónimo solo puede crear reportes nuevos ("recibido") y con categoría válida.
--    Antes podía insertar un reporte ya en estado "gestionado" o "cerrado" saltándose el flujo de trabajo.
DROP POLICY IF EXISTS reportes_ciudadanos_public_insert ON mira.reportes_ciudadanos;
CREATE POLICY reportes_ciudadanos_public_insert ON mira.reportes_ciudadanos
  FOR INSERT TO anonymous
  WITH CHECK (
    created_by = auth.user_id()
    AND estado = 'recibido'
    AND categoria = ANY (ARRAY['seguridad','movilidad','servicios_publicos','espacio_publico','ambiente','convivencia','otro'])
    AND length(btrim(sector)) BETWEEN 2 AND 160
    AND length(btrim(ubicacion)) BETWEEN 2 AND 240
    AND length(btrim(descripcion)) BETWEEN 10 AND 3000
  );

-- 2. Integridad del consentimiento (columnas añadidas en 20261127_consent_evidence_and_phone_preserve.sql).
ALTER TABLE mira.personas ADD CONSTRAINT personas_consent_consistente
  CHECK (consentimiento_datos IS DISTINCT FROM true OR (consentimiento_en IS NOT NULL AND consentimiento_version IS NOT NULL));
ALTER TABLE mira.asistencias ADD CONSTRAINT asistencias_consent_consistente
  CHECK (consentimiento_datos IS DISTINCT FROM true OR (consentimiento_en IS NOT NULL AND consentimiento_version IS NOT NULL));

-- 3. Perfiles: un correo no puede repetirse y solo puede existir una cuenta administradora.
CREATE UNIQUE INDEX IF NOT EXISTS user_profiles_email_lower_key ON mira.user_profiles (lower(email));
CREATE UNIQUE INDEX IF NOT EXISTS user_profiles_single_admin ON mira.user_profiles (role) WHERE role = 'admin';

-- 4. Índice redundante: asistencias_unicas (persona_id, actividad_id) ya cubre las búsquedas por persona_id.
DROP INDEX IF EXISTS mira.idx_asistencias_persona;

-- 5. Privilegios de ejecución: quitar el acceso implícito de PUBLIC. authenticated lo recibe de forma explícita
--    (public_activity_options_v2 solo lo tenía a través de PUBLIC).
GRANT EXECUTE ON FUNCTION mira.public_activity_options_v2() TO authenticated;
REVOKE EXECUTE ON FUNCTION mira.public_activity_options_v2() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION mira.public_check_activity_participant(text,uuid,uuid) FROM PUBLIC;

-- 6. Objetos obsoletos: funciones sin referencias (el cliente no las llama y no tenían EXECUTE para ningún rol)
--    y la tabla de ejemplo del tutorial de Neon.
DROP FUNCTION IF EXISTS mira.public_person_exists(text);
DROP FUNCTION IF EXISTS mira.public_person_exists_v2(text);
DROP TABLE IF EXISTS public.playing_with_neon;

-- 7. La función guard_last_active_module_view_permission existía sin trigger, por lo que la regla
--    "no retirar el último permiso de consulta de una cuenta activa" no se aplicaba.
CREATE TRIGGER module_permissions_guard_last_view
  BEFORE UPDATE OR DELETE ON mira.module_permissions
  FOR EACH ROW EXECUTE FUNCTION mira.guard_last_active_module_view_permission();

-- Nota: los triggers *_change_audit NO se eliminan; la interfaz lee esas tablas
-- (mira-data.js: listPeopleAudit, listAttendanceAudit, listActivitiesAudit).
