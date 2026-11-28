-- Evidencia estructurada de consentimiento de tratamiento de datos y corrección de borrado de teléfono.
--
-- Contexto (auditoría 2026-11-27):
--  * public_register_activity_participant ya exigía p_consentimiento = true, pero la única huella era
--    un texto en asistencias.observaciones. No había campos consultables ni versión de la política.
--  * Cuando una persona ya existía y se volvía a inscribir sin teléfono, el UPDATE ponía telefono = NULL
--    y borraba el dato guardado.
--
-- Cambios:
--  1. Columnas consentimiento_datos / consentimiento_en / consentimiento_version en personas y asistencias.
--  2. El helper de registro las escribe (versión de política: v1-2026-11) y conserva el teléfono previo.
--  3. Los registros anteriores NO se modifican (su evidencia sigue en observaciones).
--
-- Seguridad: CREATE OR REPLACE conserva propietario, search_path y los REVOKE existentes sobre el helper.
-- Procedimiento: probado primero en una rama temporal creada desde production.

ALTER TABLE mira.personas
  ADD COLUMN IF NOT EXISTS consentimiento_datos boolean,
  ADD COLUMN IF NOT EXISTS consentimiento_en timestamptz,
  ADD COLUMN IF NOT EXISTS consentimiento_version text;

ALTER TABLE mira.asistencias
  ADD COLUMN IF NOT EXISTS consentimiento_datos boolean,
  ADD COLUMN IF NOT EXISTS consentimiento_en timestamptz,
  ADD COLUMN IF NOT EXISTS consentimiento_version text;

COMMENT ON COLUMN mira.personas.consentimiento_en IS 'Último consentimiento de tratamiento de datos otorgado por la persona (registro público).';
COMMENT ON COLUMN mira.asistencias.consentimiento_en IS 'Momento en que se aceptó el tratamiento de datos al registrar esta asistencia.';

CREATE OR REPLACE FUNCTION mira.public_register_activity_participant(p_cedula text, p_nombres text, p_apellidos text, p_telefono text, p_actividad_id uuid, p_consentimiento boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'mira', 'auth'
AS $function$
DECLARE
 v_actor text := coalesce(auth.uid()::text,auth.user_id(),'anonymous');
 v_payload jsonb;
 v_access_token uuid;
 v_cedula text;
 v_persona_id uuid;
 v_telefono text;
 v_info_mira boolean;
 v_tiene_app_infomira boolean;
 v_tipo_participacion text;
 v_consent_version constant text := 'v1-2026-11';
 v_consent_at timestamptz := clock_timestamp();
BEGIN
 BEGIN
  v_payload := coalesce(nullif(trim(p_telefono),''),'{}')::jsonb;
 EXCEPTION WHEN others THEN
  v_payload := '{}'::jsonb;
 END;
 BEGIN
  v_access_token := (v_payload->>'access_token')::uuid;
 EXCEPTION WHEN others THEN
  v_access_token := NULL;
 END;
 IF v_access_token IS NULL OR NOT EXISTS (
  SELECT 1 FROM mira.participant_access_sessions s
  WHERE s.token=v_access_token AND s.actor_uid=v_actor AND s.expires_at>now()
 ) THEN
  RAISE EXCEPTION 'La autorización venció o no es válida. Ingresa nuevamente el PIN.';
 END IF;
 v_cedula := regexp_replace(coalesce(p_cedula,''),'[^0-9]','','g');
 IF length(v_cedula)<5 OR length(v_cedula)>15 THEN
  RAISE EXCEPTION 'La cédula debe contener entre 5 y 15 dígitos.';
 END IF;
 IF length(trim(coalesce(p_nombres,'')))<2 OR length(trim(coalesce(p_apellidos,'')))<2 THEN
  RAISE EXCEPTION 'Escribe nombres y apellidos completos.';
 END IF;
 IF p_consentimiento IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'Debes aceptar el tratamiento de datos para continuar.';
 END IF;
 v_telefono := nullif(trim(coalesce(v_payload->>'telefono','')),'');
 v_info_mira := CASE WHEN v_payload ? 'info_mira' THEN (v_payload->>'info_mira')::boolean ELSE NULL END;
 v_tiene_app_infomira := CASE WHEN v_payload ? 'tiene_app_infomira' THEN (v_payload->>'tiene_app_infomira')::boolean ELSE NULL END;
 v_tipo_participacion := nullif(v_payload->>'tipo_participacion','');
 IF v_info_mira IS NULL OR v_tiene_app_infomira IS NULL OR v_tipo_participacion IS NULL
    OR v_tipo_participacion NOT IN ('interno','externo') THEN
  RAISE EXCEPTION 'Indica si está inscrito a InfoMIRA, si tiene la App InfoMIRA y el tipo de participante.';
 END IF;
 IF p_actividad_id IS NULL OR NOT EXISTS (
  SELECT 1 FROM mira.actividades a
  WHERE a.id=p_actividad_id AND lower(trim(a.estado)) IN ('activa','active','en_curso')
 ) THEN
  RAISE EXCEPTION 'Esta actividad ya no está disponible para inscripción.';
 END IF;
 SELECT p.id INTO v_persona_id
 FROM mira.personas p WHERE p.cedula_normalizada=v_cedula LIMIT 1;
 IF v_persona_id IS NULL THEN
  INSERT INTO mira.personas(
   cedula,nombres,apellidos,telefono,info_mira,tiene_app_infomira,tipo_participacion,
   activo,inactivo,datos_pendientes,fuente_registro,creado_por,
   consentimiento_datos,consentimiento_en,consentimiento_version
  )
  VALUES(
   v_cedula,trim(p_nombres),trim(p_apellidos),v_telefono,v_info_mira,v_tiene_app_infomira,
   v_tipo_participacion,true,false,(v_telefono IS NULL),
   'registro_publico_actividades','registro_publico_actividades',
   true,v_consent_at,v_consent_version
  )
  ON CONFLICT(cedula_normalizada) DO NOTHING
  RETURNING id INTO v_persona_id;
  IF v_persona_id IS NULL THEN
   SELECT p.id INTO v_persona_id FROM mira.personas p WHERE p.cedula_normalizada=v_cedula LIMIT 1;
  END IF;
 ELSE
  UPDATE mira.personas
  SET nombres=trim(p_nombres),apellidos=trim(p_apellidos),
      -- No borrar un teléfono ya guardado cuando el formulario llega sin teléfono.
      telefono=coalesce(v_telefono,telefono),
      info_mira=v_info_mira,tiene_app_infomira=v_tiene_app_infomira,
      tipo_participacion=v_tipo_participacion,
      consentimiento_datos=true,consentimiento_en=v_consent_at,consentimiento_version=v_consent_version,
      updated_at=now()
  WHERE id=v_persona_id;
 END IF;
 IF v_persona_id IS NULL THEN
  RAISE EXCEPTION 'No fue posible crear o validar la ficha de la persona.';
 END IF;
 UPDATE mira.personas p
 SET info_mira=false,updated_at=now()
 WHERE p.id=v_persona_id AND (p.activo=false OR p.inactivo=true);
 INSERT INTO mira.asistencias(persona_id,actividad_id,registrado_por,observaciones,
                              consentimiento_datos,consentimiento_en,consentimiento_version)
 VALUES(
  v_persona_id,p_actividad_id,'registro_publico_autorizado',
  'Consentimiento aceptado mediante PIN: '||to_char(v_consent_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  true,v_consent_at,v_consent_version
 );
 RETURN jsonb_build_object('status','ok','message','Registro completado correctamente.');
EXCEPTION WHEN unique_violation THEN
 RETURN jsonb_build_object('status','duplicate','message','Esta cédula ya tiene asistencia registrada en la actividad seleccionada.');
END
$function$;
