-- 2026-12-20 — Lista de solicitudes pendientes para el administrador (faltaba: existía resolve_access_request
-- pero ninguna función permitía verlas). Solo lectura, solo administrador activo, solo authenticated.
-- REQUIERE AUTORIZACIÓN EXPRESA PARA PRODUCCIÓN (regla 5).
DROP FUNCTION IF EXISTS mira.list_pending_access_requests();
CREATE FUNCTION mira.list_pending_access_requests()
RETURNS TABLE (id uuid, profile_id uuid, requester_name text, requester_email text, kind text, module_key text, action_key text, requested_role text, note text, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog','mira','auth' AS $$
BEGIN
  IF NOT mira.is_active_admin() THEN RAISE EXCEPTION 'Solo el administrador puede ver solicitudes' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
  SELECT r.id, u.id, COALESCE(NULLIF(u.display_name,''), u.email), u.email, r.kind, r.module_key, r.action_key, r.requested_role, r.note, r.created_at
  FROM mira.access_requests r LEFT JOIN mira.user_profiles u ON u.auth_user_id = r.requester_auth_user_id
  WHERE r.status = 'pending' ORDER BY r.created_at DESC LIMIT 100;
END $$;
REVOKE ALL ON FUNCTION mira.list_pending_access_requests() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION mira.list_pending_access_requests() TO authenticated;
-- v2 (2026-12-21): añade profile_id para que aprobar aplique el permiso con admin_set_module_permission.
