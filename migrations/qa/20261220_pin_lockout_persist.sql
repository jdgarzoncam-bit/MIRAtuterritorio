-- 2026-12-20 — Corrige el bloqueo del PIN: los intentos fallidos se perdían porque
-- RAISE EXCEPTION revierte la transacción (contador siempre en 0, nunca bloqueaba).
-- Ahora los fallos devuelven jsonb (status invalid|locked) y el contador se confirma.
-- Reglas mantenidas: 5 intentos, bloqueo 15 min, sesión 45 min. Misma firma y permisos.
-- REQUIERE AUTORIZACIÓN EXPRESA PARA PRODUCCIÓN (regla 5).
CREATE OR REPLACE FUNCTION mira.public_verify_participant_pin(p_verifier_hex text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
 SET search_path TO 'pg_catalog','mira','auth'
AS $function$
DECLARE
  v_actor text := coalesce(auth.uid()::text, auth.user_id(), 'anonymous');
  v_config mira.participant_access_pin_config%ROWTYPE;
  v_attempts integer; v_locked_until timestamptz; v_token uuid;
BEGIN
  SELECT * INTO v_config FROM mira.participant_access_pin_config WHERE id=1 AND enabled=true;
  IF NOT FOUND THEN RAISE EXCEPTION 'El acceso al registro no está configurado.'; END IF;

  SELECT attempts,locked_until INTO v_attempts,v_locked_until
  FROM mira.participant_access_attempts WHERE actor_uid=v_actor FOR UPDATE;
  IF v_locked_until IS NOT NULL AND v_locked_until>now() THEN
    RETURN jsonb_build_object('status','locked','retry_after_seconds',ceil(extract(epoch from (v_locked_until-now())))::int);
  END IF;

  IF lower(coalesce(p_verifier_hex,'')) IS DISTINCT FROM lower(v_config.pin_verifier_hex) THEN
    INSERT INTO mira.participant_access_attempts(actor_uid,attempts,window_started_at,locked_until)
    VALUES(v_actor,1,now(),NULL)
    ON CONFLICT(actor_uid) DO UPDATE SET
      attempts=CASE WHEN mira.participant_access_attempts.window_started_at < now()-interval '15 minutes' THEN 1 ELSE mira.participant_access_attempts.attempts+1 END,
      window_started_at=CASE WHEN mira.participant_access_attempts.window_started_at < now()-interval '15 minutes' THEN now() ELSE mira.participant_access_attempts.window_started_at END,
      locked_until=CASE WHEN (CASE WHEN mira.participant_access_attempts.window_started_at < now()-interval '15 minutes' THEN 1 ELSE mira.participant_access_attempts.attempts+1 END)>=5 THEN now()+interval '15 minutes' ELSE NULL END
    RETURNING attempts,locked_until INTO v_attempts,v_locked_until;
    IF v_locked_until IS NOT NULL AND v_locked_until>now() THEN
      RETURN jsonb_build_object('status','locked','retry_after_seconds',900);
    END IF;
    RETURN jsonb_build_object('status','invalid','attempts_left',greatest(5-v_attempts,0));
  END IF;

  INSERT INTO mira.participant_access_attempts(actor_uid,attempts,window_started_at,locked_until)
  VALUES(v_actor,0,now(),NULL)
  ON CONFLICT(actor_uid) DO UPDATE SET attempts=0,window_started_at=now(),locked_until=NULL;

  DELETE FROM mira.participant_access_sessions WHERE expires_at<now();
  INSERT INTO mira.participant_access_sessions(actor_uid,expires_at)
  VALUES(v_actor,now()+interval '45 minutes') RETURNING token INTO v_token;
  RETURN jsonb_build_object('status','ok','access_token',v_token,'expires_in',2700);
END
$function$;
