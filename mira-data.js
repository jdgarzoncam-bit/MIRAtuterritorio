// MIRA TU TERRITORIO — cliente REST de Neon Data API
// No contiene contraseñas ni cadenas de conexión. Los permisos se aplican en PostgreSQL RLS.
const MIRA_DATA_API_URL = "https://ep-round-dawn-b7l3ya3h.apirest.c-13.us-east-1.aws.neon.tech/neondb/rest/v1";

async function miraToken({anonymous=false,authToken=null}={}) {
  // En el portal de participantes se reutiliza el mismo JWT anónimo que validó
  // el PIN central. Así PostgreSQL reconoce el mismo auth.uid() entre páginas.
  if(typeof authToken==="string" && authToken.trim()) return authToken;
  const auth = window.MIRA_AUTH;
  if (!auth) throw new Error("El servicio de autenticación aún no está inicializado.");
  // Neon Auth devuelve un JWT anónimo cuando el cliente se inicializa
  // con allowAnonymous:true y no existe una sesión de usuario.
  if(typeof auth.getJWTToken!=="function"){
    throw new Error("El cliente de Neon Auth no expone getJWTToken(). Actualiza la página e inténtalo nuevamente.");
  }
  let result;
  try {
    result=await auth.getJWTToken();
  } catch(cause) {
    const error=new Error("Neon Auth [getJWTToken]: "+(cause?.message||"No fue posible emitir el token de acceso."));
    error.code=cause?.code||"MIRA_AUTH_TOKEN_ERROR";
    error.status=cause?.status||cause?.statusCode||0;
    throw error;
  }
  if(result?.error){
    const error=new Error(result.error.message||"No fue posible obtener el token de acceso de Neon.");
    error.status=result.error.status||result.error.statusCode||0;
    error.code=result.error.code||null;
    throw error;
  }
  const token=typeof result==="string"?result:result?.data?.token||result?.token||null;
  if(typeof token!=="string"||!token.trim()){
    const error=new Error(anonymous
      ?"Neon Auth no entregó el token anónimo. Comprueba que el acceso público esté habilitado."
      :"Neon Auth no entregó un JWT válido para la sesión. Comprueba la sesión e inténtalo nuevamente.");
    error.code="NEON_AUTH_JWT_MISSING";
    throw error;
  }
  return token;
}

async function miraRequest(table, {method="GET", query="", body, anonymous=false, authToken=null, prefer, requireRows=false}={}) {
  const token = await miraToken({anonymous,authToken});
  const headers = new Headers({
    Authorization: `Bearer ${token}`,
    "Accept-Profile": "mira",
    Accept: "application/json"
  });
  if (method !== "GET") headers.set("Content-Profile", "mira");
  if (body !== undefined) headers.set("Content-Type", "application/json");
  if (method !== "GET") headers.set("Prefer", prefer || "return=representation");
  let response;
  const controller = new AbortController();
  const requestTimer = window.setTimeout(() => controller.abort(), 15000);
  try {
    response = await fetch(`${MIRA_DATA_API_URL}/${table}${query ? `?${query}` : ""}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store", signal: controller.signal
    });
  } catch (error) {
    if(error?.name==="AbortError") throw new Error("La conexión con Neon tardó demasiado. Comprueba tu conexión e inténtalo nuevamente.");
    if(error instanceof TypeError) throw new Error("No fue posible conectar con Neon Data API. Verifica la conexión e inténtalo nuevamente.");
    throw error;
  } finally {
    window.clearTimeout(requestTimer);
  }
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!response.ok) {
    const message = data?.message || data?.details || data?.hint || `Error HTTP ${response.status}`;
    const error = new Error(`[Neon Data API ${method} ${table}] ${message}`); error.status=response.status; error.code=data?.code||null; throw error;
  }
  if (requireRows && (!Array.isArray(data) || data.length !== 1)) {
    throw new Error("La base de datos no confirmó el cambio. No se actualizará la interfaz.");
  }
  return data;
}

const qs = (params) => new URLSearchParams(params).toString();
const cleanCedula = (value) => String(value || "").replace(/\D/g, "");

function assertTestigosEnabled() {
  if (window.MIRA_TESTIGOS_TEMP_DISABLED !== false) {
    throw new Error("El módulo Testigos / Auditoría E-14 está temporalmente inactivo.");
  }
}

const EXPLORER_DATASETS = Object.freeze([
  {key:"personas",label:"Personas",table:"personas",module:"personas",select:"id,cedula,cedula_normalizada,nombres,apellidos,telefono,correo,barrio,puesto_votacion,mesa_votacion,info_mira,tiene_app_infomira,activo,inactivo,datos_pendientes,created_at,updated_at",search:["cedula","cedula_normalizada","nombres","apellidos","barrio"],columns:[["cedula","Cédula"],["nombres","Nombres"],["apellidos","Apellidos"],["telefono","Teléfono"],["correo","Correo"],["barrio","Barrio"],["info_mira","Inscrito a InfoMIRA"],["tiene_app_infomira","Tiene la App InfoMIRA"],["activo","No archivado"],["inactivo","Inactivo"],["datos_pendientes","Datos pendientes"]]},
  {key:"actividades",label:"Actividades",table:"actividades",module:"actividades",select:"id,nombre,fecha,lugar,estado,created_at",search:["nombre","lugar","estado"],columns:[["nombre","Actividad"],["fecha","Fecha"],["lugar","Lugar"],["estado","Estado"],["created_at","Creación"]]},
  {key:"asistencias",label:"Asistencias",table:"asistencias",module:"actividades",select:"id,persona_id,actividad_id,fecha_registro,estado,motivo_anulacion",search:["estado","motivo_anulacion"],columns:[["persona_id","Persona ID"],["actividad_id","Actividad ID"],["fecha_registro","Fecha de registro"],["estado","Estado"],["motivo_anulacion","Motivo de anulación"]]},
  {key:"pqrs",label:"PQRS",table:"pqrs",module:"pqrs",select:"id,tipo,modulo_key,asunto,descripcion,estado,created_at,updated_at",search:["tipo","modulo_key","asunto","descripcion","estado"],columns:[["tipo","Tipo"],["modulo_key","Módulo"],["asunto","Asunto"],["descripcion","Descripción"],["estado","Estado"],["created_at","Radicación"]]},
  {key:"reportes_ciudadanos",label:"Reportes ciudadanos",table:"reportes_ciudadanos",module:"concejal",select:"id,categoria,sector,ubicacion,descripcion,estado,created_at,updated_at",search:["categoria","sector","ubicacion","descripcion","estado"],columns:[["categoria","Categoría"],["sector","Sector"],["ubicacion","Ubicación"],["descripcion","Descripción"],["estado","Estado"],["created_at","Creación"]]},
  {key:"concejal_actividades",label:"Gestión territorial · Actividades",table:"concejal_actividades",module:"concejal",select:"id,barrio,descripcion,fecha,created_at,updated_at",search:["barrio","descripcion"],columns:[["barrio","Barrio"],["descripcion","Descripción"],["fecha","Fecha"],["created_at","Creación"]]},
  {key:"concejal_compromisos",label:"Gestión territorial · Compromisos",table:"concejal_compromisos",module:"concejal",select:"id,barrio,compromiso,adquirido_con,fecha,fecha_limite,estado,resultado,logrado,created_at,updated_at",search:["barrio","compromiso","adquirido_con","estado","resultado"],columns:[["barrio","Barrio"],["compromiso","Compromiso"],["adquirido_con","Adquirido con"],["fecha","Fecha"],["fecha_limite","Fecha límite"],["estado","Estado"],["logrado","Logrado"]]},
  {key:"infomira_red",label:"InfoMIRA · Red",table:"infomira_red",module:"infomira",select:"id,nombre_original,barrio,estado_original,cuidador_nombre,puesto_votacion,mesa_votacion,asistencia,created_at",search:["nombre_original","barrio","estado_original","cuidador_nombre","puesto_votacion"],columns:[["nombre_original","Nombre"],["barrio","Barrio"],["estado_original","Estado"],["cuidador_nombre","Cuidador / líder"],["puesto_votacion","Puesto"],["mesa_votacion","Mesa"],["asistencia","Asistencia"]]}
]);
function getExplorerDataset(key){return EXPLORER_DATASETS.find(item=>item.key===key)||null;}
export const MIRA_DATA = {
  rpc(name, args={}) { if(!/^[a-z_]+$/.test(name)) throw new Error('RPC no válida'); return miraRequest('rpc/'+name,{method:'POST',body:args}); },
  getExplorerDatasets() { return EXPLORER_DATASETS.map(({key,label,module,columns})=>({key,label,module,columns})); },
  async listExplorerRows({datasetKey,search="",filterField="",filterValue="",limit=25,offset=0,personStatus="active"}={}) {
    const dataset=getExplorerDataset(datasetKey);
    if(!dataset) throw new Error("Conjunto de datos no autorizado para el explorador.");
    const safeLimit=Math.min(Math.max(Number(limit)||25,1),100);
    const params={select:dataset.select,order:"created_at.desc,id.asc",limit:String(safeLimit),offset:String(Math.max(0,Number(offset)||0))};
    const term=String(search||"").trim().replace(/[,*()\\"]/g," ").replace(/\s+/g," ").slice(0,80);
    const tokens=term.split(" ").filter(Boolean);
    const documentDigits=dataset.key==="personas"?cleanCedula(search):"";
    if(documentDigits.length>=5 && !/[a-zA-Z]/.test(term)){
      params.or="(cedula_normalizada.eq."+documentDigits+",cedula.eq."+documentDigits+")";
    }else if(tokens.length){
      params.and="("+tokens.map(token=>"or("+dataset.search.map(column=>column+".ilike.*"+token+"*").join(",")+")").join(",")+")";
    }
    if(dataset.key==="personas"&&personStatus!=="all") params.inactivo="eq."+(personStatus==="inactive"?"true":"false");
    if(filterField&&filterValue!==undefined&&String(filterValue).trim()){
      const allowedFields=new Set(dataset.columns.map(column=>column[0]));
      if(!allowedFields.has(filterField)) throw new Error("El campo de filtro no está permitido para este conjunto.");
      const value=String(filterValue).trim().replace(/[,*()]/g," ").slice(0,100);
      params[filterField]="eq."+value;
    }
    return miraRequest(dataset.table,{query:qs(params)});
  },

  async listInfoMiraDirectory({cedula="",search="",limit=100,offset=0}={}) {
    const safeLimit=Math.min(Math.max(Number(limit)||100,1),100);
    const safeOffset=Math.max(0,Number(offset)||0);
    const term=String(search||cedula||"").trim();
    const isDocumentSearch=Boolean(cedula)||/^\s*[\d.\-\s]+$/.test(term);
    const documentDigits=isDocumentSearch?cleanCedula(cedula||term):"";
    if((cedula||/^\s*[\d.\-\s]+\s*$/.test(term))&&!documentDigits){
      throw new Error("La cédula debe contener al menos un dígito.");
    }
    if(!term)return [];
    const personSelect="id,cedula,cedula_normalizada,nombres,apellidos,telefono,correo,info_mira,tiene_app_infomira,puesto_votacion,mesa_votacion,edad,tipo_participacion,activo,inactivo";
    let people=[];
    if(documentDigits){
      people=await miraRequest("personas",{query:qs({select:personSelect,cedula_normalizada:"eq."+documentDigits,limit:"100"})});
    }else{
      const tokens=term.replace(/[,*()"]/g," ").replace(/\s+/g," ").trim().slice(0,80).split(" ").filter(Boolean);
      if(!tokens.length)return [];
      const params={
        select:personSelect,
        and:"("+tokens.map(token=>"or(nombres.ilike.*"+token+"*,apellidos.ilike.*"+token+"*)").join(",")+")",
        limit:"100"
      };
      people=await miraRequest("personas",{query:qs(params)});
    }
    const ids=[...new Set((people||[]).map(person=>person.id).filter(Boolean))];
    const redSelect="id,fila_origen,nombre_original,cedula_original,telefono,barrio,estado_original,cuidador_nombre,puesto_votacion,puesto_original,mesa_votacion,movilidad,asistencia,persona_id,personas(id,cedula,cedula_normalizada,nombres,apellidos,telefono,correo,info_mira,tiene_app_infomira,puesto_votacion,mesa_votacion,edad,tipo_participacion,activo,inactivo)";
    const requests=[];
    if(ids.length){
      requests.push(miraRequest("infomira_red",{query:qs({
        select:redSelect,persona_id:"in.("+ids.join(",")+")",
        order:"fila_origen.asc,id.asc",limit:"1000"
      })}));
    }
    const safeTerm=term.replace(/[,*()"]/g," ").replace(/\s+/g," ").trim().slice(0,80);
    if(safeTerm){
      let directFilter;
      if(documentDigits){
        directFilter="(cedula_original.eq."+documentDigits+",cedula_original.ilike.*"+documentDigits+"*)";
      }else{
        const tokens=safeTerm.split(" ").filter(Boolean);
        directFilter="("+tokens.map(token=>"or(cuidador_nombre.ilike.*"+token+"*,nombre_original.ilike.*"+token+"*)").join(",")+")";
      }
      const directParams={select:redSelect,order:"fila_origen.asc,id.asc",limit:"1000"};
      if(documentDigits)directParams.or=directFilter;
      else directParams.and=directFilter;
      requests.push(miraRequest("infomira_red",{query:qs(directParams)}));
    }
    const resultSets=await Promise.all(requests);
    const unique=new Map();
    resultSets.flat().forEach(row=>{if(row?.id)unique.set(row.id,row);});
    const rows=[...unique.values()].sort((a,b)=>(a.fila_origen??0)-(b.fila_origen??0));
    return rows.slice(safeOffset,safeOffset+safeLimit);
  },
  async listPendingPeople({limit=25,offset=0}={}) {
    const safeLimit=Math.min(Math.max(Number(limit)||25,1),100);
    const params={select:"id,cedula,cedula_normalizada,nombres,apellidos,telefono,correo,barrio,puesto_votacion,mesa_votacion,edad,tipo_participacion,info_mira,tiene_app_infomira,observaciones,datos_pendientes,updated_at",order:"updated_at.desc,id.asc",limit:String(safeLimit),offset:String(Math.max(0,Number(offset)||0)),or:'(datos_pendientes.eq.true,telefono.is.null,telefono.eq."",barrio.is.null,barrio.eq."")'};
    return miraRequest("personas",{query:qs(params)});
  },
  async getPersonById(id) {
    if(!id) throw new Error("No se identificó la ficha que deseas consultar.");
    const rows=await miraRequest("personas",{query:qs({select:"*",id:"eq."+id,limit:"2"})});
    if(!Array.isArray(rows)||rows.length!==1) throw new Error("No fue posible localizar una ficha única con ese identificador.");
    return rows[0];
  },
  async listPeople({cedula="", search="", limit=100, offset=0, tipoParticipacion=""}={}) {
    const params = {select:"id,cedula,cedula_normalizada,nombres,apellidos,telefono,correo,info_mira,tiene_app_infomira,barrio,puesto_votacion,mesa_votacion,edad,tipo_participacion,observaciones,activo,inactivo,datos_pendientes,fuente_registro,created_at,updated_at",order:"updated_at.desc",limit:String(Math.min(Math.max(limit,1),1000)),offset:String(Math.max(0,Number(offset)||0))};
    if (tipoParticipacion) params.tipo_participacion = `eq.${tipoParticipacion}`;
    if (cedula) params.cedula_normalizada = `eq.${cleanCedula(cedula)}`;
    else if (search.trim()) {
      const term=String(search).trim().replace(/[,*()\\"]/g," ").replace(/\s+/g," ").slice(0,80);
      const digits=cleanCedula(term);
      if(digits.length>=5 && !/[a-zA-Z]/.test(term)) params.or="(cedula_normalizada.eq."+digits+",cedula.eq."+digits+")";
      else {
        const tokens=term.split(" ").filter(Boolean);
        params.and="("+tokens.map(token=>"or(nombres.ilike.*"+token+"*,apellidos.ilike.*"+token+"*)").join(",")+")";
      }
    }
    return miraRequest("personas",{query:qs(params)});
  },
  async listPeopleByIds(ids=[]) {
    const safeIds=[...new Set((ids||[]).filter(id=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id))))];
    if(!safeIds.length) return [];
    const select="id,cedula,cedula_normalizada,nombres,apellidos,telefono,correo,info_mira,tiene_app_infomira,barrio,puesto_votacion,mesa_votacion,edad,tipo_participacion,observaciones,activo,inactivo,datos_pendientes,fuente_registro,created_at,updated_at";
    const pageSize=100;
    const all=[];
    for(let offset=0;offset<safeIds.length;offset+=pageSize){
      const batch=safeIds.slice(offset,offset+pageSize);
      const params={select,id:"in.("+batch.join(",")+")",limit:String(batch.length)};
      const rows=await miraRequest("personas",{query:qs(params)});
      if(!Array.isArray(rows))throw new Error("Neon devolvió una respuesta inválida al recuperar las fichas vinculadas.");
      all.push(...rows);
    }
    return all;
  },
  createPerson(payload) {
    const cedula=cleanCedula(payload.cedula);
    if (!cedula || !payload.nombres?.trim() || !payload.apellidos?.trim()) throw new Error("Cédula, nombres y apellidos son obligatorios.");
    const {cedula_normalizada, ...personData} = payload;
    const missingFollowup=!String(payload.telefono||"").trim()||!String(payload.barrio||"").trim();
    return miraRequest("personas",{method:"POST",body:{...personData,cedula,datos_pendientes:missingFollowup},requireRows:true});
  },
  updatePerson(id,payload) {
    if(!id) throw new Error("No se identificó la persona que deseas actualizar.");
    const {cedula_normalizada, ...personData} = payload;
    const cedula=personData.cedula===undefined?undefined:cleanCedula(personData.cedula);
    if(cedula!==undefined&&!cedula) throw new Error("La cédula debe contener al menos un dígito.");
    return miraRequest("personas",{method:"PATCH",query:qs({id:`eq.${id}`}),body:{...personData,...(cedula!==undefined?{cedula}:{})},requireRows:true});
  },
  archivePerson(id) { if(!id) throw new Error("No se identificó la ficha que deseas marcar como inactiva."); return this.updatePerson(id,{activo:false,inactivo:true}); },
  restorePerson(id) { if(!id) throw new Error("No se identificó la ficha que deseas activar."); return this.updatePerson(id,{activo:true,inactivo:false}); },
  async listPublicActivityOptions() {
    return miraRequest("rpc/public_activity_options_v2",{method:"POST",body:{},anonymous:true});
  },
  async verifyParticipantAccessPin(pinVerifier) {
    if(!/^[a-f0-9]{64}$/i.test(String(pinVerifier||""))) throw new Error("El código de acceso no tiene un formato válido.");
    const authToken=await miraToken({anonymous:true});
    sessionStorage.setItem("miraParticipantAuthJwt",authToken);
    return miraRequest("rpc/public_verify_participant_pin",{
      method:"POST",anonymous:true,authToken,body:{p_verifier_hex:String(pinVerifier).toLowerCase()}
    });
  },
  async lookupPublicPerson(cedula,accessToken) {
    const normalized=cleanCedula(cedula);
    if(normalized.length<5||normalized.length>15) throw new Error("La cédula debe contener entre 5 y 15 dígitos.");
    if(!accessToken) throw new Error("Ingresa el PIN de acceso antes de consultar personas.");
    return miraRequest("rpc/public_lookup_participant",{
      method:"POST",anonymous:true,body:{p_cedula:normalized,p_access_token:accessToken}
    });
  },
  async checkPublicActivityParticipant(cedula,actividadId,accessToken) {
    const normalized=cleanCedula(cedula);
    if(normalized.length<5||normalized.length>15) throw new Error("La cédula debe contener entre 5 y 15 dígitos.");
    if(!actividadId) throw new Error("Selecciona una actividad antes de consultar la inscripción.");
    if(!accessToken) throw new Error("La autorización venció. Ingresa nuevamente desde Módulos.");
    const [person,enrollment]=await Promise.all([
      this.lookupPublicPerson(normalized,accessToken),
      miraRequest("rpc/public_check_activity_participant",{
        method:"POST",anonymous:true,body:{p_cedula:normalized,p_actividad_id:actividadId,p_access_token:accessToken}
      })
    ]);
    return {...(enrollment||{}),person:person||null};
  },
  registerPublicActivityParticipant({cedula,nombres,apellidos,telefono=null,actividad_id,info_mira,tiene_app_infomira,tipo_participacion,consentimiento=false,access_token=null}) {
    const normalized=cleanCedula(cedula);
    if(normalized.length<5||normalized.length>15) throw new Error("La cédula debe contener entre 5 y 15 dígitos.");
    if(!nombres?.trim()||!apellidos?.trim()||!actividad_id||!["si","no"].includes(info_mira)||!["si","no"].includes(tiene_app_infomira)||!["interno","externo"].includes(tipo_participacion)||consentimiento!==true) throw new Error("Completa los datos obligatorios y acepta el tratamiento de datos.");
    if(!access_token) throw new Error("Ingresa el PIN de acceso antes de registrar la asistencia.");
    const registrationData=JSON.stringify({
      telefono,
      info_mira:info_mira==="si",
      tiene_app_infomira:tiene_app_infomira==="si",
      tipo_participacion
    });
    return miraRequest("rpc/public_register_activity_participant_v2",{
      method:"POST",anonymous:true,body:{
        p_cedula:normalized,p_nombres:nombres.trim(),p_apellidos:apellidos.trim(),
        p_telefono:registrationData,p_actividad_id:actividad_id,
        p_consentimiento:true,p_access_token:access_token
      }
    });
  },
  async listActivities({limit=100,offset=0}={}) {
    return miraRequest("actividades",{query:qs({select:"*",order:"fecha.desc,id.asc",limit:String(Math.min(Math.max(limit,1),1000)),offset:String(Math.max(0,Number(offset)||0))})});
  },
  createActivity(payload) {
    if (!payload.nombre?.trim() || !payload.fecha) throw new Error("Nombre y fecha son obligatorios.");
    return miraRequest("rpc/create_activity_atomic",{
      method:"POST",
      body:{
        p_nombre:payload.nombre.trim(),
        p_fecha:payload.fecha,
        p_lugar:payload.lugar||null,
        p_creado_por:payload.creado_por||null
      },
      requireRows:true
    });
  },
  updateActivity(id,payload) { return miraRequest("actividades",{method:"PATCH",query:qs({id:`eq.${id}`}),body:payload}); },
  cancelActivity(id) { return this.updateActivity(id,{estado:"cancelada"}); },
  deleteActivity(id) { if(!id) throw new Error("Identificador de actividad no válido."); return miraRequest("actividades",{method:"DELETE",query:qs({id:`eq.${id}`}),prefer:"return=representation",requireRows:true}); },
  async listAttendances({activityId,limit=100,offset=0}={}) {
    const params={select:"*",order:"fecha_registro.desc,id.asc",limit:String(Math.min(Math.max(limit,1),1000)),offset:String(Math.max(0,Number(offset)||0))};
    if(activityId) params.actividad_id=`eq.${activityId}`;
    return miraRequest("asistencias",{query:qs(params)});
  },
  async listActivityAttendanceDetails({activityId=null,limit=100,offset=0}={}) {
    return miraRequest("rpc/list_activity_attendance_details",{method:"POST",body:{
      p_activity_id:activityId||null,
      p_limit:Math.min(Math.max(Number(limit)||100,1),100),
      p_offset:Math.max(Number(offset)||0,0)
    }});
  },
  createAttendance(payload) {
    if (!payload.persona_id || !payload.actividad_id) throw new Error("Selecciona una persona y una actividad.");
    return miraRequest("asistencias",{method:"POST",body:payload});
  },
  updateAttendance(id,payload) { return miraRequest("asistencias",{method:"PATCH",query:qs({id:`eq.${id}`}),body:payload}); },
  // Visor de esquema (solo lectura, solo administrador). La función existe únicamente donde se haya aplicado
  // migrations/qa/20261128_admin_schema_overview.sql; si no existe, se informa en lugar de fallar en silencio.
  async getSchemaOverview() {
    try { return await miraRequest("rpc/admin_schema_overview",{method:"POST",body:{}}); }
    catch (e) { if (/404|not found|does not exist|PGRST202/i.test(String(e && e.message))) throw new Error("El visor de esquema no está habilitado en este entorno."); throw e; }
  },
  deleteAttendance(id) { if(!id) throw new Error("Identificador de asistencia no válido."); return miraRequest("rpc/delete_attendance",{method:"POST",body:{p_attendance_id:id},requireRows:true}); },
  annulAttendance(id) { return this.deleteAttendance(id); },
  async listPeopleAudit({personaId,limit=100,offset=0}={}) { const params={select:"*",order:"created_at.desc",limit:String(Math.min(Math.max(limit,1),500)),offset:String(Math.max(0,Number(offset)||0))}; if(personaId) params.persona_id=`eq.${personaId}`; return miraRequest("personas_change_audit",{query:qs(params)}); },
  async listAttendanceAudit({attendanceId,limit=100,offset=0}={}) { const params={select:"*",order:"created_at.desc",limit:String(Math.min(Math.max(limit,1),500)),offset:String(Math.max(0,Number(offset)||0))}; if(attendanceId) params.asistencia_id=`eq.${attendanceId}`; return miraRequest("asistencias_change_audit",{query:qs(params)}); },
  async listActivitiesAudit({activityId,limit=100,offset=0}={}) { const params={select:"*",order:"created_at.desc",limit:String(Math.min(Math.max(limit,1),500)),offset:String(Math.max(0,Number(offset)||0))}; if(activityId) params.actividad_id=`eq.${activityId}`; return miraRequest("actividades_change_audit",{query:qs(params)}); },
  async listPublicWitnesses({limit=100}={}) {
    assertTestigosEnabled();
    return miraRequest("testigos_publicos",{query:qs({select:"*",order:"created_at.desc",limit:String(Math.min(Math.max(limit,1),100))})});
  },
  updatePublicWitness(id,payload) {
    assertTestigosEnabled();
    return miraRequest("testigos_publicos",{method:"PATCH",query:qs({id:`eq.${id}`}),body:payload});
  },
  async listConcejalActivities({limit=500}={}) {
    return miraRequest("concejal_actividades",{query:qs({select:"*",order:"fecha.desc,created_at.desc",limit:String(Math.min(Math.max(limit,1),500))})});
  },
  createConcejalActivity(payload) {
    if(!payload.barrio?.trim()||!payload.descripcion?.trim()||!payload.fecha) throw new Error("Barrio, descripción y fecha son obligatorios.");
    return miraRequest("concejal_actividades",{method:"POST",body:payload});
  },
  updateConcejalActivity(id,payload) { return miraRequest("concejal_actividades",{method:"PATCH",query:qs({id:`eq.${id}`}),body:payload}); },
  deleteConcejalActivity(id) { return miraRequest("concejal_actividades",{method:"DELETE",query:qs({id:`eq.${id}`})}); },
  async listConcejalCommitments({limit=500}={}) {
    return miraRequest("concejal_compromisos",{query:qs({select:"*",order:"fecha.desc,created_at.desc",limit:String(Math.min(Math.max(limit,1),500))})});
  },
  createConcejalCommitment(payload) {
    if(!payload.barrio?.trim()||!payload.compromiso?.trim()||!payload.adquirido_con?.trim()||!payload.fecha) throw new Error("Completa barrio, compromiso, con quién y fecha.");
    return miraRequest("concejal_compromisos",{method:"POST",body:payload});
  },
  updateConcejalCommitment(id,payload) { return miraRequest("concejal_compromisos",{method:"PATCH",query:qs({id:`eq.${id}`}),body:payload}); },
  deleteConcejalCommitment(id) { return miraRequest("concejal_compromisos",{method:"DELETE",query:qs({id:`eq.${id}`})}); },
  async listWitnessFiles({witnessId,limit=100}={}) {
    assertTestigosEnabled();
    const params={select:"*",order:"created_at.desc",limit:String(Math.min(Math.max(limit,1),100))};
    if(witnessId) params.testigo_id=`eq.${witnessId}`;
    return miraRequest("testigo_archivos",{query:qs(params)});
  },
  async listUserProfiles() {
    return miraRequest("user_profiles",{query:qs({select:"id,auth_user_id,email,display_name,role,active,email_verified,created_at",order:"created_at.asc",limit:"500"})});
  },
  updateUserProfile(profileId, changes) {
    if(!profileId) throw new Error("No se identificó la cuenta que deseas actualizar.");
    if(typeof changes?.active!=="boolean"||!["operator","viewer"].includes(changes?.role)) {
      throw new Error("Selecciona un estado y un rol válidos para la cuenta.");
    }
    return miraRequest("rpc/admin_update_user_profile",{
      method:"POST",
      body:{p_profile_id:profileId,p_active:changes.active,p_role:changes.role},
      prefer:"return=representation",
      requireRows:true
    });
  },
  async listModuleCatalog() {
    return miraRequest("module_catalog",{query:qs({select:"module_key,module_name,description,sort_order,active",active:"eq.true",order:"sort_order.asc"})});
  },
  async listModulePermissions(profileId) {
    return miraRequest("module_permissions",{query:qs({select:"id,user_profile_id,module_key,action_key,allowed",user_profile_id:"eq."+profileId,limit:"500"})});
  },
  async listAllModulePermissions() {
    return miraRequest("module_permissions",{query:qs({select:"user_profile_id,module_key,action_key,allowed",limit:"1000"})});
  },
  async listMyModulePermissions() {
    return miraRequest("module_permissions",{query:qs({select:"module_key,action_key,allowed",limit:"500"})});
  },
  async listCitizenReports({limit=500}={}) {
    const safeLimit=Math.min(Math.max(Number(limit)||500,1),1000);
    return miraRequest("reportes_ciudadanos",{query:qs({
      select:"id,categoria,sector,ubicacion,descripcion,estado,created_at",
      order:"created_at.desc",limit:String(safeLimit)
    })});
  },
  createCitizenReport(payload={}) {
    const categories=["seguridad","movilidad","servicios_publicos","espacio_publico","ambiente","convivencia","otro"];
    const sector=String(payload.sector||"").trim();
    const ubicacion=String(payload.ubicacion||"").trim();
    const descripcion=String(payload.descripcion||"").trim();
    if(!categories.includes(payload.categoria))throw new Error("Selecciona una categoría válida para el reporte.");
    if(sector.length<2||sector.length>160)throw new Error("El sector debe tener entre 2 y 160 caracteres.");
    if(ubicacion.length<2||ubicacion.length>240)throw new Error("La ubicación debe tener entre 2 y 240 caracteres.");
    if(descripcion.length<10||descripcion.length>3000)throw new Error("La descripción debe tener entre 10 y 3000 caracteres.");
    return miraRequest("reportes_ciudadanos",{method:"POST",anonymous:true,prefer:"return=minimal",body:{
      categoria:payload.categoria,sector,ubicacion,descripcion
    }});
  },
  updateCitizenReportStatus(id,status) {
    if(!["recibido","en_revision","gestionado","cerrado"].includes(status))throw new Error("El estado seleccionado no es válido.");
    if(!id)throw new Error("No se identificó el reporte que deseas actualizar.");
    return miraRequest("reportes_ciudadanos",{method:"PATCH",query:qs({id:"eq."+id}),requireRows:true,body:{
      estado:status,updated_at:new Date().toISOString()
    }});
  },
  setModulePermission(profileId,moduleKey,actionKey,allowed) {
    if(!profileId||!moduleKey||!actionKey||typeof allowed!=="boolean") throw new Error("Los datos del permiso están incompletos.");
    return miraRequest("rpc/admin_set_module_permission",{
      method:"POST",
      body:{p_profile_id:profileId,p_module_key:moduleKey,p_action_key:actionKey,p_allowed:allowed},
      prefer:"return=representation",
      requireRows:true
    });
  },

  async listPQRS({tipo="",limit=500}={}) {
    const params={select:"id,tipo,modulo_key,asunto,descripcion,estado,created_by,created_at,updated_at",order:"created_at.desc",limit:String(Math.min(Math.max(limit,1),1000))};
    if(tipo) params.tipo="eq."+tipo;
    return miraRequest("pqrs",{query:qs(params)});
  },
  createPQRS(payload) {
    if(!["peticion","queja","reclamo","sugerencia"].includes(payload.tipo)) throw new Error("Selecciona un tipo de PQRS válido.");
    if(!payload.asunto?.trim()||payload.asunto.trim().length<4||!payload.descripcion?.trim()||payload.descripcion.trim().length<10) throw new Error("Completa el asunto y la descripción.");
    return miraRequest("pqrs",{method:"POST",anonymous:true,prefer:"return=minimal",body:{tipo:payload.tipo,modulo_key:"pqrs",asunto:payload.asunto.trim(),descripcion:payload.descripcion.trim()}});
  },
  updatePQRS(id,payload) {
    const user=window.MIRA_CURRENT_USER;
    if(user?.role!=="admin"||user?.authUserId!=="beef5bf3-82a8-4c35-a12c-17771be59da1") throw new Error("La consulta delegada de PQRS es de solo lectura. No tienes autorización para modificar solicitudes.");
    const allowed={}; if(["recibida","en_revision","respondida","cerrada"].includes(payload.estado)) allowed.estado=payload.estado;
    if(!Object.keys(allowed).length) throw new Error("No hay cambios válidos para guardar.");
    return miraRequest("pqrs",{method:"PATCH",query:qs({id:"eq."+id}),body:{...allowed,updated_at:new Date().toISOString()}});
  },
  async listAuditEvents({moduleKey="",actor="",operation="",search="",limit=100,offset=0}={}) {
    return miraRequest("rpc/list_audit_events",{method:"POST",body:{
      p_module_key:moduleKey||null,p_actor:actor||null,p_operation:operation||null,
      p_search:search||null,p_limit:Math.min(Math.max(Number(limit)||100,1),200),
      p_offset:Math.max(Number(offset)||0,0)
    }});
  },
  async exportDataset({datasetKey,search="",filterField="",filterValue="",limit=100000,personStatus="all"}={}) {
    if(!getExplorerDataset(datasetKey)) throw new Error("Conjunto de datos no autorizado para exportación.");
    if(datasetKey==="personas"&&!["active","inactive","all"].includes(personStatus)) throw new Error("Estado de fichas no válido para exportación.");
    return miraRequest("rpc/export_dataset",{method:"POST",body:{
      p_dataset_key:datasetKey,p_search:search,p_filter_field:filterField,
      p_filter_value:filterValue,p_limit:Math.min(Math.max(Number(limit)||100000,1),100000),
      p_person_status:datasetKey==="personas"?(personStatus==="inactive"?"archived":personStatus):"all"
    }});
  },
  async getDataQualitySummary() {
    return miraRequest("rpc/get_data_quality_summary",{method:"POST",body:{}});
  },
  async listAdminAudit({limit=50,offset=0}={}) {
    const safeLimit=Math.min(Math.max(Number(limit)||50,1),51);
    const safeOffset=Math.max(Number(offset)||0,0);
    return miraRequest("admin_audit_log",{query:qs({select:"id,actor_auth_user_id,target_auth_user_id,action_key,details,created_at",order:"created_at.desc,id.desc",limit:String(safeLimit),offset:String(safeOffset)})});
  },
  async e14Request(action, payload={}) {
    assertTestigosEnabled();
    const token=await miraToken();
    const endpoint="https://br-winter-night-b758ke2j-e14secure.compute.c-13.us-east-1.aws.neon.tech/";
    const response=await fetch(endpoint+(action==="list"?"?action=list":""),{
      method:action==="list"?"GET":"POST",
      headers:{Authorization:`Bearer ${token}`,...(action==="list"?{}:{"Content-Type":"application/json"})},
      body:action==="list"?undefined:JSON.stringify({action,...payload}),
      cache:"no-store"
    });
    const text=await response.text(); let data={}; try{data=text?JSON.parse(text):{};}catch{}
    if(!response.ok) {
      const message=String(data.error||data.message||`Servicio E-14: HTTP ${response.status}`);
      if(message.includes("E14_LIMIT_REACHED")) throw new Error("Se alcanzó el máximo seguro de 70 evidencias para esta jornada. La imagen no se registró.");
      throw new Error(message);
    }
    return data;
  },
  async listE14Evidence() {
    assertTestigosEnabled();
    // Consulta la tabla directamente mediante Neon Data API. PostgreSQL RLS
    // exige Testigos · Consulta; evita el listado roto del endpoint e14secure.
    const params = {
      select:"id,puesto,mesa,nota,object_key,nombre_original,mime_type,size_bytes,uploaded_by,created_at,legacy_id,hora_original",
      order:"created_at.desc",
      limit:"100"
    };
    return miraRequest("evidencias_e14",{query:qs(params)});
  },
  async uploadE14Evidence({file,puesto,mesa,nota="",legacy_id=null,hora_original=null}) {
    assertTestigosEnabled();
    if(!(file instanceof Blob)) throw new Error("Selecciona una imagen válida.");
    if(!["image/jpeg","image/png","image/webp"].includes(file.type)) throw new Error("Formato no permitido. Usa JPG, PNG o WebP.");
    if(file.size<1||file.size>12*1024*1024) throw new Error("La imagen debe pesar máximo 12 MB.");
    const signed=await this.e14Request("presign-upload",{puesto,mesa,mime_type:file.type,size_bytes:file.size});
    const uploaded=await fetch(signed.upload_url,{method:"PUT",headers:signed.required_headers,body:file});
    if(!uploaded.ok) throw new Error("Neon Storage rechazó la carga de la imagen.");
    const confirmed=await this.e14Request("confirm-upload",{
      object_key:signed.object_key,puesto,mesa,nota,nombre_original:file.name||"evidencia",mime_type:file.type,size_bytes:file.size,legacy_id,hora_original
    });
    if(!confirmed.item?.id) throw new Error("El archivo se cargó, pero no se confirmó su registro. Conserva el respaldo y solicita revisión.");
    return confirmed.item;
  },
  async getE14Download(id) {
    assertTestigosEnabled();
    const result=await this.e14Request("download",{id});
    if(!result.download_url) throw new Error("No se pudo generar la descarga autorizada.");
    return result;
  }
};
window.MIRA_DATA = MIRA_DATA;
window.dispatchEvent(new Event("mira:data-ready"));
