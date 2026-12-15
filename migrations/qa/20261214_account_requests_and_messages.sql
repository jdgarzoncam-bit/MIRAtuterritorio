-- MIRA NEXUS · Mi cuenta (perfil, solicitudes de permisos/rol) y Mensajes internos.
-- NO aplicar en producción sin autorización expresa (regla 5). Probado primero en una rama temporal de Neon.
-- No modifica datos históricos ni políticas existentes; solo agrega objetos nuevos.
-- La autorización real sigue en PostgreSQL: las solicitudes NO conceden nada, solo notifican al administrador.
BEGIN;

ALTER TABLE mira.user_profiles ADD COLUMN IF NOT EXISTS avatar_url text;
ALTER TABLE mira.user_profiles DROP CONSTRAINT IF EXISTS user_profiles_avatar_len;
ALTER TABLE mira.user_profiles ADD CONSTRAINT user_profiles_avatar_len CHECK (avatar_url IS NULL OR length(avatar_url) <= 200000);

CREATE TABLE IF NOT EXISTS mira.access_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_auth_user_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('permission','role')),
  module_key text, action_key text, requested_role text CHECK (requested_role IS NULL OR requested_role IN ('viewer','operator','admin')),
  note text CHECK (note IS NULL OR length(note) <= 500),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at timestamptz NOT NULL DEFAULT now(), resolved_by text, resolved_at timestamptz
);
CREATE TABLE IF NOT EXISTS mira.user_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_auth_user_id text NOT NULL,
  kind text NOT NULL DEFAULT 'info', title text NOT NULL, body text NOT NULL, ref_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(), read_at timestamptz
);
CREATE INDEX IF NOT EXISTS user_notifications_rcpt_idx ON mira.user_notifications (recipient_auth_user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS mira.direct_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_auth_user_id text NOT NULL, recipient_auth_user_id text NOT NULL,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(), read_at timestamptz
);
CREATE INDEX IF NOT EXISTS direct_messages_pair_idx ON mira.direct_messages (sender_auth_user_id, recipient_auth_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS direct_messages_rcpt_idx ON mira.direct_messages (recipient_auth_user_id, created_at DESC);

-- Acceso solo por RPC: sin políticas para authenticated => RLS bloquea el acceso directo.
ALTER TABLE mira.access_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE mira.user_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE mira.direct_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON mira.access_requests, mira.user_notifications, mira.direct_messages FROM PUBLIC, authenticated;

CREATE OR REPLACE FUNCTION mira.my_profile_row() RETURNS mira.user_profiles
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog','mira','auth' AS $$
  SELECT u.* FROM mira.user_profiles u WHERE u.auth_user_id = auth.user_id() AND u.active = true AND u.email_verified = true LIMIT 1
$$;

CREATE OR REPLACE FUNCTION mira.get_my_account() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog','mira','auth' AS $$
DECLARE me mira.user_profiles;
BEGIN
  me := mira.my_profile_row(); IF me.id IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('id', me.auth_user_id, 'email', me.email, 'display_name', me.display_name, 'role', me.role, 'avatar_url', me.avatar_url,
    'permissions', COALESCE((SELECT jsonb_agg(jsonb_build_object('module_key', p.module_key, 'action_key', p.action_key)) FROM mira.module_permissions p WHERE p.user_profile_id = me.id AND p.allowed), '[]'::jsonb),
    'modules', COALESCE((SELECT jsonb_agg(jsonb_build_object('module_key', module_key, 'module_name', module_name) ORDER BY sort_order) FROM mira.module_catalog WHERE active), '[]'::jsonb),
    'pending', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'module_key', r.module_key, 'action_key', r.action_key, 'requested_role', r.requested_role, 'created_at', r.created_at)) FROM mira.access_requests r WHERE r.requester_auth_user_id = me.auth_user_id AND r.status = 'pending'), '[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION mira.update_my_profile(p_display_name text, p_avatar_url text DEFAULT NULL, p_clear_avatar boolean DEFAULT false) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','mira','auth' AS $$
DECLARE me mira.user_profiles; nm text := NULLIF(btrim(p_display_name), '');
BEGIN
  me := mira.my_profile_row(); IF me.id IS NULL THEN RAISE EXCEPTION 'Sesión no autorizada' USING ERRCODE = '42501'; END IF;
  IF nm IS NOT NULL AND length(nm) > 60 THEN RAISE EXCEPTION 'El nombre es demasiado largo'; END IF;
  IF p_avatar_url IS NOT NULL AND p_avatar_url !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$' THEN RAISE EXCEPTION 'Imagen no válida'; END IF;
  UPDATE mira.user_profiles SET display_name = COALESCE(nm, display_name),
    avatar_url = CASE WHEN p_clear_avatar THEN NULL ELSE COALESCE(p_avatar_url, avatar_url) END, updated_at = now() WHERE id = me.id;
END $$;

CREATE OR REPLACE FUNCTION mira.request_access(p_kind text, p_module_key text DEFAULT NULL, p_action_key text DEFAULT NULL, p_role text DEFAULT NULL, p_note text DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','mira','auth' AS $$
DECLARE me mira.user_profiles; rid uuid; nm text; modname text; actname text; msg text; adm record;
BEGIN
  me := mira.my_profile_row(); IF me.id IS NULL THEN RAISE EXCEPTION 'Sesión no autorizada' USING ERRCODE = '42501'; END IF;
  nm := COALESCE(NULLIF(me.display_name, ''), me.email);
  IF p_kind = 'permission' THEN
    SELECT module_name INTO modname FROM mira.module_catalog WHERE module_key = p_module_key AND active;
    IF modname IS NULL THEN RAISE EXCEPTION 'Módulo no válido'; END IF;
    IF p_action_key NOT IN ('view','create','edit','delete','export','manage','annul') THEN RAISE EXCEPTION 'Permiso no válido'; END IF;
    actname := CASE p_action_key WHEN 'view' THEN 'ver' WHEN 'create' THEN 'crear' WHEN 'edit' THEN 'editar' WHEN 'delete' THEN 'eliminar' WHEN 'export' THEN 'exportar' WHEN 'manage' THEN 'administrar' ELSE 'anular' END;
    msg := nm || ' está solicitando permisos de ' || actname || ' al módulo ' || modname;
  ELSIF p_kind = 'role' THEN
    IF p_role NOT IN ('viewer','operator','admin') OR p_role = me.role THEN RAISE EXCEPTION 'Rol no válido'; END IF;
    msg := nm || ' está solicitando el rol ' || CASE p_role WHEN 'viewer' THEN 'Consulta' WHEN 'operator' THEN 'Operador' ELSE 'Administrador' END;
  ELSE RAISE EXCEPTION 'Tipo de solicitud no válido'; END IF;
  IF EXISTS (SELECT 1 FROM mira.access_requests r WHERE r.requester_auth_user_id = me.auth_user_id AND r.status = 'pending' AND r.kind = p_kind
             AND COALESCE(r.module_key,'') = COALESCE(p_module_key,'') AND COALESCE(r.action_key,'') = COALESCE(p_action_key,'') AND COALESCE(r.requested_role,'') = COALESCE(p_role,'')) THEN
    RAISE EXCEPTION 'Ya tienes una solicitud pendiente igual';
  END IF;
  INSERT INTO mira.access_requests (requester_auth_user_id, kind, module_key, action_key, requested_role, note)
    VALUES (me.auth_user_id, p_kind, p_module_key, p_action_key, p_role, left(p_note, 500)) RETURNING id INTO rid;
  FOR adm IN SELECT auth_user_id FROM mira.user_profiles WHERE role = 'admin' AND active AND email_verified LOOP
    INSERT INTO mira.user_notifications (recipient_auth_user_id, kind, title, body, ref_id) VALUES (adm.auth_user_id, 'request', 'Solicitud de acceso', msg, rid);
  END LOOP;
  RETURN rid;
END $$;

CREATE OR REPLACE FUNCTION mira.resolve_access_request(p_id uuid, p_approve boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','mira','auth' AS $$
DECLARE r mira.access_requests;
BEGIN
  IF NOT mira.is_active_admin() THEN RAISE EXCEPTION 'Solo el administrador puede resolver solicitudes' USING ERRCODE = '42501'; END IF;
  UPDATE mira.access_requests SET status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END, resolved_by = auth.user_id(), resolved_at = now()
    WHERE id = p_id AND status = 'pending' RETURNING * INTO r;
  IF r.id IS NULL THEN RETURN; END IF;
  INSERT INTO mira.user_notifications (recipient_auth_user_id, kind, title, body, ref_id)
    VALUES (r.requester_auth_user_id, 'info', 'Respuesta a tu solicitud', CASE WHEN p_approve THEN 'Tu solicitud fue aprobada. El administrador aplicará el cambio en Permisos.' ELSE 'Tu solicitud fue rechazada.' END, r.id);
END $$;

CREATE OR REPLACE FUNCTION mira.list_my_notifications(p_limit int DEFAULT 30) RETURNS TABLE (id uuid, kind text, title text, body text, ref_id uuid, created_at timestamptz, read_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog','mira','auth' AS $$
  SELECT n.id, n.kind, n.title, n.body, n.ref_id, n.created_at, n.read_at FROM mira.user_notifications n
  WHERE n.recipient_auth_user_id = auth.user_id() ORDER BY n.created_at DESC LIMIT LEAST(GREATEST(p_limit,1),100)
$$;
CREATE OR REPLACE FUNCTION mira.mark_notifications_read() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path TO 'pg_catalog','mira','auth' AS $$
  UPDATE mira.user_notifications SET read_at = now() WHERE recipient_auth_user_id = auth.user_id() AND read_at IS NULL
$$;

CREATE OR REPLACE FUNCTION mira.list_message_directory() RETURNS TABLE (auth_user_id text, display_name text, avatar_url text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog','mira','auth' AS $$
  SELECT u.auth_user_id, COALESCE(NULLIF(u.display_name,''), u.email), u.avatar_url FROM mira.user_profiles u
  WHERE u.active AND u.email_verified AND u.auth_user_id <> auth.user_id() AND (SELECT my.id FROM mira.my_profile_row() my) IS NOT NULL
  ORDER BY 2
$$;
CREATE OR REPLACE FUNCTION mira.send_message(p_to text, p_body text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','mira','auth' AS $$
DECLARE me mira.user_profiles; mid uuid;
BEGIN
  me := mira.my_profile_row(); IF me.id IS NULL THEN RAISE EXCEPTION 'Sesión no autorizada' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM mira.user_profiles u WHERE u.auth_user_id = p_to AND u.active AND u.email_verified AND u.auth_user_id <> me.auth_user_id) THEN RAISE EXCEPTION 'Destinatario no válido'; END IF;
  IF btrim(coalesce(p_body,'')) = '' THEN RAISE EXCEPTION 'Mensaje vacío'; END IF;
  INSERT INTO mira.direct_messages (sender_auth_user_id, recipient_auth_user_id, body) VALUES (me.auth_user_id, p_to, left(btrim(p_body), 2000)) RETURNING id INTO mid;
  RETURN mid;
END $$;
CREATE OR REPLACE FUNCTION mira.list_conversations() RETURNS TABLE (other_id text, last_body text, last_at timestamptz, unread bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog','mira','auth' AS $$
  WITH m AS (SELECT CASE WHEN sender_auth_user_id = auth.user_id() THEN recipient_auth_user_id ELSE sender_auth_user_id END other, body, created_at, recipient_auth_user_id, read_at
             FROM mira.direct_messages WHERE auth.user_id() IN (sender_auth_user_id, recipient_auth_user_id))
  SELECT other, (array_agg(body ORDER BY created_at DESC))[1], max(created_at), count(*) FILTER (WHERE recipient_auth_user_id = auth.user_id() AND read_at IS NULL) FROM m GROUP BY other ORDER BY max(created_at) DESC
$$;
CREATE OR REPLACE FUNCTION mira.list_conversation(p_other text, p_limit int DEFAULT 100) RETURNS TABLE (id uuid, mine boolean, body text, created_at timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path TO 'pg_catalog','mira','auth' AS $$
  SELECT * FROM (SELECT d.id, d.sender_auth_user_id = auth.user_id(), d.body, d.created_at FROM mira.direct_messages d
   WHERE (d.sender_auth_user_id = auth.user_id() AND d.recipient_auth_user_id = p_other) OR (d.sender_auth_user_id = p_other AND d.recipient_auth_user_id = auth.user_id())
   ORDER BY d.created_at DESC LIMIT LEAST(GREATEST(p_limit,1),300)) t ORDER BY 4
$$;
CREATE OR REPLACE FUNCTION mira.mark_conversation_read(p_other text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path TO 'pg_catalog','mira','auth' AS $$
  UPDATE mira.direct_messages SET read_at = now() WHERE recipient_auth_user_id = auth.user_id() AND sender_auth_user_id = p_other AND read_at IS NULL
$$;

DO $$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY['get_my_account()','update_my_profile(text,text,boolean)','request_access(text,text,text,text,text)','resolve_access_request(uuid,boolean)','list_my_notifications(int)','mark_notifications_read()','list_message_directory()','send_message(text,text)','list_conversations()','list_conversation(text,int)','mark_conversation_read(text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION mira.%s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION mira.%s TO authenticated', f);
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION mira.my_profile_row() FROM PUBLIC, authenticated;
COMMIT;
