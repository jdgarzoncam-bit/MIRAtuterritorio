/* Encuadre del mapa adaptado al tamaño real de la ventana: deja libre la barra superior y el panel derecho
   (Resumen / ficha) en lugar del antiguo margen fijo de 410 px del menú lateral. */
window.miraFitOptions=function(maxZoom){
  var w=window.innerWidth||1280,h=window.innerHeight||800,wide=w>=1100;
  var right=wide?Math.min(420,Math.round(w*.3)):24,top=w>900?Math.min(96,Math.round(h*.13)):60;
  return {paddingTopLeft:[Math.max(24,Math.round(w*.03)),top],paddingBottomRight:[right,Math.max(24,Math.round(h*.04))],maxZoom:maxZoom};
};
(function(){var t;window.addEventListener('resize',function(){clearTimeout(t);t=setTimeout(function(){
  /* Reencuadra al cambiar el tamaño de la ventana, salvo que la persona ya haya movido el mapa. */
  if(typeof map!=='undefined'&&map&&typeof geojsonLayer!=='undefined'&&geojsonLayer&&!window.__MIRA_USER_MOVED_MAP&&!document.querySelector('#floatingPuestoWidget:not(.hidden)')){
    try{map.invalidateSize({pan:false,animate:false});var b=geojsonLayer.getBounds();if(b&&b.isValid()&&!window.matchMedia('(max-width: 600px)').matches)map.fitBounds(b,window.miraFitOptions(14));}catch(e){}
  }},250);});})();
// Desactivación temporal e irreversible desde la UI hasta validación expresa.
window.MIRA_TESTIGOS_TEMP_DISABLED = true;
let map = null;
let geojsonLayer = null;
let datosOriginales = null;
let baseVotantes = [];
let puestosLayerGroup = L.layerGroup();
let searchMarkersGroup = L.layerGroup();
let miraMarkersGroup = L.layerGroup();
let poligonosBorradorLayerGroup = L.layerGroup();
let barriosFiltroEstado = {};
let puestosFiltroEstado = {};
let poligonosKmlVisibles = true;
let poligonoSeleccionadoNombre = null;
let poligonosCoincidenciaActiva = new Set();
let poligonosPorNombre = Object.create(null);

// Renderer SVG dedicado para los polígonos de barrios. Evita que el renderer
// Canvas preferido por el mapa oculte/mezcle la capa territorial.
let miraTerritorySvgRenderer = null;
let miraTerritoryCanvasRenderer = null;

// Leaflet necesita que el renderer vectorial esté montado en el mapa antes
// de añadir los FeatureLayer. La opción renderer por sí sola no garantiza
// que el contenedor SVG exista cuando el mapa acaba de salir del login.
function asegurarRenderizadorTerritorial() {
    if (!map || !window.L || typeof L.svg !== 'function') return null;
    const overlayPane = map.getPane('overlayPane');
    if (overlayPane) {
        overlayPane.style.zIndex = '400';
        overlayPane.style.pointerEvents = 'auto';
    }
    if (!miraTerritorySvgRenderer) {
        miraTerritorySvgRenderer = L.svg({ pane: 'overlayPane', padding: 0.5 });
    }
    if (!map.hasLayer(miraTerritorySvgRenderer)) miraTerritorySvgRenderer.addTo(map);
    if (miraTerritorySvgRenderer._container) {
        miraTerritorySvgRenderer._container.style.maxWidth = 'none';
    }
    return miraTerritorySvgRenderer;
}

function asegurarRenderizadorTerritorialCanvas() {
    if (!map || !window.L || typeof L.canvas !== 'function') return null;
    if (!miraTerritoryCanvasRenderer) {
        miraTerritoryCanvasRenderer = L.canvas({ pane: 'overlayPane', padding: 0.5 });
    }
    if (!map.hasLayer(miraTerritoryCanvasRenderer)) miraTerritoryCanvasRenderer.addTo(map);
    if (miraTerritoryCanvasRenderer._container) {
        miraTerritoryCanvasRenderer._container.style.maxWidth = 'none';
    }
    return miraTerritoryCanvasRenderer;
}


let imagenBase64Seleccionada = "";

// Control E-14 centralizado. No detener la propagación del clic: otros módulos
// pueden necesitar sus eventos. La apertura visual no depende de la carga de datos.
if (!window.__MIRA_E14_GLOBAL_HANDLER__) {
    window.__MIRA_E14_GLOBAL_HANDLER__ = true;
    document.addEventListener('click', event => {
        const disabledEntry = event.target?.closest?.('#openTestigosModalBtn, #miraQuickTestigosBtn, #btnSelectTestigo');
        if (window.MIRA_TESTIGOS_TEMP_DISABLED && disabledEntry) {
            event.preventDefault();
            event.stopImmediatePropagation();
            return;
        }
        const trigger = event.target?.closest?.('#openTestigosModalBtn');
        if (trigger) {
            event.preventDefault();
            trigger.type = 'button';
            const currentUser = window.MIRA_CURRENT_USER;
            if (!(currentUser?.role === 'admin' && currentUser?.authUserId === 'beef5bf3-82a8-4c35-a12c-17771be59da1')) {
                alert('El módulo Testigos está temporalmente reservado al administrador.');
                return;
            }
            const panel = document.getElementById('testigosModal');
            const gallery = document.getElementById('testigosGalleryGrid');
            if (!panel || !gallery) {
                console.error('[MIRA E-14] Elementos faltantes:', {panel:!!panel,gallery:!!gallery});
                alert('No se encontró el panel E-14 completo. Recarga la plataforma y vuelve a intentarlo.');
                return;
            }
            panel.classList.remove('hidden');
            panel.hidden = false;
            panel.style.setProperty('display','flex','important');
            panel.style.setProperty('visibility','visible','important');
            panel.style.setProperty('opacity','1','important');
            panel.style.setProperty('pointer-events','auto','important');
            panel.style.setProperty('z-index','10050','important');
            panel.setAttribute('aria-hidden','false');
            document.body.style.overflow = 'hidden';
            if (typeof window.MIRA_E14_CARGAR_CENTRAL === 'function') {
                window.MIRA_E14_CARGAR_CENTRAL();
            } else {
                gallery.innerHTML = '<p class="placeholder-text">El panel está abierto, pero el módulo de consulta aún no termina de inicializar. Cierra y vuelve a abrir en unos segundos.</p>';
                console.error('[MIRA E-14] La función de consulta no está inicializada.');
            }
            return;
        }
        if (event.target?.closest?.('#closeTestigosModalBtn')) {
            event.preventDefault();
            const panel = document.getElementById('testigosModal');
            if (panel) {
                panel.classList.add('hidden');
                panel.hidden = true;
                panel.style.setProperty('display','none','important');
                panel.setAttribute('aria-hidden','true');
            }
            document.body.style.overflow = '';
        }
    }, true);
}
function leerEvidenciasTestigosLocales() {
    try {
        const stored = localStorage.getItem('faca_evidencias_testigos');
        const parsed = stored ? JSON.parse(stored) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
        console.warn('[MIRA Testigos] No fue posible leer las evidencias locales.', error);
        return [];
    }
}
function guardarEvidenciasTestigosLocales(registros) {
    try {
        localStorage.setItem('faca_evidencias_testigos', JSON.stringify(registros));
        return true;
    } catch (error) {
        console.error('[MIRA Testigos] No fue posible guardar las evidencias locales.', error);
        return false;
    }
}
let listaEvidenciasTestigos = leerEvidenciasTestigosLocales();

// IDENTIDAD VISUAL FIJA: modo oscuro y español como idioma único.
// Se conservan las funciones de compatibilidad para los módulos existentes.
let currentTheme = 'dark';
let currentLang = 'es';

function aplicarTema() {
    currentTheme = 'dark';
    document.documentElement.setAttribute('data-theme', 'dark');
    document.documentElement.lang = 'es';
    document.body.classList.remove('theme-light');
    document.body.classList.add('theme-dark');
    try { localStorage.setItem('mira_theme', 'dark'); localStorage.setItem('mira_lang', 'es'); } catch (_) {}
}
function aplicarIdioma() {
    currentLang = 'es';
    document.documentElement.lang = 'es';
    try { localStorage.setItem('mira_lang', 'es'); } catch (_) {}
}

document.addEventListener('DOMContentLoaded', () => {
    aplicarTema();
    aplicarIdioma();
});

function normalizarTexto(str) {
    return (str || '')
        .toString()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toUpperCase();
}

function coincidePuesto(v, puesto) {
    if (!v || !puesto) return false;
    const vPuesto = normalizarTexto(v['PUESTO DE VOTACION']);
    const vOrig = normalizarTexto(v['PuestoOriginal']);
    const pMatch = normalizarTexto(puesto.matchName);
    const pNom = normalizarTexto(puesto.nombre);

    return (vPuesto && (vPuesto === pMatch || vPuesto === pNom)) ||
           (vOrig && (vOrig === pMatch || vOrig === pNom));
}

const listaPuestosVotacion = [
    {
        "id": "z1-p1",
        "zona": 1,
        "numero": 1,
        "nombre": "COLEGIO DEPTAL CARTAGENITA",
        "matchName": "COLEGIO DEPTAL CARTAGENITA",
        "direccion": "TV. 2 SUR NO 1A - 105",
        "lat": 4.78466695167,
        "lon": -74.3352500086
    },
    {
        "id": "z1-p2",
        "zona": 1,
        "numero": 2,
        "nombre": "COLEGIO MANABLANCA",
        "matchName": "COLEGIO MANABLANCA",
        "direccion": "SECTOR 2 MANABLANCA",
        "lat": 4.79798086691,
        "lon": -74.34513239511
    },
    {
        "id": "z1-p3",
        "zona": 1,
        "numero": 3,
        "nombre": "COLEGIO JOHN F. KENNEDY",
        "matchName": "COLEGIO JOHN F. KENNEDY",
        "direccion": "KR 2 ESTE NO 1-70",
        "lat": 4.80497,
        "lon": -74.352733
    },
    {
        "id": "z1-p4",
        "zona": 1,
        "numero": 4,
        "nombre": "CENTRO DE DESARROLLO SOCIAL",
        "matchName": "CENTRO DE DESARROLLO SOCIAL",
        "direccion": "KR 2 CL 1 EQ",
        "lat": 4.805636,
        "lon": -74.350336
    },
    {
        "id": "z1-p5",
        "zona": 1,
        "numero": 5,
        "nombre": "COLEGIO SAN AGUSTIN",
        "matchName": "COLEGIO SAN AGUSTIN",
        "direccion": "KR 4 # 1 - 87",
        "lat": 4.80811001596,
        "lon": -74.35056916931
    },
    {
        "id": "z1-p6",
        "zona": 1,
        "numero": 6,
        "nombre": "COLEGIO SILVERIA ESPINOSA",
        "matchName": "COLEGIO SILVERIA ESPINOSA",
        "direccion": "CL 18B NO 4 - 21",
        "lat": 4.82104786836,
        "lon": -74.3632226211
    },
    {
        "id": "z1-p7",
        "zona": 1,
        "numero": 7,
        "nombre": "EL PORTAL DE TUS SUEÑOS",
        "matchName": "EL PORTAL DE TUS SUEÃ‘OS",
        "direccion": "CALLE 21C  # 1 -25  SUR",
        "lat": 4.79013455238,
        "lon": -74.33662258842
    },
    {
        "id": "z1-p8",
        "zona": 1,
        "numero": 8,
        "nombre": "COLEGIO JOHN F KENNEDY SD SAN CRISTOBAL",
        "matchName": "COLEGIO JOHN F KENNEDY SD SAN CRISTOBAL",
        "direccion": "Carrera 1 a sur Numero 10 a 04",
        "lat": 4.81223,
        "lon": -74.36004
    },
    {
        "id": "z1-p9",
        "zona": 1,
        "numero": 9,
        "nombre": "COL. MANUELA AYALA DE GAITAN SD MOLINOS",
        "matchName": "COL. MANUELA AYALA DE GAITAN SD MOLINOS",
        "direccion": "Carrera 4 Numero 14 40",
        "lat": 4.817533,
        "lon": -74.360466
    },
    {
        "id": "z1-p10",
        "zona": 1,
        "numero": 10,
        "nombre": "COLEGIO CARTAGENITA SEDE PRIMARIA",
        "matchName": "COLEGIO CARTAGENITA SEDE PRIMARIA",
        "direccion": "TRANSVERSAL 3 SUR NUMERO 3 A SUR  15",
        "lat": 4.78499786736,
        "lon": -74.33523726814
    },
    {
        "id": "z2-p1",
        "zona": 2,
        "numero": 1,
        "nombre": "INSTITUTO  TECNICO  INDUSTRIAL",
        "matchName": "INSTITUTO  TECNICO  INDUSTRIAL",
        "direccion": "KR 5 # 9 - 45",
        "lat": 4.814387,
        "lon": -74.355527
    },
    {
        "id": "z2-p2",
        "zona": 2,
        "numero": 2,
        "nombre": "ESCUELA RAFAEL POMBO",
        "matchName": "ESCUELA RAFAEL POMBO",
        "direccion": "CARRERA 3 No. 8 - 134",
        "lat": 4.81299479548,
        "lon": -74.35688413625
    },
    {
        "id": "z2-p3",
        "zona": 2,
        "numero": 3,
        "nombre": "COLEGIO MANUELA AYALA DE GAITAN",
        "matchName": "COLEGIO MANUELA AYALA DE GAITAN",
        "direccion": "KR 10 CL 15 ESQ",
        "lat": 4.823145,
        "lon": -74.356602
    },
    {
        "id": "z2-p4",
        "zona": 2,
        "numero": 4,
        "nombre": "COLEGIO SANTA RITA",
        "matchName": "COLEGIO SANTA RITA",
        "direccion": "KR 10 # 9 - 50",
        "lat": 4.81801483559,
        "lon": -74.35279835582
    },
    {
        "id": "z2-p5",
        "zona": 2,
        "numero": 5,
        "nombre": "COLISEO CUBIERTO",
        "matchName": "COLISEO CUBIERTO",
        "direccion": "CL 5 NO 7 - 18",
        "lat": 4.813547,
        "lon": -74.350511
    },
    {
        "id": "z2-p6",
        "zona": 2,
        "numero": 6,
        "nombre": "INDUSTRIAL SEDE TALLERES",
        "matchName": "INDUSTRIAL SEDE TALLERES",
        "direccion": "PIEDRAS DEL TUNJO SECTOR 19 SECTOR 800",
        "lat": 4.814075,
        "lon": -74.346833
    },
    {
        "id": "z2-p7",
        "zona": 2,
        "numero": 7,
        "nombre": "CTRO EDU LA CONCEPCION",
        "matchName": "CTRO EDU LA CONCEPCION",
        "direccion": "CARRERA 14 CALLE 13 ESQ",
        "lat": 4.8224014542900004,
        "lon": -74.35312558895
    },
    {
        "id": "z2-p8",
        "zona": 2,
        "numero": 8,
        "nombre": "UNIVERSIDAD CUNDINAMARCA",
        "matchName": "UNIVERSIDAD CUNDINAMARCA",
        "direccion": "CALLE 15 Numero 17  44",
        "lat": 4.82874285081,
        "lon": -74.35482494974
    },
    {
        "id": "z2-p9",
        "zona": 2,
        "numero": 9,
        "nombre": "COLEGIO ARBOLEDA SEDE ARBOLEDA",
        "matchName": "COLEGIO ARBOLEDA SEDE ARBOLEDA",
        "direccion": "Carrera 7 a Numero 3  22 este",
        "lat": 4.80782633626,
        "lon": -74.34425136442
    },
    {
        "id": "z90-p1",
        "zona": 90,
        "numero": 1,
        "nombre": "COLEGIO ARBOLEDA S  JUAN PABLO II",
        "matchName": "COLEGIO ARBOLEDA S  JUAN PABLO II",
        "direccion": "DIAGONAL 5 ESTE No. 9 - 16",
        "lat": 4.80881608931,
        "lon": -74.34151773743
    },
    {
        "id": "z98-p1",
        "zona": 98,
        "numero": 1,
        "nombre": "CTRO RECLUSION POLICIA NAL",
        "matchName": "CTRO RECLUSION POLICIA NAL",
        "direccion": "VEREDA SANTA MARTA",
        "lat": 4.79565225723,
        "lon": -74.32664813303
    },
    {
        "id": "z99-p1",
        "zona": 99,
        "numero": 1,
        "nombre": "COLEGIO JUAN XXIII",
        "matchName": "COLEGIO JUAN XXIII",
        "direccion": "VEREDA EL PRADO - KM 4 VIA FACATATIVA EL ROSAL",
        "lat": 4.80977764819,
        "lon": -74.32366982102
    },
    {
        "id": "z99-p2",
        "zona": 99,
        "numero": 2,
        "nombre": "ESCUELA ANTIGUA MANCILLA",
        "matchName": "ESCUELA ANTIGUA MANCILLA",
        "direccion": "VEREDA MANCILLAÂ - KM 3 VIA ECOPETROL",
        "lat": 4.85001761466,
        "lon": -74.34636793099
    }
];

// NAVEGACIÓN DESDE LA LANDING
document.getElementById('btnSelectTestigo')?.addEventListener('click', function(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
});

// ACCESO ADMINISTRADOR DESDE EL BOTÓN SUPERIOR (se conserva la autenticación existente)
const adminCardContainer = document.getElementById('adminCardContainer');
const adminDefaultView = document.getElementById('adminCardDefaultView');
const adminLoginFormInline = document.getElementById('adminLoginFormInline');
const cancelAdminBtn = document.getElementById('cancelAdminInlineBtn');
const landingLoginBtn = document.getElementById('landingLoginBtn');
const adminLoginBackdrop = document.getElementById('adminLoginBackdrop');

// Los elementos fixed no deben permanecer dentro de la cuadrícula/hero:
// algunos navegadores convierten ese ancestro en bloque contenedor y recortan
// el desenfoque a un rectángulo. Se elevan al body para cubrir el viewport real.
if (adminLoginBackdrop && adminLoginBackdrop.parentElement !== document.body) {
    document.body.appendChild(adminLoginBackdrop);
}
if (adminCardContainer && adminCardContainer.parentElement !== document.body) {
    document.body.appendChild(adminCardContainer);
}

function abrirLoginAdmin() {
    if (adminCardContainer.classList.contains('is-open')) {
        cerrarLoginAdmin();
        return;
    }
    // Registrar intención antes de que Neon restaure o emita eventos de sesión.
    // Evita que una restauración anónima cancele el acceso iniciado desde iPhone.
    if (window.matchMedia('(max-width: 600px)').matches) window.MIRA_MOBILE_LOGIN_REQUESTED = true;
    // El acceso se presenta como una vista modal centrada que cubre toda la pantalla.
    adminCardContainer.style.display = '';
    adminLoginBackdrop.style.display = '';
    adminCardContainer.classList.remove('hidden');
    adminLoginBackdrop.classList.remove('hidden');
    adminLoginBackdrop.setAttribute('aria-hidden', 'false');
    document.body.classList.add('admin-login-active');
    adminLoginFormInline.classList.remove('hidden');
    if (adminDefaultView) adminDefaultView.classList.add('hidden');
    const loginError = document.getElementById('loginError');
    if (loginError) { loginError.textContent = ''; loginError.style.display = 'none'; }
    requestAnimationFrame(() => adminCardContainer.classList.add('is-open'));
    setTimeout(() => document.getElementById('username').focus(), 220);
}
function cerrarLoginAdmin() {
    adminCardContainer.classList.remove('is-open');
    adminLoginBackdrop.classList.add('hidden');
    adminLoginBackdrop.setAttribute('aria-hidden', 'true');
    adminLoginBackdrop.style.display = 'none';
    document.body.classList.remove('admin-login-active');
    adminCardContainer.style.display = 'none';
    adminCardContainer.classList.add('hidden');
    adminLoginFormInline.classList.remove('hidden');
    if (adminDefaultView) adminDefaultView.classList.add('hidden');
    syncMiraQuickModules();
}
landingLoginBtn.addEventListener('click', abrirLoginAdmin);
cancelAdminBtn.addEventListener('click', function(e) { e.preventDefault(); e.stopPropagation(); cerrarLoginAdmin(); });
adminLoginBackdrop.addEventListener('click', cerrarLoginAdmin);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && adminCardContainer.classList.contains('is-open')) cerrarLoginAdmin(); });

// RECUPERACIÓN DE CONTRASEÑA — interfaz visual únicamente.
// La validación real y el cambio de credenciales requieren conectar el proveedor de autenticación.
(function configurarInterfazRecuperacion() {
    const loginView = document.getElementById('adminLoginFormInline');
    const recoveryView = document.getElementById('passwordRecoveryView');
    const forgotBtn = document.getElementById('forgotPasswordBtn');
    const closeRecoveryBtn = document.getElementById('closePasswordRecoveryBtn');
    const backBtn = document.getElementById('backToLoginBtn');
    const continueBtn = document.getElementById('recoveryContinueBtn');
    const notice = document.getElementById('recoveryActionNotice');

    function showLogin() {
        if (!loginView || !recoveryView) return;
        recoveryView.classList.add('hidden');
        loginView.classList.remove('hidden');
        if (notice) { notice.classList.add('hidden'); notice.textContent = ''; }
    }

    function showRecovery() {
        if (!loginView || !recoveryView) return;
        loginView.classList.add('hidden');
        recoveryView.classList.remove('hidden');
        if (notice) { notice.classList.add('hidden'); notice.textContent = ''; }
        const nameField = document.getElementById('recoveryFullName');
        if (nameField) nameField.focus();
    }

    if (forgotBtn) forgotBtn.addEventListener('click', showRecovery);
    if (closeRecoveryBtn) closeRecoveryBtn.addEventListener('click', showLogin);
    if (backBtn) backBtn.addEventListener('click', showLogin);

    if (continueBtn) continueBtn.addEventListener('click', () => {
        const name = document.getElementById('recoveryFullName')?.value.trim() || '';
        const email = document.getElementById('recoveryEmail')?.value.trim() || '';
        const password = document.getElementById('recoveryNewPassword')?.value || '';
        const confirmation = document.getElementById('recoveryConfirmPassword')?.value || '';
        const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

        let message = '';
        if (!name || !email || !password || !confirmation) {
            message = 'Completa todos los campos para continuar.';
        } else if (!emailValid) {
            message = 'Escribe un correo electrónico válido.';
        } else if (password.length < 8) {
            message = 'La nueva contraseña debe tener al menos 8 caracteres.';
        } else if (password !== confirmation) {
            message = 'Las contraseñas no coinciden.';
        } else {
            message = 'La interfaz está lista. El cambio de contraseña aún no está conectado al servicio de autenticación, por lo que tus credenciales actuales no se han modificado.';
        }

        if (notice) {
            notice.textContent = message;
            notice.classList.remove('hidden');
        }
    });
})();

// MÓDULO ACTIVIDADES — registro compacto, vista en vivo y archivo tipo Drive.
const activitiesPlaceholder = document.getElementById('activitiesPlaceholder');
const ACTIVITY_STORE_KEY = 'mira_territorio_activities_v1';
let activitiesState = {activities:[],people:[],attendances:[],currentActivityId:null};
let editingParticipantId = null;
let editingPersonId = null;
let detailActivityId = null;
let returnToRecentAfterEdit = false;
let activitiesBackendReady = false;
let activitiesLoading = false;
let activitiesLastLoadedAt = 0;
const ACTIVITIES_CACHE_TTL_MS = 30000;
let activitiesLoadWarning = '';
let activityPermissions = new Set();
function isPrimaryMiraAdmin(){
  const user=window.MIRA_CURRENT_USER;
  return user?.role==="admin" && user?.authUserId==="beef5bf3-82a8-4c35-a12c-17771be59da1";
}
function effectiveActivityPermissions(rows){
  const role=window.MIRA_CURRENT_USER?.role;
  const actions=role==="operator"
    ?["view","create","edit","export","annul"]
    :role==="viewer"?["view"]:[];
  return new Set((rows||[])
    .filter(p=>p.module_key==="actividades"&&p.allowed===true&&actions.includes(p.action_key))
    .map(p=>p.action_key));
}
function canManageActivities(action){
  if(isPrimaryMiraAdmin()) return ["view","create","edit","delete","export","manage","annul"].includes(action);
  return activityPermissions.has(action);
}
async function loadActivitiesFromNeon({force=false}={}){
  if(!force && activitiesBackendReady && Date.now()-activitiesLastLoadedAt<ACTIVITIES_CACHE_TTL_MS) return;
  if(activitiesLoading){
    await new Promise(resolve=>{
      const waitForCurrentLoad=()=>activitiesLoading?window.setTimeout(waitForCurrentLoad,40):resolve();
      waitForCurrentLoad();
    });
    return;
  }
  activitiesLoading=true;activitiesLoadWarning='';
  try{
    if(!window.MIRA_DATA)throw new Error('El cliente de Neon todavía no está disponible.');
    if(isPrimaryMiraAdmin())activityPermissions=new Set(["view","create","edit","delete","export","manage","annul"]);
    else activityPermissions=effectiveActivityPermissions(await window.MIRA_DATA.listMyModulePermissions());
    if(!activityPermissions.has("view"))throw new Error("No tienes permiso de Consulta en Actividades.");
    const loadAllPages=async fetchPage=>{
      const pageSize=100,all=[];
      for(let offset=0;offset<100000;offset+=pageSize){
        const page=await fetchPage({limit:pageSize,offset});
        if(!Array.isArray(page))throw new Error("Neon devolvió una respuesta de paginación inválida.");
        all.push(...page);if(page.length<pageSize)return all;
      }
      throw new Error("Se alcanzó el límite de seguridad de paginación. Solicita revisión.");
    };
    // Recuperar asistencias y fichas en una sola consulta SQL con JOIN.
    // Evita que dos consultas independientes de Neon Data API dejen personas sin asociar.
    const [activityResult,attendanceDetailResult]=await Promise.allSettled([
      loadAllPages(({limit,offset})=>window.MIRA_DATA.listActivities({limit,offset})),
      loadAllPages(({limit,offset})=>window.MIRA_DATA.listActivityAttendanceDetails({limit,offset}))
    ]);
    if(activityResult.status==='rejected')throw activityResult.reason;
    if(attendanceDetailResult.status==='rejected')throw attendanceDetailResult.reason;
    const activityRows=activityResult.value||[];
    const attendanceDetailRows=attendanceDetailResult.value||[];
    const warnings=[];
    const peopleById=new Map();
    for(const row of attendanceDetailRows){
      if(!row.person_id||peopleById.has(String(row.person_id)))continue;
      const parsed=splitLegacyPersonName(row.nombres,row.apellidos);
      peopleById.set(String(row.person_id),{
        id:String(row.person_id),cedula:row.cedula||'',
        names:parsed.names,surnames:parsed.surnames,phone:row.telefono||'',
        infoMira:row.info_mira===true?'si':row.info_mira===false?'no':'',
        hasApp:row.tiene_app_infomira===true?'si':row.tiene_app_infomira===false?'no':'',
        type:row.tipo_participacion||''
      });
    }
    const joinedMissing=attendanceDetailRows.filter(row=>!row.person_id||!String(row.nombres||'').trim()||!String(row.cedula||'').trim()).length;
    if(joinedMissing)warnings.push(joinedMissing+' asistencias tienen una ficha vinculada sin nombre disponible; se conservó el registro para revisión.');
    activitiesLoadWarning=warnings.join(' · ');
    activitiesState.people=[...peopleById.values()];
    activitiesState.activities=activityRows.map(a=>({
      id:a.id,name:a.nombre,date:a.fecha,place:a.lugar||'',
      status:["activa","active","en_curso"].includes(String(a.estado||"").toLowerCase())?"active":
        ["finalizada","finished","cerrada"].includes(String(a.estado||"").toLowerCase())?"finished":
        String(a.estado||"").toLowerCase()==="cancelada"?"cancelada":a.estado,
      createdAt:a.created_at
    }));
    activitiesState.attendances=attendanceDetailRows.map(row=>({
      id:row.attendance_id,personId:row.person_id?String(row.person_id):null,
      activityId:row.activity_id,createdAt:row.fecha_registro,
      status:row.attendance_status||'activa',reason:row.cancellation_reason||''
    }));
    const active=activitiesState.activities.find(a=>a.status==='active');
    activitiesState.currentActivityId=active?.id||activitiesState.activities[0]?.id||null;
    activitiesBackendReady=true;activitiesLastLoadedAt=Date.now();renderActivities();
    console.info('[MIRA] Archivo de Actividades sincronizado:',{
      personas:activitiesState.people.length,actividades:activitiesState.activities.length,
      asistencias:activitiesState.attendances.length,advertencias:warnings
    });
  }catch(error){
    activitiesBackendReady=false;
    console.error('[MIRA] Error cargando el archivo de Actividades desde Neon:',error);
    const folders=document.getElementById('activitiesFolders');
    if(folders){
      folders.innerHTML='<div class="activity-empty-drive"><h3>No fue posible consultar las actividades</h3><p>'+escapeActivityHtml((window.miraAuthMessage?window.miraAuthMessage(error,error.message):error.message)||'Verifica tu sesión, conexión y permisos.')+'</p><p class="activity-diag">Dirección desde la que abres la plataforma: <strong>'+escapeActivityHtml(location.origin)+'</strong>. Debe ser <strong>https://jdgarzoncam-bit.github.io</strong>; si es otra, la conexión con Neon Auth rechaza el acceso.'+'</p><button type="button" class="territory-retry-button" id="retryActivitiesLoad">Reintentar consulta</button></div>';
      document.getElementById('retryActivitiesLoad')?.addEventListener('click',()=>loadActivitiesFromNeon({force:true}));
    }
  }finally{activitiesLoading=false;}
}
window.addEventListener('mira:authenticated',loadActivitiesFromNeon);
function normActivityText(v){return (v||'').toString().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');}
function normalizeCedula(v){return (v||'').replace(/\D/g,'');}
function splitLegacyPersonName(nombres,apellidos){
  const full=String(nombres||'').trim();
  const surnames=String(apellidos||'').trim();
  if(surnames) return {names:full,surnames};
  // Los registros históricos pueden guardar el nombre completo en `nombres`.
  // No inferir apellidos por posición: conservar el texto original evita inventar
  // una división incorrecta en nombres compuestos o apellidos múltiples.
  return {names:full,surnames:''};
}
function escapeActivityHtml(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function currentActivity(){return activitiesState.activities.find(a=>a.id===activitiesState.currentActivityId&&a.status==='active')||null;}
let activitiesReturnContext = 'landing';
async function openActivities(view='registration'){
  if(!isPrimaryMiraAdmin()){
    try{
      const rows=await window.MIRA_DATA.listMyModulePermissions();
      activityPermissions=effectiveActivityPermissions(rows);
    }catch(error){activityPermissions=new Set();alert("No fue posible validar tus permisos de Actividades. El acceso permanece bloqueado.");return;}
  }
  if(!activityPermissions.has("view")&&!isPrimaryMiraAdmin()){alert("No tienes permiso de Consulta en Actividades.");return;}
  // Refrescar desde Neon en cada apertura para recuperar carpetas e historial recientes.
  await loadActivitiesFromNeon();
  if(!activitiesBackendReady){alert("No se pudo abrir Actividades. Verifica tu sesión, conexión y permisos.");return;}
  activitiesReturnContext=(document.getElementById('landing-hero-overlay').style.display==='none')?'platform':'landing';
  activitiesPlaceholder.classList.remove('hidden');
  document.getElementById('landing-hero-overlay').style.display='none';
  document.getElementById('landingHeaderControls').style.display='none';
  renderActivities();showActivityView(view);
}
function closeActivities(){activitiesPlaceholder.classList.add('hidden');if(activitiesReturnContext==='platform'){document.getElementById('landing-hero-overlay').style.display='none';document.getElementById('landingHeaderControls').style.display='none';}else{document.getElementById('landing-hero-overlay').style.display='flex';document.getElementById('landingHeaderControls').style.display='flex';}}
window.MIRA_CLOSE_ACTIVITIES=closeActivities;
window.MIRA_OPEN_ACTIVITIES=openActivities;
function showActivityView(view){const target={registration:'activityRegistrationView',recent:'activityRecentPanel',all:'activityAllView',detail:'activityDetailView'}[view]||'activityRegistrationView';['activityRegistrationView','activityRecentPanel','activityAllView','activityDetailView'].forEach(id=>document.getElementById(id).classList.toggle('hidden',id!==target));document.getElementById('activityScreenSubtitle').textContent=({registration:'Registro de participación territorial.',recent:'Consulta en vivo y rectificación de registros.',all:'Archivo de actividades y sus hojas de cálculo.',detail:'Registros guardados en esta actividad.'})[view]||'Registro de participación territorial.';document.querySelectorAll('.activity-mobile-tab').forEach(tab=>tab.classList.toggle('is-active',tab.dataset.activityView===(view==='detail'?'all':view)));}
document.getElementById('btnSelectActividades')?.addEventListener('click',()=>openActivities('registration'));
document.getElementById('btnSelectActividades')?.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openActivities('registration');}});
document.getElementById('closeActivitiesPlaceholder').addEventListener('click',closeActivities);document.getElementById('returnFromActivities').addEventListener('click',closeActivities);

document.querySelectorAll('.activity-mobile-tab').forEach(tab=>tab.addEventListener('click',()=>{const view=tab.dataset.activityView;if(view==='registration')document.getElementById('newActivityForm')?.classList.add('hidden');showActivityView(view);if(view==='recent'||view==='all')renderActivities();}));
document.getElementById('sideAllActivitiesBtn').addEventListener('click',()=>openActivities('all'));
document.getElementById('sideOpenActivityModuleBtn').addEventListener('click',()=>{openActivities('registration');showNewActivity();});

// Base de datos general: paneles independientes con permisos granulares.
function initDatabaseExplorer(){
 const root=document.getElementById("databaseExplorer"),workspace=document.getElementById("databaseWorkspace");
 if(!root||!workspace)return;
 // Portal inmediato: evita que el panel herede recortes, scroll o stacking contexts del menú lateral.
 if(workspace.parentElement!==document.body)document.body.appendChild(workspace);
 const title=document.getElementById("databaseWorkspaceTitle"),description=document.getElementById("databaseWorkspaceDescription"),content=document.getElementById("databaseWorkspaceContent"),notice=document.getElementById("databaseExplorerNotice");
 // El panel debe vivir directamente en body para no heredar overflow/transform del dropdown.
 if(workspace.parentElement!==document.body)document.body.appendChild(workspace);
 let permissions=new Set(),datasets=[],activeView="";
 const admin=()=>isPrimaryMiraAdmin();
 const allowed=(module,action="view")=>admin()||permissions.has(module+"::"+action);
 const esc=value=>escapeActivityHtml(value===null||value===undefined?"—":typeof value==="object"?JSON.stringify(value):String(value));
 const say=(message,error=false)=>{
  const text=String(message||"");
  if(text.startsWith("Exportación bloqueada\n")){
    const body=text.slice("Exportación bloqueada\n".length);
    notice.innerHTML='<strong>Exportación bloqueada</strong><div>'+esc(body)+'</div>';
    notice.style.display="grid";notice.style.gap="4px";
  }else{
    notice.textContent=text;notice.style.display="";notice.style.gap="";
  }
  notice.style.color=error?"#ff8b8b":"var(--text-muted)";
 };
 async function waitForMiraData(timeoutMs=15000){
  const ready=()=>window.MIRA_DATA&&typeof window.MIRA_DATA.getExplorerDatasets==="function";
  if(ready())return window.MIRA_DATA;
  await new Promise((resolve,reject)=>{
   let settled=false;
   const cleanup=()=>{window.removeEventListener("mira:data-ready",onReady);clearTimeout(timer);};
   const onReady=()=>{if(!settled&&ready()){settled=true;cleanup();resolve();}};
   const timer=setTimeout(()=>{if(!settled){settled=true;cleanup();reject(new Error("El cliente de datos no terminó de inicializar. Recarga la página y verifica que mira-data.js cargue correctamente."));}},timeoutMs);
   window.addEventListener("mira:data-ready",onReady);
   // Cubre el caso en que el módulo termina de cargar entre la primera comprobación y el listener.
   onReady();
  });
  return window.MIRA_DATA;
 }
 async function refreshPermissions(){
  const data=await waitForMiraData();
  if(!admin()&&typeof data.listMyModulePermissions!=="function")throw new Error("La versión del cliente de permisos no está disponible. Actualiza la aplicación y vuelve a ingresar.");
  if(typeof data.getExplorerDatasets!=="function")throw new Error("No está disponible el catálogo autorizado de conjuntos de datos.");
  const rows=admin()?[]:await data.listMyModulePermissions();
  const role=window.MIRA_CURRENT_USER?.role;
  const roleActions=role==="operator"
    ?["view","create","edit","export","annul"]
    :role==="viewer"?["view"]:[];
  permissions=new Set((rows||[])
    .filter(p=>p.allowed===true&&roleActions.includes(p.action_key))
    .map(p=>p.module_key+"::"+p.action_key));
  datasets=data.getExplorerDatasets().filter(d=>allowed("base_datos_general","view")&&allowed(d.module,"view"));
 }
 async function open(view){
  activeView=view;root.classList.add("hidden");
  // Fijar el espacio de trabajo al viewport real y sacarlo del contenedor lateral.
  if(workspace.parentElement!==document.body)document.body.appendChild(workspace);
  workspace.style.setProperty("position","fixed","important");
  workspace.style.setProperty("inset","0","important");
  workspace.style.setProperty("left","0","important");
  workspace.style.setProperty("top","0","important");
  workspace.style.setProperty("width","100vw","important");
  workspace.style.setProperty("height","100vh","important");
  workspace.style.setProperty("height","100dvh","important");
  workspace.style.setProperty("max-width","none","important");
  workspace.style.setProperty("max-height","none","important");
  workspace.style.setProperty("z-index","2147483000","important");
  workspace.style.setProperty("overflow-y","auto","important");
  workspace.classList.remove("hidden");
  workspace.setAttribute("aria-hidden","false");
  document.body.classList.add("database-workspace-open");
  const configs={
   incorporate:["Incorporar persona","Formulario de incorporación de una ficha completa en la base general."],
   pending:["Datos pendientes","Personas marcadas con información pendiente de completar."],
   history:["Historial de cambios","Trazabilidad disponible de cambios registrados por la plataforma."],
   all:["Todos los registros","Explorador de los conjuntos de datos autorizados para tu cuenta."]
  };
  title.textContent=configs[view][0];description.textContent=configs[view][1];content.innerHTML='<p class="admin-permissions-loading">Consultando permisos…</p>';
  try{await refreshPermissions();await render(view);}
  catch(error){content.innerHTML='<p class="admin-permissions-error">'+esc(error.message||"No fue posible abrir este espacio.")+'</p>';}
 }
 function back(){workspace.classList.add("hidden");workspace.setAttribute("aria-hidden","true");document.body.classList.remove("database-workspace-open");root.classList.remove("hidden");activeView="";}
 async function render(view){
  if(!allowed("base_datos_general","view"))throw new Error("No tienes permiso para consultar Base de datos general.");
  if(view==="incorporate")return renderIncorporate();
  if(view==="pending")return renderPending();
  if(view==="history")return renderHistory();
  if(view==="all")return renderAll();
 }
 function renderIncorporate(){
  if(!allowed("personas","create"))throw new Error("No tienes permiso para incorporar personas en el módulo Personas.");
  const fields=[["cedula","Cédula","text",true],["nombres","Nombres","text",true],["apellidos","Apellidos","text",true],["telefono","Teléfono","tel",false],["correo","Correo electrónico","email",false],["barrio","Barrio","text",false],["puesto_votacion","Puesto de votación","text",false],["mesa_votacion","Mesa","text",false],["edad","Edad","number",false],["tipo_participacion","Tipo de participación","text",false],["info_mira","Inscrito a InfoMIRA","boolean",true],["tiene_app_infomira","Tiene la App InfoMIRA","boolean",true],["observaciones","Observaciones","text",false]];
  content.innerHTML='<form id="databasePersonForm"><div class="activity-form-grid">'+fields.map(([key,label,type,required])=>'<label>'+label+(type==='boolean'?'<select name="'+key+'" '+(required?'required':'')+'><option value="">Sin especificar</option><option value="true">Sí</option><option value="false">No</option></select>':'<input name="'+key+'" type="'+type+'" '+(required?'required':'')+'>')+'</label>').join('')+'</div><div class="activity-actions"><button class="login-btn" type="submit">Guardar persona</button><button class="activity-secondary-btn" type="reset">Limpiar</button></div><p id="databasePersonNotice" class="activity-local-warning" role="status"></p></form>';
  document.getElementById("databasePersonForm").addEventListener("submit",async event=>{
   event.preventDefault();const form=event.currentTarget,button=form.querySelector('[type="submit"]'),payload=Object.fromEntries(new FormData(form).entries());
   ["edad"].forEach(k=>{if(payload[k]==="")delete payload[k];else payload[k]=Number(payload[k]);});
   ["info_mira","tiene_app_infomira"].forEach(k=>{if(payload[k]==="")delete payload[k];else payload[k]=payload[k]==="true";});
   ["telefono","correo","barrio","puesto_votacion","mesa_votacion","tipo_participacion","info_mira","tiene_app_infomira","observaciones"].forEach(k=>{if(!payload[k])delete payload[k];});
   button.disabled=true;
   try{await window.MIRA_DATA.createPerson({...payload,activo:true,datos_pendientes:false,fuente_registro:"base_datos_general"});form.reset();document.getElementById("databasePersonNotice").textContent="Persona incorporada correctamente."; }
   catch(error){document.getElementById("databasePersonNotice").textContent=error.message||"No fue posible guardar la persona.";}
   finally{button.disabled=false;}
  });
 }
 async function renderPending(){
  if(!allowed("personas","view"))throw new Error("No tienes permiso de consulta en Personas.");
  let page=0,hasMore=false,pendingRows=[],requestVersion=0;
  content.innerHTML='<div class="activity-toolbar"><div><h3>Fichas por completar</h3><p id="databasePendingMeta">Consultando registros pendientes…</p></div></div><div id="databasePendingState" class="mira-label" role="status">Cargando fichas pendientes…</div><div class="activity-table-wrap"><table class="activity-table"><thead><tr><th>Persona</th><th>Cédula</th><th>Barrio</th><th>Acción</th></tr></thead><tbody></tbody></table></div><div class="activity-actions"><button id="databasePendingPrev" class="activity-secondary-btn" type="button">← Anterior</button><span id="databasePendingPage">Página 1</span><button id="databasePendingNext" class="activity-secondary-btn" type="button">Siguiente →</button></div><div id="databasePendingEditor"></div>';
  const body=content.querySelector("tbody"),meta=document.getElementById("databasePendingMeta"),state=document.getElementById("databasePendingState");
  const load=async()=>{
    const version=++requestVersion;state.textContent="Consultando fichas pendientes…";state.classList.remove("hidden");body.innerHTML='<tr><td colspan="4">Cargando…</td></tr>';
    try{
      const rows=await window.MIRA_DATA.listPendingPeople({limit:26,offset:page*25});
      if(version!==requestVersion)return;if(!Array.isArray(rows))throw new Error("Neon devolvió una respuesta de consulta inválida.");
      pendingRows=rows.slice(0,25);hasMore=rows.length>25;
      body.innerHTML=pendingRows.length?pendingRows.map(p=>'<tr><td>'+esc((p.nombres||"")+" "+(p.apellidos||""))+'</td><td>'+esc(p.cedula)+'</td><td>'+esc(p.barrio)+'</td><td><button type="button" class="activity-secondary-btn" data-pending-edit="'+esc(p.id)+'">Completar ficha</button></td></tr>').join(""):'<tr><td colspan="4">No hay fichas marcadas con datos pendientes.</td></tr>';
      state.classList.add("hidden");meta.textContent=pendingRows.length+" fichas en esta página"+(hasMore?" · Hay más resultados":" · Fin de resultados");
      document.getElementById("databasePendingPage").textContent="Página "+(page+1);document.getElementById("databasePendingPrev").disabled=page===0;document.getElementById("databasePendingNext").disabled=!hasMore;
      content.querySelectorAll("[data-pending-edit]").forEach(button=>button.addEventListener("click",()=>editPending(pendingRows.find(p=>p.id===button.dataset.pendingEdit))));
    }catch(error){if(version!==requestVersion)return;body.innerHTML='<tr><td colspan="4">No fue posible consultar las fichas pendientes.</td></tr>';state.textContent=error.message||"Error al consultar fichas pendientes.";state.classList.remove("hidden");meta.textContent="Consulta no disponible";throw error;}
  };
  document.getElementById("databasePendingPrev").addEventListener("click",()=>{if(page>0){page--;load().catch(()=>{});}});
  document.getElementById("databasePendingNext").addEventListener("click",()=>{if(hasMore){page++;load().catch(()=>{});}});
  await load();
}
function editPending(person){
  if(!allowed("personas","edit")){alert("No tienes permiso para editar fichas de Personas.");return;}
  const editor=document.getElementById("databasePendingEditor");
  const fields=["cedula","nombres","apellidos","telefono","correo","barrio","puesto_votacion","mesa_votacion","edad","tipo_participacion","info_mira","tiene_app_infomira","observaciones"];
  const booleanFields=new Set(["info_mira","tiene_app_infomira"]);
  const fieldLabel={info_mira:"Inscrito a InfoMIRA",tiene_app_infomira:"Tiene la App InfoMIRA"};
  editor.innerHTML='<form id="databasePendingForm" class="activity-panel"><h3>Completar ficha: '+esc(person.nombres+" "+person.apellidos)+'</h3><div class="activity-form-grid">'+fields.map(k=>'<label>'+(fieldLabel[k]||k.replaceAll("_"," "))+(booleanFields.has(k)?'<select name="'+k+'"><option value="">Sin especificar</option><option value="true" '+(person[k]===true?'selected':'')+'>Sí</option><option value="false" '+(person[k]===false?'selected':'')+'>No</option></select>':'<input name="'+k+'" value="'+esc(person[k]??"")+'">')+'</label>').join("")+'</div><div class="activity-actions"><button class="login-btn" type="submit">Guardar cambios</button></div><p id="databasePendingNotice" class="activity-local-warning"></p></form>';
  editor.scrollIntoView({behavior:"smooth",block:"start"});
  editor.querySelector("form").addEventListener("submit",async event=>{event.preventDefault();const payload=Object.fromEntries(new FormData(event.currentTarget).entries());if(payload.edad==="")delete payload.edad;else payload.edad=Number(payload.edad);["info_mira","tiene_app_infomira"].forEach(k=>{if(payload[k]==="")delete payload[k];else payload[k]=payload[k]==="true";});try{const stillPending=!String(payload.telefono||"").trim()||!String(payload.barrio||"").trim();await window.MIRA_DATA.updatePerson(person.id,{...payload,datos_pendientes:stillPending});document.getElementById("databasePendingNotice").textContent=stillPending?"Ficha guardada. Sigue pendiente porque falta teléfono o barrio.":"Ficha guardada y completa según los campos de seguimiento.";await renderPending();}catch(error){document.getElementById("databasePendingNotice").textContent=error.message||"No fue posible actualizar la ficha.";}} ,{once:true});
 }
 async function renderHistory(){
  if(!allowed("base_datos_general","view"))throw new Error("No tienes permiso para consultar el historial de Base de datos general.");
  content.innerHTML='<div class="activity-toolbar"><div><h3>Historial de cambios y exportaciones</h3><p>Registro centralizado de operaciones realizadas en los módulos autorizados.</p></div><button id="auditSearchReset" class="activity-secondary-btn" type="button">Limpiar filtros</button></div><div class="activity-form-grid"><label>Módulo<select id="auditModuleFilter"><option value="">Todos los módulos permitidos</option><option value="personas">Personas</option><option value="actividades">Actividades</option><option value="pqrs">PQRS</option><option value="concejal">Concejal</option><option value="infomira">InfoMIRA</option><option value="control_administrativo">Control Administrativo</option></select></label><label>Usuario (ID de cuenta)<input id="auditActorFilter" type="search" placeholder="Filtrar por usuario"></label><label>Operación<select id="auditOperationFilter"><option value="">Todas las operaciones</option><option value="INSERT">Creación</option><option value="UPDATE">Actualización</option><option value="DELETE">Eliminación</option><option value="EXPORT">Exportación</option></select></label><label>Buscar en el historial<input id="auditSearchFilter" type="search" placeholder="Tabla, registro, módulo, detalle o exportación"></label></div><div id="auditResultsMeta" class="mira-label"></div><div class="activity-table-wrap"><table class="activity-table"><thead><tr><th>Módulo</th><th>Tabla</th><th>Registro</th><th>Usuario</th><th>Operación</th><th>Campos / detalle</th><th>Fecha</th></tr></thead><tbody></tbody></table></div><div class="activity-actions"><button id="auditPrev" class="activity-secondary-btn" type="button">← Anterior</button><span id="auditPage">Página 1</span><button id="auditNext" class="activity-secondary-btn" type="button">Siguiente →</button></div><p class="activity-local-warning">La auditoría central registra operaciones desde la activación de esta versión. No reconstruye acciones históricas anteriores.</p>';
  const $id=id=>document.getElementById(id),module=$id("auditModuleFilter"),actor=$id("auditActorFilter"),operation=$id("auditOperationFilter"),search=$id("auditSearchFilter"),body=content.querySelector("tbody");
  let offset=0,hasMore=false,requestVersion=0;
  const load=async()=>{
    const version=++requestVersion;
    body.innerHTML='<tr><td colspan="7">Consultando historial…</td></tr>';
    $id("auditResultsMeta").textContent="Consultando eventos…";
    try{
      const rows=await window.MIRA_DATA.listAuditEvents({moduleKey:module.value,actor:actor.value.trim(),operation:operation.value,search:search.value.trim(),limit:101,offset});
      if(version!==requestVersion)return;
      if(!Array.isArray(rows))throw new Error("Neon devolvió una respuesta de auditoría inválida.");
      const pageRows=rows.slice(0,100);hasMore=rows.length>100;
      const labels={personas:"Personas",actividades:"Actividades",pqrs:"PQRS",concejal:"Concejal",infomira:"InfoMIRA",control_administrativo:"Control Administrativo"};
      const ops={INSERT:"Creación",UPDATE:"Actualización",DELETE:"Eliminación",EXPORT:"Exportación"};
      body.innerHTML=pageRows.length?pageRows.map(x=>{
        const details=x.operation==="EXPORT"?(x.details?.dataset_key||"") +" · "+(x.details?.row_count??0)+" registros · "+(x.details?.search||x.details?.filter_value||"Sin filtros"):(x.changed_fields||[]).join(", ");
        return "<tr><td>"+esc(labels[x.module_key]||x.module_key)+"</td><td>"+esc(x.table_name)+"</td><td>"+esc(x.record_id||"—")+"</td><td>"+esc(x.actor_auth_user_id||"Sistema / operación SQL")+"</td><td>"+esc(ops[x.operation]||x.operation)+"</td><td>"+esc(details||"—")+"</td><td>"+esc(x.created_at?new Date(x.created_at).toLocaleString("es-CO"):"—")+"</td></tr>";
      }).join(""):'<tr><td colspan="7">No se encontraron eventos para estos filtros o no tienes permisos para consultarlos.</td></tr>';
      $id("auditResultsMeta").textContent=pageRows.length+" eventos en esta página";
      $id("auditPage").textContent="Página "+(Math.floor(offset/100)+1);
      $id("auditPrev").disabled=offset===0;$id("auditNext").disabled=!hasMore;
    }catch(error){
      if(version!==requestVersion)return;
      body.innerHTML='<tr><td colspan="7">No fue posible cargar el historial. Comprueba la conexión y vuelve a intentarlo.</td></tr>';
      $id("auditResultsMeta").textContent=error.message||"Error al consultar el historial.";
      $id("auditPrev").disabled=offset===0;$id("auditNext").disabled=true;
      throw error;
    }
  };
  const reset=()=>{offset=0;load().catch(error=>say(error.message||"No fue posible consultar el historial.",true));};
  [module,operation].forEach(el=>el.addEventListener("change",reset));
  [actor,search].forEach(el=>el.addEventListener("keydown",event=>{if(event.key==="Enter")reset();}));
  $id("auditSearchReset").addEventListener("click",()=>{module.value="";actor.value="";operation.value="";search.value="";reset();});
  $id("auditPrev").addEventListener("click",()=>{if(offset>0){offset=Math.max(0,offset-100);load().catch(error=>say(error.message,true));}});
  $id("auditNext").addEventListener("click",()=>{if(hasMore){offset+=100;load().catch(error=>say(error.message,true));}});
  await load();
 }
 async function renderAll(){
  if(!datasets.length)throw new Error("No hay conjuntos de datos de origen autorizados.");
  content.innerHTML='<div class="activity-toolbar"><div><h3>Explorador de información</h3><p>Los resultados se limitan a tus permisos de Base de datos general y del módulo de origen.</p></div><button id="databaseQualityBtn" class="activity-secondary-btn" type="button">Revisar calidad de datos</button><button id="databaseExportBtn" class="login-btn" type="button">⇩ Exportar Excel</button></div><div class="activity-form-grid"><label>Conjunto de datos<select id="databaseAllSet">'+datasets.map(d=>'<option value="'+esc(d.key)+'">'+esc(d.label)+'</option>').join("")+'</select></label><label>Buscar<input id="databaseAllSearch" placeholder="Nombre, documento o término…"></label><label id="databasePersonStatusWrap" hidden>Estado de fichas<select id="databasePersonStatus"><option value="active">Activas</option><option value="inactive">Inactivos</option><option value="all">Todas</option></select></label><label>Campo de filtro<select id="databaseAllField"></select></label><label>Valor exacto<input id="databaseAllValue" placeholder="Valor del filtro"></label><label>Filas por página<select id="databasePageSize"><option value="25">25</option><option value="50">50</option><option value="100">100</option></select></label></div><div id="databaseQualityReport" class="activity-table-wrap" role="region" aria-label="Diagnóstico de calidad de datos" aria-live="polite" tabindex="-1" hidden></div><div id="databaseAllMeta" class="mira-label"></div><div class="activity-table-wrap"><table class="activity-table"><thead></thead><tbody></tbody></table></div><div class="activity-actions"><button id="databaseAllPrev" class="activity-secondary-btn">← Anterior</button><span id="databaseAllPage">Página 1</span><button id="databaseAllNext" class="activity-secondary-btn">Siguiente →</button></div>';
  const $id=id=>document.getElementById(id),set=$id("databaseAllSet"),search=$id("databaseAllSearch"),field=$id("databaseAllField"),value=$id("databaseAllValue"),table=content.querySelector("table"),head=table.querySelector("thead"),body=table.querySelector("tbody");
  let page=0,size=25,more=false,lastRows=[],dataset=datasets[0],requestVersion=0;
   const statusWrap=$id("databasePersonStatusWrap"),personStatus=$id("databasePersonStatus");
  const updateFields=()=>{dataset=datasets.find(d=>d.key===set.value);field.innerHTML='<option value="">Sin filtro</option>'+dataset.columns.map(([k,l])=>'<option value="'+esc(k)+'">'+esc(l)+'</option>').join("");};
  const qualityPanel=$id("databaseQualityReport"),qualityButton=$id("databaseQualityBtn");
  qualityButton.addEventListener("click",async()=>{
    qualityButton.disabled=true;qualityPanel.hidden=false;qualityPanel.innerHTML='<p>Generando diagnóstico agregado…</p>';
    try{
      const report=await window.MIRA_DATA.getDataQualitySummary();
      const labels={total:"Registros",active:"Activos",archived:"Inactivos",missing_name:"Nombres o apellidos vacíos",missing_phone:"Sin teléfono",missing_neighborhood:"Sin barrio",duplicate_normalized_cedula:"Duplicados de cédula normalizada",invalid_phone_format:"Teléfonos con formato atípico",pending_flag_mismatch:"Indicador de pendientes inconsistente",linked:"Vinculados",unlinked:"Sin vincular",missing_document:"Sin documento",duplicate_document_groups:"Grupos con documento repetido",duplicate_document_rows:"Filas en grupos repetidos",linked_document_mismatch:"Documento distinto al de la persona vinculada",activities:"Actividades",attendances:"Asistencias",active_attendances:"Asistencias activas",annulled_attendances:"Asistencias anuladas",duplicate_attendance_groups:"Duplicados persona/actividad",orphan_person_links:"Asistencias sin persona",orphan_activity_links:"Asistencias sin actividad"};
      const sections=[["Personas",report.personas],["InfoMIRA",report.infomira],["Actividades y asistencias",report.actividades]].filter(x=>x[1]);
      if(!sections.length)throw new Error("No tienes permisos para consultar los conjuntos del diagnóstico.");
      qualityPanel.innerHTML='<div class="activity-toolbar"><strong>Diagnóstico de calidad · '+esc(report.generated_at?new Date(report.generated_at).toLocaleString("es-CO"):"")+'</strong><button id="databaseQualityClose" class="activity-secondary-btn" type="button">Cerrar diagnóstico</button></div>'+sections.map(([title,metrics])=>'<h4>'+title+'</h4><table class="activity-table"><tbody>'+Object.entries(metrics).map(([key,value])=>'<tr><td>'+esc(labels[key]||key)+'</td><td>'+esc(value)+'</td></tr>').join("")+'</tbody></table>').join("")+'<p class="activity-local-warning">Este diagnóstico es de solo lectura. Los valores señalan posibles problemas; no se modificó ni eliminó ningún registro.</p>';
      $id("databaseQualityClose").addEventListener("click",()=>{qualityPanel.hidden=true;qualityPanel.innerHTML="";});
    }catch(error){qualityPanel.innerHTML='<p class="admin-permissions-error">'+esc(error.message||"No fue posible generar el diagnóstico.")+'</p>';}
    finally{qualityButton.disabled=false;}
  });
  const load=async()=>{
    updateFields();statusWrap.hidden=dataset.key!=="personas";const version=++requestVersion;$id("databaseAllMeta").textContent="Consultando "+dataset.label+"…";body.innerHTML='<tr><td colspan="'+Math.max(dataset.columns.length,1)+'">Cargando registros…</td></tr>';
    try{
      const rows=await window.MIRA_DATA.listExplorerRows({datasetKey:dataset.key,search:search.value,filterField:field.value,filterValue:value.value,personStatus:dataset.key==="personas"?personStatus.value:"active",limit:size+1,offset:page*size});
      if(version!==requestVersion)return;if(!Array.isArray(rows))throw new Error("Neon devolvió una respuesta de consulta inválida.");
      lastRows=rows.slice(0,size);more=rows.length>size;head.innerHTML="<tr>"+dataset.columns.map(c=>"<th>"+esc(c[1])+"</th>").join("")+(dataset.key==="personas"?"<th>Gestión</th>":"")+"</tr>";
      body.innerHTML=lastRows.length?lastRows.map((row,i)=>"<tr>"+dataset.columns.map(([k])=>"<td>"+esc(row[k])+"</td>").join("")+(dataset.key==="personas"?"<td><button type=\"button\" class=\"activity-secondary-btn\" data-person-view=\""+i+"\">Ver ficha</button> "+(allowed("personas","edit")?(row.activo?'<button type="button" class="activity-secondary-btn" data-person-archive="'+i+'">Marcar inactiva</button>':'<button type="button" class="activity-secondary-btn" data-person-restore="'+i+'">Activar</button>'):"")+"</td>":"")+"</tr>").join(""):'<tr><td colspan="'+Math.max(dataset.columns.length,1)+'">No se encontraron registros para los filtros seleccionados.</td></tr>';
      $id("databaseAllMeta").textContent=dataset.label+" · "+lastRows.length+" registros en esta página"+(more?" · Hay más resultados":" · Fin de resultados");$id("databaseAllPage").textContent="Página "+(page+1);$id("databaseAllPrev").disabled=page===0;$id("databaseAllNext").disabled=!more;
    }catch(error){if(version!==requestVersion)return;body.innerHTML='<tr><td colspan="'+Math.max(dataset.columns.length,1)+'">No fue posible consultar los registros.</td></tr>';$id("databaseAllMeta").textContent=error.message||"Error de consulta";throw error;}
  };
  body.addEventListener("click",async event=>{const b=event.target.closest("button[data-person-view],button[data-person-archive],button[data-person-restore]");if(!b)return;const i=Number(b.dataset.personView??b.dataset.personArchive??b.dataset.personRestore),p=lastRows[i];if(!p)return;if(b.hasAttribute("data-person-view")){try{const x=await window.MIRA_DATA.getPersonById(p.id);alert(["Cédula: "+x.cedula,"Nombre: "+x.nombres+" "+x.apellidos,"Teléfono: "+(x.telefono||"—"),"Correo: "+(x.correo||"—"),"Barrio: "+(x.barrio||"—"),"Puesto: "+(x.puesto_votacion||"—"),"Mesa: "+(x.mesa_votacion||"—"),"Estado: "+(x.inactivo?"Inactiva":"Activa")].join("\\n"));}catch(e){say(e.message,true);}return;}const restore=b.hasAttribute("data-person-restore");if(!confirm(restore?"¿Activar esta ficha?":"¿Marcar esta ficha como inactiva? No se borrarán datos."))return;b.disabled=true;try{if(restore)await window.MIRA_DATA.restorePerson(p.id);else await window.MIRA_DATA.archivePerson(p.id);say(restore?"Ficha activada.":"Ficha marcada como inactiva.");await load();}catch(e){say(e.message,true);}finally{b.disabled=false;}});personStatus.addEventListener("change",()=>{page=0;load().catch(e=>say(e.message,true));});
   set.addEventListener("change",()=>{page=0;load().catch(e=>say(e.message,true));});$id("databaseAllSearch").addEventListener("keydown",e=>{if(e.key==="Enter"){page=0;load().catch(x=>say(x.message,true));}});value.addEventListener("keydown",e=>{if(e.key==="Enter"){page=0;load().catch(x=>say(x.message,true));}});field.addEventListener("change",()=>{page=0;load().catch(e=>say(e.message,true));});$id("databaseAllPrev").addEventListener("click",()=>{if(page){page--;load().catch(e=>say(e.message,true));}});$id("databaseAllNext").addEventListener("click",()=>{if(more){page++;load().catch(e=>say(e.message,true));}});
  $id("databaseExportBtn").addEventListener("click",async()=>{
    const button=$id("databaseExportBtn");
    button.disabled=true;
    try{
      // Refresca la matriz desde Neon justo antes de cada intento. No se confía en la copia al abrir el módulo.
      await refreshPermissions();
      if(!admin()&&!allowed("base_datos_general","view")){
        say("No tienes permiso para consultar Base de datos general. Solicita al administrador que habilite Consulta.",true);
        return;
      }
      if(!admin()&&!allowed(dataset.module,"view")){
        say("No tienes permiso para consultar los registros del módulo "+dataset.label+".",true);
        return;
      }
      if(!admin()&&!allowed("base_datos_general","export")){
        say("Exportación bloqueada\nNo tienes permiso para exportar desde Base de datos general. El administrador retiró o no asignó esta autorización. Puedes seguir consultando los registros si conservas el permiso Consulta.",true);
        return;
      }
      if(!admin()&&!allowed(dataset.module,"export")){
        say("Exportación bloqueada\nNo tienes permiso para exportar los datos del módulo "+dataset.label+". Solicita al administrador que habilite Exportar en ese módulo.",true);
        return;
      }
      if(!window.XLSX){say("No está disponible el componente de exportación Excel. Recarga la plataforma y vuelve a intentarlo.",true);return;}
      const filtered=Boolean(search.value.trim()||(field.value&&value.value.trim()));
      const summary="Conjunto: "+dataset.label+"\nFiltros: "+(filtered?[search.value.trim()?"Búsqueda: "+search.value.trim():"",field.value?field.options[field.selectedIndex].text+": "+value.value:""].filter(Boolean).join("\n"):"Sin filtros")+"\n\nSe comprobarán nuevamente ambas autorizaciones en el servidor y la operación quedará registrada en el historial. ¿Deseas continuar?";
      if(!window.confirm(summary))return;
      const result=await window.MIRA_DATA.exportDataset({datasetKey:dataset.key,search:search.value,filterField:field.value,filterValue:value.value,limit:100000,personStatus:dataset.key==="personas"?personStatus.value:"all"});
      const all=result?.rows;
      if(!Array.isArray(all))throw new Error("El servidor no devolvió un conjunto de datos válido.");
      if(result.truncated){say("Exportación incompleta bloqueada: existen "+(result.total_count??"más de "+all.length)+" registros y el servidor entregó "+all.length+". No se generó un archivo parcial. Aplica filtros para reducir el conjunto.",true);return;}
      if(!all.length){say("La exportación fue autorizada y registrada, pero no hay registros que coincidan con los filtros.");return;}
      const sheet=window.XLSX.utils.json_to_sheet(all),book=window.XLSX.utils.book_new();
      window.XLSX.utils.book_append_sheet(book,sheet,dataset.label.slice(0,31));
      window.XLSX.writeFile(book,"MIRA_"+dataset.key+"_exportacion.xlsx");
      say("Exportación autorizada y registrada en el historial: "+all.length+" registros.");
    }catch(error){
      if(error?.code==="42501"||/no tienes permiso|permission denied|autorización.*export/i.test(error?.message||"")){
        const detail=String(error?.message||"");
        if(/base de datos general/i.test(detail)){
          say("Exportación bloqueada\nNo tienes permiso para exportar desde Base de datos general. El administrador retiró o no asignó esta autorización. Puedes seguir consultando los registros si conservas el permiso Consulta.",true);
        }else if(/módulo de origen|modulo de origen/i.test(detail)){
          say("Exportación bloqueada\nNo tienes permiso para exportar los datos del módulo "+dataset.label+". Solicita al administrador que habilite Exportar en ese módulo.",true);
        }else{
          say("Exportación bloqueada\n"+(detail||"No tienes permiso para realizar esta exportación. Solicita la autorización al administrador."),true);
        }
      }else{
        console.error("[MIRA Exportación] Falló la solicitud de exportación.",error);
        say("No fue posible completar la exportación por un problema técnico. Tu permiso no necesariamente fue retirado. Intenta nuevamente y, si persiste, informa al administrador.",true);
      }
    }finally{button.disabled=false;}
  });
  $id("databasePageSize").addEventListener("change",e=>{size=Number(e.target.value)||25;page=0;load().catch(x=>say(x.message,true));});
  await load();
 }
 root.querySelectorAll("[data-database-view]").forEach(button=>button.addEventListener("click",()=>open(button.dataset.databaseView)));
 document.getElementById("databaseWorkspaceClose")?.addEventListener("click",back);document.getElementById("databaseWorkspaceBack")?.addEventListener("click",back);
 window.addEventListener("mira:authenticated",()=>refreshPermissions().catch(e=>say(e.message,true)));
 window.addEventListener("mira:permissions-refreshed",async()=>{const before=new Set(permissions),wasAdmin=admin();try{await refreshPermissions();const stillCanView=admin()||allowed("base_datos_general","view");if(!stillCanView){back();say("Tu permiso de consulta en Base de datos general fue retirado. El acceso a este espacio se cerró; la sesión sigue activa.",true);return;}const viewPermissionsChanged=wasAdmin!==admin()||[...before].some(key=>key.endsWith("::view")&&!permissions.has(key))||[...permissions].some(key=>key.endsWith("::view")&&!before.has(key));if(viewPermissionsChanged&&activeView){try{await render(activeView);}catch(renderError){content.innerHTML='<p class="admin-permissions-error">'+esc(renderError.message||"No hay conjuntos de datos disponibles con tus permisos actuales.")+'</p>';}}}catch(e){console.error("[MIRA Base de datos] No fue posible actualizar los permisos.",e);say("No fue posible actualizar los permisos en este momento. La sesión permanece activa; vuelve a intentar actualizar el módulo.",true);}});
 window.addEventListener("mira:signed-out",()=>{permissions.clear();datasets=[];back();});
 say("Selecciona una herramienta. El contenido se habilita según los permisos asignados.");
}
initDatabaseExplorer();

let quickModulesSyncVersion=0;
async function syncMiraQuickModules(){
  const version=++quickModulesSyncVersion;
  const root=document.getElementById('miraQuickModules');
  const testigos=document.getElementById('miraQuickTestigosBtn');
  const status=document.getElementById('miraQuickTestigosStatus');
  const user=window.MIRA_CURRENT_USER;
  const landing=document.getElementById('landing-hero-overlay');
  const landingVisible=Boolean(landing&&getComputedStyle(landing).display!=='none');
  const pmuVisible=document.body.classList.contains('pmu-neomorphic') ||
    Boolean(document.getElementById('app-container') && getComputedStyle(document.getElementById('app-container')).display!=='none');
  // El acceso rápido pertenece a la portada pública. No debe flotar encima
  // del Centro de Operaciones, PQRS, Concejal ni otros módulos.
  if(root)root.classList.toggle('hidden',!landingVisible || pmuVisible || Boolean(user));
  if(testigos){
    testigos.disabled=true;
    testigos.setAttribute('aria-disabled','true');
    testigos.classList.add('is-locked');
    testigos.title='Módulo temporalmente inactivo';
  }
  if(status)status.textContent='En renovación · Acceso bloqueado';
}
document.getElementById('miraQuickModulesToggle')?.addEventListener('click',()=>{
  const panel=document.getElementById('miraQuickModulesPanel');
  const toggle=document.getElementById('miraQuickModulesToggle');
  const opening=panel?.classList.contains('hidden');
  panel?.classList.toggle('hidden',!opening);
  toggle?.setAttribute('aria-expanded',String(Boolean(opening)));
});
document.getElementById('miraQuickTestigosBtn')?.addEventListener('click',event=>{
  event.preventDefault();
  event.stopImmediatePropagation();
  return;
});
window.addEventListener('mira:authenticated',syncMiraQuickModules);
window.addEventListener('mira:signed-out',()=>{
  syncMiraQuickModules();
  document.getElementById('miraQuickModulesPanel')?.classList.add('hidden');
  document.getElementById('miraQuickModulesToggle')?.setAttribute('aria-expanded','false');
});
document.addEventListener('DOMContentLoaded',syncMiraQuickModules);
// Mantener el menú rápido sincronizado con los cambios de pantalla (portada/PMU).
// La transición al Centro de Operaciones modifica display directamente y no siempre emite eventos de navegación.
const miraLandingForMenu=document.getElementById('landing-hero-overlay');
if(miraLandingForMenu&&typeof MutationObserver!=='undefined'){
  const miraMenuVisibilityObserver=new MutationObserver(()=>syncMiraQuickModules());
  miraMenuVisibilityObserver.observe(miraLandingForMenu,{attributes:true,attributeFilter:['style','class']});
}



document.getElementById('backToActivityRegistration')?.addEventListener('click',()=>showActivityView('registration'));
document.getElementById('backToActivityHomeFromAll').addEventListener('click',()=>showActivityView('registration'));
document.getElementById('backToAllActivities').addEventListener('click',()=>showActivityView('all'));
document.getElementById('cancelNewActivityBtn').addEventListener('click',()=>document.getElementById('newActivityForm').classList.add('hidden'));
function showNewActivity(){if(!canManageActivities("create")){alert("No tienes permiso para crear actividades.");return;}document.getElementById('newActivityForm').classList.remove('hidden');document.getElementById('activityName').focus();}
document.getElementById('newActivityBtnAll').addEventListener('click',()=>{showActivityView('registration');showNewActivity();});
document.getElementById('saveActivityBtn').addEventListener('click',async()=>{
  if(!canManageActivities("create")){alert("No tienes permiso para crear actividades.");return;}
  if(!activitiesBackendReady){alert('No hay conexión confirmada con Neon. No se guardó la actividad.');return;}
  const name=document.getElementById('activityName').value.trim();
  if(!name){alert('Escribe el nombre de la actividad.');return;}
  const button=document.getElementById('saveActivityBtn');button.disabled=true;
  try{
    const date=document.getElementById('activityDate').value||new Date().toISOString().slice(0,10);
    const place=document.getElementById('activityPlace').value.trim();
    const created=await window.MIRA_DATA.createActivity({nombre:name,fecha:date,lugar:place||null,creado_por:window.MIRA_CURRENT_USER?.email||null});
    if(!Array.isArray(created)||created.length!==1||created[0]?.estado!=="activa")throw new Error("Neon no confirmó la creación atómica de la actividad.");
    await loadActivitiesFromNeon();
    document.getElementById('newActivityForm').classList.add('hidden');
    ['activityName','activityDate','activityPlace'].forEach(id=>document.getElementById(id).value='');
    showActivityView('registration');
  }catch(error){console.error(error);alert('No fue posible guardar la actividad en Neon: '+(error.message||'Error desconocido'));}
  finally{button.disabled=false;}
});
function clearParticipantForm(){editingParticipantId=null;editingPersonId=null;['participantCedula','participantNames','participantSurnames','participantPhone'].forEach(id=>document.getElementById(id).value='');document.getElementById('participantInfoMira').value='';document.getElementById('participantHasAppInfoMira').value='';document.getElementById('participantType').value='';document.getElementById('duplicateNotice').classList.add('hidden');document.getElementById('saveParticipantBtn').textContent='Guardar asistencia';const title=document.getElementById('participantFormTitle');if(title)title.textContent='Registrar participante';}
document.getElementById('clearParticipantBtn').addEventListener('click',clearParticipantForm);
async function lookupPerson(){
  const ced=normalizeCedula(document.getElementById('participantCedula').value);
  const notice=document.getElementById('duplicateNotice');notice.classList.add('hidden');
  if(!ced){notice.textContent='Introduce una cédula para buscar.';notice.classList.remove('hidden');return;}
  if(!activitiesBackendReady){notice.textContent='El módulo aún no ha conectado con Neon.';notice.classList.remove('hidden');return;}
  try{
    const rows=await window.MIRA_DATA.listPeople({cedula:ced,limit:1});
    const found=rows?.[0];
    if(found){
      const parsed=splitLegacyPersonName(found.nombres,found.apellidos);
      const person={id:found.id,cedula:found.cedula||found.cedula_normalizada||'',names:parsed.names,surnames:parsed.surnames,phone:found.telefono||'',infoMira:found.info_mira===true?'si':found.info_mira===false?'no':'',hasApp:found.tiene_app_infomira===true?'si':found.tiene_app_infomira===false?'no':'',type:found.tipo_participacion||''};
      const i=activitiesState.people.findIndex(p=>p.id===person.id);if(i>=0)activitiesState.people[i]=person;else activitiesState.people.push(person);
      document.getElementById('participantNames').value=person.names;
      document.getElementById('participantSurnames').value=person.surnames;
      document.getElementById('participantPhone').value=person.phone;
      document.getElementById('participantInfoMira').value=person.infoMira;
      document.getElementById('participantHasAppInfoMira').value=person.hasApp;
      document.getElementById('participantType').value=found.tipo_participacion||'';
      notice.textContent='Ficha encontrada en Neon. Se cargaron los datos existentes.';
    }else notice.textContent='No se encontró esa cédula en Neon. Completa los datos para crear una ficha nueva.';
    notice.classList.remove('hidden');
  }catch(error){notice.textContent='Error consultando Neon: '+(error.message||'No fue posible buscar.');notice.classList.remove('hidden');}
}
document.getElementById('lookupParticipantBtn').addEventListener('click',lookupPerson);
document.getElementById('participantCedula').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();lookupPerson();}});
document.getElementById('saveParticipantBtn').addEventListener('click',async()=>{
  const requiredAction=editingParticipantId?"edit":"create";
  if(!canManageActivities(requiredAction)){alert(requiredAction==="edit"?"No tienes permiso para editar asistencias.":"No tienes permiso para registrar asistencias.");return;}
  if(!activitiesBackendReady){alert('No hay conexión confirmada con Neon. No se guardó el registro.');return;}
  const wasEditing=!!editingParticipantId;
  const actId=document.getElementById('participantActivity').value||activitiesState.currentActivityId;
  const act=activitiesState.activities.find(a=>a.id===actId);
  if(!act){alert('Primero crea una actividad desde Todas las actividades.');return;}
  if(act.status!=='active'){alert('Esta actividad no está en curso. No se pueden registrar nuevas asistencias.');return;}
  const ced=normalizeCedula(document.getElementById('participantCedula').value);
  const names=document.getElementById('participantNames').value.trim();
  const surnames=document.getElementById('participantSurnames').value.trim();
  const info=document.getElementById('participantInfoMira').value;
  const hasApp=document.getElementById('participantHasAppInfoMira').value;
  const participantType=document.getElementById('participantType').value;
  if(!ced||!names||!surnames||!info||!hasApp||!participantType){alert('Completa cédula, nombres, apellidos, inscripción a InfoMIRA, disponibilidad de la App InfoMIRA y tipo de participante.');return;}
  const button=document.getElementById('saveParticipantBtn');button.disabled=true;
  try{
    const found=editingPersonId?[]:await window.MIRA_DATA.listPeople({cedula:ced,limit:1});
    let personRow=editingPersonId?activitiesState.people.find(p=>p.id===editingPersonId)||null:found?.[0]||null;
    const sameName=activitiesState.people.find(p=>normActivityText(p.names+' '+p.surnames)===normActivityText(names+' '+surnames)&&normalizeCedula(p.cedula)!==ced&&p.id!==editingPersonId);
    if(!personRow&&sameName&&!confirm('Existe una ficha con el mismo nombre y otra cédula. ¿Confirmas que es otra persona?'))return;
    const payload={cedula:ced,nombres:names,apellidos:surnames,telefono:document.getElementById('participantPhone').value.trim()||null,info_mira:info==='si',tiene_app_infomira:hasApp==='si',tipo_participacion:participantType,actualizado_por:window.MIRA_CURRENT_USER?.email||null};
    if(personRow){
      const updated=await window.MIRA_DATA.updatePerson(personRow.id,payload);
      personRow=updated?.[0]||{...personRow,...payload,cedula};
    }else{
      const created=await window.MIRA_DATA.createPerson({...payload,creado_por:window.MIRA_CURRENT_USER?.email||null});
      personRow=created?.[0];
      if(!personRow)throw new Error('Neon no devolvió la persona creada.');
    }
    const duplicate=activitiesState.attendances.find(x=>x.personId===personRow.id&&x.activityId===act.id&&x.id!==editingParticipantId);
    if(duplicate)throw new Error('Esta persona ya tiene asistencia registrada en esta actividad.');
    const attendancePayload={persona_id:personRow.id,actividad_id:act.id,registrado_por:window.MIRA_CURRENT_USER?.email||null};
    if(editingParticipantId){
      const updated=await window.MIRA_DATA.updateAttendance(editingParticipantId,attendancePayload);
      if(!updated?.length)throw new Error('No se encontró la asistencia que intentas rectificar.');
    }else await window.MIRA_DATA.createAttendance(attendancePayload);
    await loadActivitiesFromNeon();
    clearParticipantForm();
    const notice=document.getElementById('duplicateNotice');
    if(notice){notice.textContent='Persona y asistencia guardadas correctamente en Neon.';notice.classList.remove('hidden');}
    if(wasEditing&&returnToRecentAfterEdit){returnToRecentAfterEdit=false;openActivityFolder(detailActivityId);}
  }catch(error){console.error('[MIRA] Error guardando en Neon:',error);alert('No fue posible guardar en Neon: '+(error.message||'Error desconocido'));}
  finally{button.disabled=false;}
});
document.getElementById('activitySearch').addEventListener('input',renderActivityTable);
document.getElementById('activitiesArchiveSearch')?.addEventListener('input',renderActivities);
function activityRows(activityId=null,query=''){return activitiesState.attendances.slice().sort((a,b)=>new Date(b.createdAt||0)-new Date(a.createdAt||0)).map(a=>({a,p:activitiesState.people.find(p=>p.id===a.personId)||{},act:activitiesState.activities.find(x=>x.id===a.activityId)||{}})).filter(x=>(!activityId||x.a.activityId===activityId)&&(!query||normActivityText([x.p.names,x.p.surnames,x.p.cedula,x.act.name].join(' ')).includes(query)));}
function editAttendance(id){if(!canManageActivities("edit")){alert("No tienes permiso para editar asistencias.");return;}returnToRecentAfterEdit=true;const a=activitiesState.attendances.find(x=>x.id===id),p=a&&activitiesState.people.find(x=>x.id===a.personId);if(!a||!p)return;editingParticipantId=a.id;editingPersonId=p.id;document.getElementById('participantCedula').value=p.cedula;document.getElementById('participantNames').value=p.names;document.getElementById('participantSurnames').value=p.surnames;document.getElementById('participantPhone').value=p.phone||'';document.getElementById('participantInfoMira').value=p.infoMira||'';document.getElementById('participantHasAppInfoMira').value=p.hasApp||'';document.getElementById('participantType').value=p.type||'';document.getElementById('participantActivity').value=a.activityId;document.getElementById('saveParticipantBtn').textContent='Guardar cambios';const title=document.getElementById('participantFormTitle');if(title)title.textContent='Editar participante';const notice=document.getElementById('duplicateNotice');notice.textContent='Estás editando una asistencia existente. Los cambios se actualizarán en Neon.';notice.classList.remove('hidden');showActivityView('registration');document.getElementById('participantWorkspace').scrollIntoView({behavior:'smooth',block:'start'});}
async function deleteActivityAttendance(id){
 if(!canManageActivities('annul')){alert("No tienes permiso para eliminar registros de asistencia.");return;}
 if(!window.confirm("¿Eliminar definitivamente este registro de asistencia? Esta acción no se puede deshacer."))return;
 try{
  await window.MIRA_DATA.deleteAttendance(id);
  await loadActivitiesFromNeon();
  alert("Registro eliminado correctamente.");
 }catch(error){
  alert(error.message||"No fue posible eliminar el registro.");
 }
}
function renderActivityTable(){
 const canEdit=canManageActivities("edit"),canDelete=canManageActivities("annul");
 const body=document.getElementById("activityParticipantsBody");
 const q=normActivityText(document.getElementById("activitySearch").value);
 const rows=activityRows(null,q);
 document.getElementById("liveActivityCount").textContent="Mostrando "+rows.length+" de "+activitiesState.attendances.length+" registros";
 body.innerHTML=rows.length?rows.map(({a,p,act})=>{
  const actions=[canEdit?'<button class="activity-row-btn" data-edit="'+escapeActivityHtml(a.id)+'" type="button">Editar</button>':"",canDelete?'<button class="activity-row-btn activity-manage-delete" data-delete-attendance="'+escapeActivityHtml(a.id)+'" type="button">Eliminar</button>':""].filter(Boolean).join(" ");
  return '<tr><td>'+escapeActivityHtml(((p.names||"")+" "+(p.surnames||"")).trim()||"Ficha no recuperada")+'</td><td>'+escapeActivityHtml(p.cedula||"—")+'</td><td>'+escapeActivityHtml(act.name||"—")+'</td><td>'+(p.infoMira==="si"?"Sí":p.infoMira==="no"?"No":"—")+'</td><td>'+(p.hasApp==="si"?"Sí":p.hasApp==="no"?"No":"—")+'</td><td>'+(p.type==="externo"?"Externo":p.type==="interno"?"Interno":"—")+'</td><td>'+(a.createdAt?new Date(a.createdAt).toLocaleString("es-CO"):"")+'</td><td>'+(actions||"—")+'</td></tr>';
 }).join(""):'<tr><td colspan="8">No hay registros recientes para mostrar.</td></tr>';
 body.querySelectorAll("[data-edit]").forEach(b=>b.addEventListener("click",()=>editAttendance(b.dataset.edit)));
 body.querySelectorAll("[data-delete-attendance]").forEach(b=>b.addEventListener("click",()=>deleteActivityAttendance(b.dataset.deleteAttendance)));
}
function exportActivityExcel(activityId){if(!canManageActivities("view")||!canManageActivities("export")){alert('No tienes autorización para exportar registros. Solicita el permiso Exportar Excel al administrador.');return;}if(!window.XLSX){alert('No se pudo cargar la herramienta de Excel.');return;}const sourceRows=activityRows(activityId);const missingRows=sourceRows.filter(({a,p})=>!a.personId||!p?.id||!String(p.names||'').trim()||!String(p.cedula||'').trim());if(missingRows.length){const message="No se generó el Excel porque faltan "+missingRows.length+" fichas personales de "+sourceRows.length+" asistencias. Actualiza la consulta y revisa los permisos antes de exportar.";console.error("[MIRA] Exportación bloqueada por fichas incompletas:",{activityId,total:sourceRows.length,missing:missingRows.map(({a})=>({attendanceId:a.id,personId:a.personId||null}))});alert(message);return;}const rows=sourceRows.map(({a,p,act})=>({'Actividad':act.name||'','Fecha actividad':act.date||'','Lugar':act.place||'','Cédula':p.cedula||'','Nombres':p.names||'','Apellidos':p.surnames||'','Teléfono':p.phone||'','Inscrito a InfoMIRA':p.infoMira==='si'?'Sí':p.infoMira==='no'?'No':'','Tiene la App InfoMIRA':p.hasApp==='si'?'Sí':p.hasApp==='no'?'No':'','Tipo de participante':p.type==='interno'?'Interno':p.type==='externo'?'Externo':'','Fecha registro':a.createdAt||''}));const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows),'Registros');const act=activitiesState.activities.find(a=>a.id===activityId);XLSX.writeFile(wb,(act?act.name:'Mira_Tu_Territorio').replace(/[^a-z0-9_-]/gi,'_')+'.xlsx');}
document.getElementById('exportSingleActivityBtn').addEventListener('click',()=>exportActivityExcel(detailActivityId));
document.getElementById('exportSingleActivityBtn').hidden=true;
function openActivityFolder(id){
 const act=activitiesState.activities.find(a=>a.id===id);if(!act)return;
 detailActivityId=id;
 document.getElementById("activityDetailTitle").textContent=act.name;
 document.getElementById("activityDetailMeta").textContent=[act.date,act.place,activitiesState.attendances.filter(x=>x.activityId===id).length+" registros"].filter(Boolean).join(" · ");
 const rows=activityRows(id),canEdit=canManageActivities("edit"),canDelete=canManageActivities("annul");
 const body=document.getElementById("activityDetailBody");
 body.innerHTML=rows.length?rows.map(({a,p})=>{
  const actions=[canEdit?'<button class="activity-row-btn" data-edit="'+escapeActivityHtml(a.id)+'" type="button">Editar</button>':"",canDelete?'<button class="activity-row-btn activity-manage-delete" data-delete-attendance="'+escapeActivityHtml(a.id)+'" type="button">Eliminar</button>':""].filter(Boolean).join(" ");
  const personName=((p.names||"")+" "+(p.surnames||"")).trim()||"Ficha no recuperada";
  return '<tr><td>'+escapeActivityHtml(personName)+'</td><td>'+escapeActivityHtml(p.cedula||"—")+'</td><td>'+escapeActivityHtml(p.phone||"—")+'</td><td>'+(p.infoMira==="si"?"Sí":p.infoMira==="no"?"No":"—")+'</td><td>'+(p.hasApp==="si"?"Sí":p.hasApp==="no"?"No":"—")+'</td><td>'+escapeActivityHtml(p.type==="interno"?"Interno":p.type==="externo"?"Externo":"—")+'</td><td>'+(a.createdAt?new Date(a.createdAt).toLocaleString("es-CO"):"—")+'</td><td>'+(actions||"—")+'</td></tr>';
 }).join(""):'<tr><td colspan="8">Esta actividad aún no tiene registros.</td></tr>';
 body.querySelectorAll("[data-edit]").forEach(b=>b.addEventListener("click",()=>editAttendance(b.dataset.edit)));
 body.querySelectorAll("[data-delete-attendance]").forEach(b=>b.addEventListener("click",()=>deleteActivityAttendance(b.dataset.deleteAttendance)));
 showActivityView("detail");
}
function renderActivities(){
  const exportAllowed=canManageActivities("view")&&canManageActivities("export");
  const createAllowed=canManageActivities("create");
  const editAllowed=canManageActivities("edit");
  const participantWorkspace=document.getElementById('participantWorkspace');
  if(participantWorkspace)participantWorkspace.classList.toggle('hidden',!createAllowed&&!editAllowed);
  const newActivityButton=document.getElementById('newActivityBtnAll');
  if(newActivityButton)newActivityButton.hidden=!createAllowed;
  const sideCreateButton=document.getElementById('sideOpenActivityModuleBtn');
  if(sideCreateButton)sideCreateButton.hidden=!createAllowed;
  const singleExport=document.getElementById('exportSingleActivityBtn');
  if(singleExport)singleExport.hidden=!exportAllowed;
  const select=document.getElementById('participantActivity'),old=select.value;
  const activeActivities=activitiesState.activities.filter(a=>a.status==='active');
  select.innerHTML='<option value="">Seleccionar actividad…</option>'+activeActivities.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(a=>`<option value="${escapeActivityHtml(a.id)}">${escapeActivityHtml(a.name)} · En curso</option>`).join('');
  if(old&&activeActivities.some(a=>a.id===old))select.value=old;
  else if(currentActivity())select.value=currentActivity().id;
  const folders=document.getElementById('activitiesFolders');
  const archiveQuery=normActivityText(document.getElementById('activitiesArchiveSearch')?.value||'');
  const archiveActivities=activitiesState.activities.slice().sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))).filter(a=>!archiveQuery||normActivityText([a.name,a.date,a.place,a.status].join(' ')).includes(archiveQuery));
  folders.innerHTML=(activitiesLoadWarning?'<div class="activity-load-warning" role="status">'+escapeActivityHtml(activitiesLoadWarning)+'</div>':'')+(archiveActivities.length?archiveActivities.map(a=>{
    const count=activitiesState.attendances.filter(x=>x.activityId===a.id).length;
    const statusLabel=a.status==='active'?'En curso':a.status==='finished'?'Finalizada':a.status==='cancelada'?'Cancelada':a.status||'Sin estado';
    const statusClass=a.status==='active'?'active':a.status==='cancelada'?'cancelled':'closed';
    const renameButton=editAllowed?`<button class="activity-row-btn" data-activity-rename="${escapeActivityHtml(a.id)}" type="button">Renombrar</button>`:'';
    const cancelButton=a.status==='active'&&editAllowed?`<button class="activity-row-btn activity-manage-cancel" data-activity-cancel="${escapeActivityHtml(a.id)}" type="button">Cancelar</button>`:'';
    const deleteButton=canManageActivities('delete')?(count===0?`<button class="activity-row-btn activity-manage-delete" data-activity-delete="${escapeActivityHtml(a.id)}" type="button">Eliminar</button>`:'<span class="activity-delete-locked" title="Tiene asistencias asociadas">No eliminable · '+count+' registros</span>'):'';
    return `<article class="activity-folder"><div class="folder-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></svg></div><h3>${escapeActivityHtml(a.name)}</h3><p>${escapeActivityHtml(a.date||'Sin fecha')} · ${count} registros</p><span class="activity-state-pill ${statusClass}">${escapeActivityHtml(statusLabel)}</span><div class="activity-folder-actions"><button class="activity-row-btn" data-folder-open="${escapeActivityHtml(a.id)}" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 14 1.5-2.9A2 2 0 0 1 9.2 10H20a1 1 0 0 1 1 1.4l-2.4 6A2 2 0 0 1 16.7 19H4a1 1 0 0 1-1-1V6a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.7.9l.8 1.2a2 2 0 0 0 1.7.9H18a2 2 0 0 1 2 2v2"/></svg>Abrir</button>${renameButton}${cancelButton}${deleteButton}</div></article>${exportAllowed?'<button class="activity-file-card" data-folder-export="'+escapeActivityHtml(a.id)+'" type="button" aria-label="Descargar Excel de '+escapeActivityHtml(a.name)+'"><span class="file-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M14 3v5h5M9 13h6M9 17h6M9 9h2"/></svg></span><strong>'+escapeActivityHtml(a.name)+'.xlsx</strong><small>Archivo de registros · '+count+' filas</small><span class="file-type">EXCEL · DESCARGAR</span></button>':''}`;
  }).join(''):activitiesState.activities.length?'<div class="activity-empty-drive"><div class="empty-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21 21-4.3-4.3"/><circle cx="11" cy="11" r="8"/></svg></div><h3>No encontramos actividades</h3><p>Prueba con otro nombre, fecha o lugar.</p></div>':'<div class="activity-empty-drive"><div class="empty-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></svg></div><h3>Aún no hay actividades</h3><p>Crea una actividad para que aparezca aquí su carpeta y su archivo Excel.</p></div>');
  folders.querySelectorAll('[data-folder-open]').forEach(b=>b.addEventListener('click',e=>{e.stopPropagation();openActivityFolder(b.dataset.folderOpen);}));
  folders.querySelectorAll('[data-folder-export]').forEach(b=>b.addEventListener('click',e=>{e.stopPropagation();exportActivityExcel(b.dataset.folderExport);}));
  folders.querySelectorAll('[data-activity-rename]').forEach(b=>b.addEventListener('click',async e=>{
    e.stopPropagation();
    const item=activitiesState.activities.find(x=>x.id===b.dataset.activityRename);
    if(!item)return;
    const nextName=window.prompt('Nuevo nombre para la actividad:',item.name);
    if(nextName===null)return;
    const cleanName=nextName.trim();
    if(!cleanName){alert('El nombre de la actividad no puede quedar vacío.');return;}
    if(cleanName===item.name)return;
    b.disabled=true;
    try{
      const result=await window.MIRA_DATA.updateActivity(item.id,{nombre:cleanName,actualizado_por:window.MIRA_CURRENT_USER?.email||null});
      if(!Array.isArray(result)||result.length!==1)throw new Error('Neon no confirmó el cambio de nombre.');
      await loadActivitiesFromNeon({force:true});
      if(detailActivityId===item.id)openActivityFolder(item.id);
      alert('Nombre de la actividad actualizado correctamente.');
    }catch(error){alert('No fue posible renombrar la actividad: '+(error.message||'Error desconocido.'));}
    finally{b.disabled=false;}
  }));
  folders.querySelectorAll('[data-activity-cancel]').forEach(b=>b.addEventListener('click',async e=>{
    e.stopPropagation();const item=activitiesState.activities.find(a=>a.id===b.dataset.activityCancel);if(!item)return;
    if(!confirm('¿Cancelar la actividad "'+item.name+'"? Se conservarán todos sus registros y ya no se podrán agregar nuevas asistencias.'))return;
    b.disabled=true;
    try{await window.MIRA_DATA.cancelActivity(item.id);await loadActivitiesFromNeon();alert('Actividad cancelada. Sus registros se conservaron.');}
    catch(error){alert('No fue posible cancelar la actividad: '+(error.message||'Error desconocido. Verifica que tengas permiso de edición.'));}
    finally{b.disabled=false;}
  }));
  folders.querySelectorAll('[data-activity-delete]').forEach(b=>b.addEventListener('click',async e=>{
    e.stopPropagation();const item=activitiesState.activities.find(a=>a.id===b.dataset.activityDelete);if(!item)return;
    const count=activitiesState.attendances.filter(x=>x.activityId===item.id).length;
    if(count>0){alert('No se puede eliminar: la actividad tiene '+count+' asistencia(s) asociada(s). Cancélala si ya no continuará.');return;}
    if(!confirm('ELIMINACIÓN DEFINITIVA\n\n¿Eliminar "'+item.name+'"? Esta acción no se puede deshacer. La base de datos también bloqueará la eliminación si existe alguna asistencia asociada.'))return;
    b.disabled=true;
    try{await window.MIRA_DATA.deleteActivity(item.id);await loadActivitiesFromNeon();alert('Actividad eliminada definitivamente.');}
    catch(error){alert('No fue posible eliminar la actividad: '+(error.message||'Error desconocido. Verifica el permiso de eliminación y que no tenga asistencias asociadas.'));}
    finally{b.disabled=false;}
  }));
  document.getElementById('sideActivityPeople').textContent=activitiesState.people.length;
  document.getElementById('sideActivityAttendances').textContent=activitiesState.attendances.length;
  document.getElementById('sideActivityCount').textContent=activitiesState.activities.filter(x=>x.status==='active').length+' actividades activas';
  renderActivityTable();
}
renderActivities();

document.getElementById('logoutTestigoBtn').addEventListener('click', function() {
    document.getElementById('testigoStandaloneContainer').classList.add('hidden');
    document.getElementById('landing-hero-overlay').style.display = 'flex';
    document.getElementById('landingHeaderControls').style.display = 'flex';
});

// AUTENTICACIÓN ADMINISTRATIVA LOCAL.
function cerrarCapaAccesoPMU() {
    // La capa de desenfoque pertenece exclusivamente al login. Si permanece
    // activa al cambiar al PMU, cubre el mapa y deja toda la interfaz borrosa.
    const backdrop = document.getElementById('adminLoginBackdrop');
    const card = document.getElementById('adminCardContainer');
    if (backdrop) {
        backdrop.classList.add('hidden');
        backdrop.setAttribute('aria-hidden', 'true');
        backdrop.style.display = 'none';
    }
    if (card) {
        card.classList.remove('is-open');
        card.classList.add('hidden');
        card.style.display = 'none';
    }
    document.body.classList.remove('admin-login-active');
}

function activarPMUAutenticado() {
    // En móviles, una sesión recordada de Neon nunca debe abrir el PMU por sí sola.
    // El acceso móvil solo se habilita después de que el usuario pulse "Ingresar".
    const mobileViewport = window.matchMedia('(max-width: 600px)').matches;
    if (mobileViewport && window.MIRA_MOBILE_LOGIN_REQUESTED !== true) {
        document.body.classList.remove('pmu-neomorphic');
        const appContainer = document.getElementById('app-container');
        const landing = document.getElementById('landing-hero-overlay');
        const controls = document.getElementById('landingHeaderControls');
        if (appContainer) appContainer.style.display = 'none';
        if (landing) landing.style.display = 'flex';
        if (controls) controls.style.display = 'flex';
        return;
    }
    // Retirar primero el backdrop del login: no debe cubrir ni desenfocar el PMU.
    cerrarCapaAccesoPMU();
    // Transición visual del portal al PMU tras validar la sesión de Neon Auth.
    document.body.classList.add('pmu-neomorphic');
    const overlay = document.getElementById('landing-hero-overlay');
    const controls = document.getElementById('landingHeaderControls');
    const appContainer = document.getElementById('app-container');
    if (appContainer) {
        appContainer.style.display = 'block';
        appContainer.style.position = 'fixed';
        appContainer.style.inset = '0';
        appContainer.style.width = '100vw';
        appContainer.style.height = '100vh';
        appContainer.style.height = '100dvh';
    }
    if (overlay) overlay.style.display = 'none';
    if (controls) controls.style.display = 'none';
    const card = document.getElementById('adminCardContainer');
    if (card) { card.classList.remove('is-open'); card.classList.add('hidden'); }
    try {
        if (typeof inicializarSistemaMapa === 'function') inicializarSistemaMapa();
        // Recalcular Leaflet después de que el contenedor pase de oculto a visible.
        [120, 350, 700].forEach(delay => setTimeout(() => {
            const mapElement = document.getElementById('map');
            if (map && mapElement && mapElement.clientWidth > 0 && mapElement.clientHeight > 0) {
                map.invalidateSize({ pan: false, animate: false });
            }
        }, delay));
    } catch (err) {
        console.error('[MIRA TU TERRITORIO] Error al inicializar el mapa tras autenticar:', err);
    }
    window.dispatchEvent(new Event('mira:pmu-ready'));
}

// La autenticación y autorización se gestionan exclusivamente mediante Neon Auth.
// Se limpian únicamente las claves de sesión/credencial del acceso temporal anterior;
// no se toca ningún registro de personas, actividades ni otros datos de la plataforma.
try {
    ['mtt_local_admin_v1','mtt_temp_admin_initialized_v1'].forEach(key => localStorage.removeItem(key));
} catch (error) {
    console.warn('[MIRA TU TERRITORIO] No se pudieron limpiar las claves antiguas de acceso local.', error);
}

// PUESTOS DE VOTACIÓN: DESPLEGABLE PERSONALIZADO EN GLASSMORPHISM
function inicializarDropdownPuestosCustom() {
    const inputPuesto = document.getElementById('testigoPuestoInput');
    const dropdownMenu = document.getElementById('puestosDropdownList');
    if (!inputPuesto || !dropdownMenu) return;

    function renderOptions(filtro = "") {
        dropdownMenu.innerHTML = '';
        const query = filtro.trim().toLowerCase();
        const filtrados = listaPuestosVotacion.filter(p => p.nombre.toLowerCase().includes(query));

        if (filtrados.length === 0) {
            dropdownMenu.innerHTML = `<div class="puesto-dropdown-item no-res">No se encontraron puestos.</div>`;
            return;
        }

        filtrados.forEach(puesto => {
            const item = document.createElement('div');
            item.className = 'puesto-dropdown-item';
            const strong = document.createElement('strong'), small = document.createElement('small');
            strong.textContent = `Zona ${puesto.zona} · Puesto ${puesto.numero}: ${puesto.nombre}`;
            small.textContent = String(puesto.direccion ?? '');
            item.append(strong, small);

            item.addEventListener('click', function() {
                inputPuesto.value = puesto.nombre;
                dropdownMenu.classList.add('hidden');
            });

            dropdownMenu.appendChild(item);
        });
    }

    inputPuesto.addEventListener('focus', function() {
        renderOptions(this.value);
        dropdownMenu.classList.remove('hidden');
    });

    inputPuesto.addEventListener('input', function() {
        renderOptions(this.value);
        dropdownMenu.classList.remove('hidden');
    });

    document.addEventListener('click', function(e) {
        if (!e.target.closest('.custom-puesto-select-wrapper')) {
            dropdownMenu.classList.add('hidden');
        }
    });
}

let listaFotosSeleccionadas = [];

function procesarYComprimirImagen(file) {
    return new Promise((resolve) => {
        if (!file || !file.type.startsWith('image/')) {
            return resolve(null);
        }
        const reader = new FileReader();
        reader.onload = function(e) {
            const img = new Image();
            img.onload = function() {
                try {
                    const maxDim = 1280;
                    let width = img.width;
                    let height = img.height;

                    if (width > maxDim || height > maxDim) {
                        if (width > height) {
                            height = Math.round((height * maxDim) / width);
                            width = maxDim;
                        } else {
                            width = Math.round((width * maxDim) / height);
                            height = maxDim;
                        }
                    }

                    const canvas = document.createElement('canvas');
                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0, width, height);

                    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
                    resolve(dataUrl);
                } catch (err) {
                    resolve(e.target.result);
                }
            };
            img.onerror = function() {
                resolve(e.target.result);
            };
            img.src = e.target.result;
        };
        reader.onerror = function() {
            resolve(null);
        };
        reader.readAsDataURL(file);
    });
}

function inicializarEventosArchivosTestigo() {
    if (window.MIRA_TESTIGOS_TEMP_DISABLED) return;
    const btnCamara = document.getElementById('btnTomarFotoCamara');
    const btnGaleria = document.getElementById('btnSubirGaleria');
    const cameraInput = document.getElementById('testigoCameraInput');
    const galleryInput = document.getElementById('testigoGalleryInput');
    const previewContainer = document.getElementById('testigoPreviewContainer');
    const thumbnailsGrid = document.getElementById('testigoThumbnailsGrid');
    const fotosCountSpan = document.getElementById('testigoFotosCount');
    const btnLimpiar = document.getElementById('btnLimpiarFotos');
    const uploadBtn = document.getElementById('uploadEvidenciaBtn');

    if (!cameraInput || !galleryInput || !uploadBtn) return;

    if (btnCamara) {
        btnCamara.addEventListener('click', function() {
            cameraInput.value = '';
            cameraInput.click();
        });
    }

    if (btnGaleria) {
        btnGaleria.addEventListener('click', function() {
            galleryInput.value = '';
            galleryInput.click();
        });
    }

    function renderizarMiniaturas() {
        if (!previewContainer || !thumbnailsGrid) return;

        if (listaFotosSeleccionadas.length === 0) {
            previewContainer.classList.add('hidden');
            thumbnailsGrid.innerHTML = '';
            if (fotosCountSpan) fotosCountSpan.textContent = '0';
            imagenBase64Seleccionada = '';
            return;
        }

        previewContainer.classList.remove('hidden');
        if (fotosCountSpan) fotosCountSpan.textContent = listaFotosSeleccionadas.length;
        imagenBase64Seleccionada = listaFotosSeleccionadas[0];

        thumbnailsGrid.innerHTML = listaFotosSeleccionadas.map((src, idx) => `
            <div class="testigo-thumb-item" title="Foto ${idx + 1}">
                <img src="${src}" alt="Foto ${idx + 1}">
                <button type="button" class="testigo-thumb-remove" data-index="${idx}" title="Eliminar foto">✕</button>
            </div>
        `).join('');

        thumbnailsGrid.querySelectorAll('.testigo-thumb-remove').forEach(btn => {
            btn.addEventListener('click', function(e) {
                e.stopPropagation();
                const index = parseInt(this.getAttribute('data-index'), 10);
                if (!isNaN(index)) {
                    listaFotosSeleccionadas.splice(index, 1);
                    renderizarMiniaturas();
                }
            });
        });
    }

    if (btnLimpiar) {
        btnLimpiar.addEventListener('click', function() {
            listaFotosSeleccionadas = [];
            cameraInput.value = '';
            galleryInput.value = '';
            renderizarMiniaturas();
        });
    }

    async function agregarArchivos(archivos) {
        if (!archivos || archivos.length === 0) return;
        const disponibles = Math.max(0, 70 - listaFotosSeleccionadas.length);
        if (disponibles === 0) {
            alert('Alcanzaste el máximo de 70 imágenes para esta jornada.');
            return;
        }
        const seleccion = Array.from(archivos).slice(0, disponibles);
        for (let i = 0; i < seleccion.length; i++) {
            const dataUrl = await procesarYComprimirImagen(seleccion[i]);
            if (dataUrl) listaFotosSeleccionadas.push(dataUrl);
        }
        if (archivos.length > disponibles) {
            alert('Se añadieron hasta completar el máximo de 70 imágenes. Las adicionales no se incorporaron.');
        }
        renderizarMiniaturas();
    }

    cameraInput.addEventListener('change', function(e) {
        if (e.target.files && e.target.files.length > 0) {
            agregarArchivos(e.target.files);
        }
    });

    galleryInput.addEventListener('change', function(e) {
        if (e.target.files && e.target.files.length > 0) {
            agregarArchivos(e.target.files);
        }
    });

    uploadBtn.addEventListener('click', function() {
        const puesto = document.getElementById('testigoPuestoInput').value.trim();
        const mesa = document.getElementById('testigoMesaInput').value.trim();
        const nota = document.getElementById('testigoNotaInput').value.trim();

        if (!puesto) {
            alert("Por favor escribe o selecciona tu Puesto de Votación.");
            return;
        }
        if (!mesa) {
            alert("Por favor escribe la mesa o rango de mesas a cargo.");
            return;
        }
        if (listaFotosSeleccionadas.length === 0) {
            alert("Por favor toma una foto con la cámara o selecciona fotos desde tu galería.");
            return;
        }

        const ahora = new Date();
        const horaFormato = ahora.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const totalFotos = listaFotosSeleccionadas.length;

        const nuevasEvidencias = listaEvidenciasTestigos.slice();
        listaFotosSeleccionadas.forEach((imgData, idx) => {
            const sufijoFoto = totalFotos > 1 ? ` (Foto ${idx + 1} de ${totalFotos})` : '';
            nuevasEvidencias.push({
                id: Date.now() + idx,
                puesto: puesto,
                mesa: mesa,
                nota: nota ? `${nota}${sufijoFoto}` : (totalFotos > 1 ? `Foto ${idx + 1} de ${totalFotos}` : "Sin observaciones"),
                imgData: imgData,
                hora: horaFormato
            });
        });
        if (!guardarEvidenciasTestigosLocales(nuevasEvidencias)) {
            alert("No fue posible guardar las evidencias en este dispositivo. No se limpiaron las fotos; descarga o libera espacio e inténtalo nuevamente.");
            return;
        }
        listaEvidenciasTestigos = nuevasEvidencias;

        document.getElementById('testigoMesaInput').value = '';
        document.getElementById('testigoNotaInput').value = '';
        document.getElementById('testigoPuestoInput').value = '';
        cameraInput.value = '';
        galleryInput.value = '';
        listaFotosSeleccionadas = [];
        renderizarMiniaturas();

        const mensajeExito = totalFotos === 1
            ? "✅ ¡Acta E-14 guardada correctamente en este dispositivo!"
            : `✅ ¡${totalFotos} actas/fotos guardadas correctamente en este dispositivo!`;
        alert(mensajeExito);
    });
}

inicializarEventosArchivosTestigo();

/* LÓGICA DEL MAPA Y MÓDULOS DEL PMU */
document.getElementById('sidebarToggleBtn').addEventListener('click', function() {
    const sidebarGroup = document.getElementById('mainSidebar');
    const isCollapsed = sidebarGroup.classList.toggle('collapsed');
    this.setAttribute('aria-expanded', !isCollapsed);
    manejarBotonFlotanteReapertura(isCollapsed);
    setTimeout(() => { if (map) map.invalidateSize(); }, 350);
});

// Menú lateral · módulos flotantes en rail contraído y expansión fluida.
(function inicializarTransicionesMenuModulos() {
    const sidebar = document.querySelector('#mainSidebar .neo-tactile-sidebar');
    if (!sidebar || sidebar.dataset.miraDisclosureReady === 'true') return;
    sidebar.dataset.miraDisclosureReady = 'true';

    const moduleDetails = () => Array.from(sidebar.querySelectorAll(':scope .sidebar-content > details.custom-dropdown'));
    const restoreContent = details => {
        const flyout = sidebar.querySelector(':scope > .mira-module-flyout');
        const content = details?._miraDropdownContent;
        if (content && flyout?.contains(content)) {
            details.appendChild(content);
            content.classList.remove('mira-floating-content');
        }
        if (flyout) flyout.remove();
        if (details) {
            details.classList.remove('mira-floating-active');
            details.open = false;
            details.querySelector(':scope > summary')?.setAttribute('aria-expanded', 'false');
        }
    };
    const closeAllFloating = except => {
        moduleDetails().forEach(item => {
            if (item !== except && item.classList.contains('mira-floating-active')) restoreContent(item);
        });
    };
    const openFloating = details => {
        closeAllFloating(details);
        const summary = details.querySelector(':scope > summary');
        const content = details.querySelector(':scope > .dropdown-content');
        if (!summary || !content) return;
        details._miraDropdownContent = content;
        const flyout = document.createElement('div');
        flyout.className = 'mira-module-flyout';
        flyout.setAttribute('role', 'region');
        flyout.setAttribute('aria-label', summary.innerText.trim());
        flyout.appendChild(content);
        const positionFlyout = () => {
            const viewport = window.visualViewport;
            const viewportTop = viewport?.offsetTop || 0;
            const viewportHeight = viewport?.height || window.innerHeight;
            const sidebarRect = sidebar.getBoundingClientRect();
            const summaryRect = summary.getBoundingClientRect();
            const maxHeight = Math.min(Math.round(viewportHeight * .76), 720);
            flyout.style.maxHeight = maxHeight + 'px';
            const actualHeight = Math.min(Math.max(flyout.scrollHeight, 1), maxHeight);
            const preferredTop = summaryRect.top - sidebarRect.top - 8;
            const maxTop = Math.max(8, viewportTop + viewportHeight - actualHeight - 10 - sidebarRect.top);
            flyout.style.top = Math.max(8, Math.min(preferredTop, maxTop)) + 'px';
        };
        positionFlyout();
        flyout._miraPosition = positionFlyout;
        sidebar.appendChild(flyout);
        content.classList.add('mira-floating-content');
        details.classList.add('mira-floating-active');
        details.open = true;
        summary.setAttribute('aria-expanded', 'true');
        requestAnimationFrame(() => flyout.classList.add('is-visible'));
    };
    moduleDetails().forEach(details => {
        details.querySelector(':scope > summary')?.setAttribute('aria-expanded', String(details.open));
        details._miraDropdownContent = details.querySelector(':scope > .dropdown-content');
    });

    sidebar.addEventListener('click', event => {
        const summary = event.target.closest('.sidebar-content > details.custom-dropdown > summary');
        if (!summary || !sidebar.contains(summary)) return;
        const details = summary.parentElement;
        if (details.classList.contains('module-access-restricted')) return;
        const content = details._miraDropdownContent || details.querySelector(':scope > .dropdown-content');
        if (!content) return;
        event.preventDefault();

        const rootSidebar = document.getElementById('mainSidebar');
        const railMode = rootSidebar?.classList.contains('collapsed');
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        // Al seleccionar un módulo desde el menú completo, el rail se recoge
        // y el contenido pasa al panel flotante, igual que en la referencia.
        if (!railMode) {
            rootSidebar?.classList.add('collapsed');
            const toggle = document.getElementById('sidebarToggleBtn');
            toggle?.setAttribute('aria-expanded', 'false');
            toggle?.setAttribute('aria-label', 'Expandir menú lateral');
            if (toggle) toggle.title = 'Expandir menú';
            closeAllFloating();
            requestAnimationFrame(() => openFloating(details));
            if (typeof manejarBotonFlotanteReapertura === 'function') manejarBotonFlotanteReapertura(true);
            return;
        }

        if (railMode) {
            if (details.classList.contains('mira-floating-active')) {
                const flyout = sidebar.querySelector(':scope > .mira-module-flyout');
                if (flyout) {
                    flyout.classList.remove('is-visible');
                    window.setTimeout(() => restoreContent(details), reducedMotion ? 0 : 300);
                } else restoreContent(details);
            } else openFloating(details);
            return;
        }

        if (details.classList.contains('mira-floating-active')) restoreContent(details);
        if (!details.open) {
            moduleDetails().forEach(other => {
                if (other !== details) {
                    other.open = false;
                    other.querySelector(':scope > summary')?.setAttribute('aria-expanded', 'false');
                }
            });
            details.open = true;
            summary.setAttribute('aria-expanded', 'true');
            return;
        }

        // Cierre sin animar max-height: evita lecturas/escrituras de layout
        // y el reflow forzado que producía jank en Safari móvil.
        details.open = false;
        delete details.dataset.miraClosing;
        content.style.removeProperty('max-height');
        summary.setAttribute('aria-expanded', 'false');
    });

    // Si se contrae con un módulo abierto, se convierte en panel lateral flotante.
    document.getElementById('sidebarToggleBtn')?.addEventListener('click', () => {
        const root = document.getElementById('mainSidebar');
        requestAnimationFrame(() => {
            if (root?.classList.contains('collapsed')) {
                const opened = moduleDetails().find(item => item.open && !item.classList.contains('module-access-restricted'));
                if (opened) openFloating(opened);
            } else {
                const active = moduleDetails().find(item => item.classList.contains('mira-floating-active'));
                if (active) restoreContent(active);
            }
        });
    });
    window.addEventListener('resize', () => {
        const active = moduleDetails().find(item => item.classList.contains('mira-floating-active'));
        if (active && document.getElementById('mainSidebar')?.classList.contains('collapsed')) {
            const summary = active.querySelector(':scope > summary');
            const flyout = sidebar.querySelector(':scope > .mira-module-flyout');
            if (summary && flyout) {
                flyout._miraPosition?.();
            }
        }
    }, { passive: true });
    window.visualViewport?.addEventListener('resize', () => {
        const active = moduleDetails().find(item => item.classList.contains('mira-floating-active'));
        const flyout = sidebar.querySelector(':scope > .mira-module-flyout');
        if (active && flyout) flyout._miraPosition?.();
    }, { passive: true });
})();

function manejarBotonFlotanteReapertura(estaContraido) {
    // El botón de alternancia permanece integrado en el rail de iconos.
    // Se elimina el antiguo botón flotante para evitar duplicar controles.
    const floatBtn = document.getElementById('floatingReopenBtn');
    if (floatBtn) floatBtn.remove();
    const toggle = document.getElementById('sidebarToggleBtn');
    if (toggle) {
        toggle.setAttribute('aria-expanded', String(!estaContraido));
        toggle.setAttribute('aria-label', estaContraido ? 'Expandir menú lateral' : 'Contraer menú lateral');
        toggle.title = estaContraido ? 'Expandir menú' : 'Contraer menú';
    }
    setTimeout(() => { if (map) map.invalidateSize(); }, 380);
}

// Mantener el mapa sincronizado con el tamaño real del viewport.
if (!window.__miraMapResizeHandlersInstalled) {
    window.__miraMapResizeHandlersInstalled = true;
    const actualizarTamanoMapa = () => {
        const el = document.getElementById('map');
        if (map && el && el.clientWidth > 0 && el.clientHeight > 0) {
            map.invalidateSize({ pan: false, animate: false });
        }
    };
    window.addEventListener('resize', () => requestAnimationFrame(actualizarTamanoMapa), { passive: true });
    window.addEventListener('orientationchange', () => setTimeout(actualizarTamanoMapa, 250), { passive: true });
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) setTimeout(actualizarTamanoMapa, 180);
    });
}

function inicializarSistemaMapa() {
    // Registrar el módulo E-14 antes de cualquier retorno temprano. La función
    // está declarada dentro de este ámbito y es hoisted; así también queda
    // disponible cuando Leaflet ya creó el mapa en una sesión anterior.
    if (!window.__MIRA_E14_INITIALIZED__) {
        try {
            inicializarModuloTestigosPMU();
            window.__MIRA_E14_INITIALIZED__ = true;
        } catch (e14InitError) {
            console.error('[MIRA E-14] Error inicializando el módulo:', e14InitError);
            const e14Status = document.getElementById('e14CentralStatus');
            if (e14Status) e14Status.textContent = 'No se pudo inicializar la consulta E-14. Reintenta abrir el panel.';
        }
    }
    if (map) {
        asegurarRenderizadorTerritorial();
        setTimeout(() => {
            map.invalidateSize({ pan: false, animate: false });
            // Una sesión restaurada puede volver a activar el PMU sobre un mapa
            // ya creado. No omitir la carga de polígonos por el retorno temprano.
            if (!datosOriginales) {
                cargarPoligonosTerritoriales();
            } else if (typeof window.actualizarMapa === 'function') {
                window.actualizarMapa();
            }
        }, 200);
        return;
    }

    map = L.map('map', { zoomControl: false, preferCanvas: true }).setView([4.8123, -74.3542], 14);
    asegurarRenderizadorTerritorial();
    map.on('dragstart', () => { window.__MIRA_USER_MOVED_MAP = true; });

    // V39: restaurar la cartografía base satelital. Sin esta capa Leaflet deja
    // visible únicamente el fondo negro del contenedor y los polígonos encima.
    const mapaBaseSatelital = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 19, attribution: 'Tiles © Esri' }
    );
    mapaBaseSatelital.addTo(map);
    window.MIRA_MAPA_BASE = mapaBaseSatelital;

    aplicarTema(currentTheme);

    puestosLayerGroup.addTo(map);
    searchMarkersGroup.addTo(map);
    miraMarkersGroup.addTo(map);

    function colapsarPanelesDeFiltros() {
        // Cierra los desplegables del menú lateral para que la ficha tenga prioridad visual.
        document.querySelectorAll('.neo-tactile-sidebar details.custom-dropdown[open]').forEach(panel => {
            panel.open = false;
        });
    }

    function restablecerFiltrosTerritorialesActivos() {
        const modoPuestos = document.getElementById('territoryModePuestos');
        if (modoPuestos && modoPuestos.checked) {
            restablecerFiltrosPuestos();
            return;
        }
        const resetBarrios = document.getElementById('reset-barrios-filters');
        if (resetBarrios) resetBarrios.click();
    }

    document.getElementById('closeFloatingWidget').addEventListener('click', function() {
        const ficha = document.getElementById('floatingPuestoWidget');
        if (ficha) ficha.classList.add('hidden');
        restablecerFiltrosTerritorialesActivos();
        colapsarPanelesDeFiltros();
    });

    window.actualizarMapa = function() {
        if (!datosOriginales || !map) return;
        if (geojsonLayer && map.hasLayer(geojsonLayer)) map.removeLayer(geojsonLayer);
        poligonosPorNombre = Object.create(null);

        const territoryLayerOptions = {
            pane: 'overlayPane',
            filter: function(feature) {
                const index = datosOriginales.features.indexOf(feature);
                const nombre = obtenerNombreBarrio(feature, index);
                return barriosFiltroEstado[nombre] !== false;
            },
            style: function(feature) {
                const estilo = feature.properties?.estilo_kml || {};
                const color = estilo.fill || estilo.line || '#0891B2';
                const nombreFeature = obtenerNombreBarrio(feature, datosOriginales.features.indexOf(feature));
                const seleccionado = nombreFeature === poligonoSeleccionadoNombre || poligonosCoincidenciaActiva.has(nombreFeature);
                return {
                    color: seleccionado ? '#FFFFFF' : (estilo.line || color),
                    weight: seleccionado ? 3.5 : 1.65,
                    opacity: Math.max(0.85, estilo.lineOpacity || 1),
                    fillColor: color,
                    fillOpacity: seleccionado ? 0.58 : Math.max(0.36, Math.min(0.52, (estilo.fillOpacity || 0.30) * 1.7)),
                    lineJoin: 'round'
                };
            },
            onEachFeature: function(feature, layer) {
                const index = datosOriginales.features.indexOf(feature);
                const nombre = obtenerNombreBarrio(feature, index);
                const estilo = feature.properties?.estilo_kml || {};
                const color = estilo.fill || estilo.line || '#0891B2';
                poligonosPorNombre[nombre] = layer;
                const construirFichaPopup = () => `
                    <div style="min-width:240px;max-width:310px;font-family:system-ui,sans-serif;color:#172033">
                      <strong style="display:block;font-size:14px;margin-bottom:9px">${escapeActivityHtml(nombre)}</strong>
                      <div style="font-size:12px;line-height:1.65">
                        <div><b>Líder del barrio:</b> <span>${escapeActivityHtml(feature.properties?.lider || feature.properties?.LIDER || 'Por registrar')}</span></div>
                        <div><b>JAC:</b> <span>${escapeActivityHtml(feature.properties?.jac || feature.properties?.JAC || 'Por registrar')}</span></div>
                        <div style="margin-top:6px"><b>Actividad del partido:</b><br><span>${htmlResumenActividad(nombre, 'partido')}</span></div>
                        <div style="margin-top:6px"><b>Actividad concejal:</b><br><span>${htmlResumenActividad(nombre, 'concejal')}</span></div>
                      </div>
                      <div style="font-size:10px;color:#64748b;margin-top:8px">Los registros del partido y de la concejal se mantienen separados.</div>
                    </div>`;
                layer.bindTooltip(nombre, { sticky: true, direction: 'top', opacity: 0.98, className: 'leaflet-tooltip-barrio' });
                // La ficha completa se muestra en el panel lateral; no abrimos popup sobre el polígono.
                layer.on('mouseover', function() {
                    const isSelected = poligonoSeleccionadoNombre === nombre || poligonosCoincidenciaActiva.has(nombre);
                    layer.setStyle({ color: '#FFFFFF', weight: isSelected ? 4 : 2.8, fillOpacity: isSelected ? 0.62 : 0.52 });
                    if (layer.bringToFront) layer.bringToFront();
                });
                layer.on('mouseout', function() {
                    const isSelected = poligonoSeleccionadoNombre === nombre || poligonosCoincidenciaActiva.has(nombre);
                    layer.setStyle({
                        color: isSelected ? '#FFFFFF' : (estilo.line || color),
                        weight: isSelected ? 3.5 : 1.65,
                        opacity: Math.max(0.85, estilo.lineOpacity || 1),
                        fillColor: color,
                        fillOpacity: isSelected ? 0.58 : Math.max(0.36, Math.min(0.52, (estilo.fillOpacity || 0.30) * 1.7)),
                        lineJoin: 'round'
                    });
                });
                layer.on('click', function() {
                    seleccionarPoligonoTerritorial(nombre, false);
                    mostrarFichaBarrio(feature, nombre);
                });
            }
        };

        let territoryRenderer = asegurarRenderizadorTerritorial();
        let territoryRendererMode = 'svg';
        if (!territoryRenderer) {
            territoryRenderer = asegurarRenderizadorTerritorialCanvas();
            territoryRendererMode = 'canvas';
        }
        geojsonLayer = L.geoJSON(datosOriginales, { ...territoryLayerOptions, renderer: territoryRenderer });
        if (poligonosKmlVisibles) geojsonLayer.addTo(map);

        let svgNode = territoryRendererMode === 'svg' ? territoryRenderer?._container : null;
        let svgPathCount = svgNode?.querySelectorAll ? svgNode.querySelectorAll('path').length : 0;
        if (poligonosKmlVisibles && territoryRendererMode === 'svg' && svgPathCount === 0) {
            if (map.hasLayer(geojsonLayer)) map.removeLayer(geojsonLayer);
            territoryRenderer = asegurarRenderizadorTerritorialCanvas();
            territoryRendererMode = 'canvas';
            geojsonLayer = L.geoJSON(datosOriginales, { ...territoryLayerOptions, renderer: territoryRenderer });
            geojsonLayer.addTo(map);
        }

        const renderedLayers = geojsonLayer.getLayers();
        const territorialBounds = geojsonLayer.getBounds();
        const boundsValid = Boolean(territorialBounds && territorialBounds.isValid());
        const layerAttached = Boolean(map && map.hasLayer(geojsonLayer));
        const activeRendererNode = territoryRenderer?._container;
        const rendererReady = territoryRendererMode === 'svg'
            ? svgPathCount > 0
            : Boolean(activeRendererNode && activeRendererNode.tagName === 'CANVAS' && activeRendererNode.width > 0 && activeRendererNode.height > 0);
        if (!renderedLayers.length || !boundsValid) {
            throw new Error('La capa territorial se creó sin entidades o sin límites geográficos válidos.');
        }
        if (poligonosKmlVisibles && !layerAttached) {
            throw new Error('Leaflet creó los polígonos, pero no incorporó la capa al mapa.');
        }
        if (poligonosKmlVisibles && !rendererReady) {
            throw new Error('Leaflet recibió los polígonos, pero no pudo dibujarlos con SVG ni Canvas.');
        }
        window.MIRA_TERRITORIO_DIAGNOSTICO = {
            estado: poligonosKmlVisibles ? 'renderizado' : 'capa_oculta_por_control',
            fuente: window.MIRA_TERRITORIO_DIAGNOSTICO?.fuente || null,
            entidadesGeoJSON: datosOriginales.features.length,
            capasLeaflet: renderedLayers.length,
            limitesValidos: boundsValid,
            capaAgregadaAlMapa: layerAttached,
            trazadosSVG: svgPathCount,
            renderizador: territoryRendererMode,
            tamanoMapa: map ? { ancho: map.getSize().x, alto: map.getSize().y } : null,
            fecha: new Date().toISOString()
        };
        // Puente de sincronización para el motor 3D experimental. Leaflet sigue
        // siendo el renderizador principal; el motor 3D recibe el mismo GeoJSON
        // y el mismo estado de filtros/selección, sin duplicar ni alterar datos.
        window.dispatchEvent(new CustomEvent('mira:territory-render', {
            detail: {
                data: datosOriginales,
                filters: { ...barriosFiltroEstado },
                selected: poligonoSeleccionadoNombre,
                matches: Array.from(poligonosCoincidenciaActiva),
                visible: poligonosKmlVisibles
            }
        }));
    };


    // La cartografía se agenda antes de los módulos secundarios para que
    // un fallo de InfoMIRA o Dashboard no impida cargar los barrios.
    window.MIRA_RECARGAR_POLIGONOS = cargarPoligonosTerritoriales;
    window.MIRA_TERRITORIO_DIAGNOSTICO = {
        estado: 'programado',
        fuente: null,
        entidadesGeoJSON: 0,
        capasLeaflet: 0,
        limitesValidos: false,
        capaAgregadaAlMapa: false,
        trazadosSVG: 0,
        fecha: new Date().toISOString()
    };
    setTimeout(() => cargarPoligonosTerritoriales(), 0);

    // Selector de vistas del módulo unificado Barrios y puestos.
    const territoryModeBarrios = document.getElementById('territoryModeBarrios');
    const territoryModePuestos = document.getElementById('territoryModePuestos');
    const territoryBarriosPanel = document.getElementById('territoryBarriosPanel');
    const territoryPuestosPanel = document.getElementById('territoryPuestosPanel');
    function cambiarVistaTerritorial(modo) {
        if (territoryBarriosPanel) territoryBarriosPanel.hidden = modo !== 'barrios';
        if (territoryPuestosPanel) territoryPuestosPanel.hidden = modo !== 'puestos';
        // Al entrar a cada vista se conserva su estado de filtros y se refresca su capa.
        if (modo === 'puestos') {
            cargarPuestosEnMapa();
        } else if (typeof window.actualizarMapa === 'function') {
            window.actualizarMapa();
        }
    }
    [territoryModeBarrios, territoryModePuestos].forEach(control => {
        if (control && !control.dataset.modeBound) {
            control.dataset.modeBound = '1';
            control.addEventListener('change', () => { if (control.checked) cambiarVistaTerritorial(control.value); });
        }
    });
    cambiarVistaTerritorial('barrios');

    // Inicializar los módulos que no dependen de que exista la base de electores.
    // Antes se inicializaban dentro del fetch; si el JSON no estaba disponible,
    // el panel E-14 y los listeners de los filtros nunca se activaban.
    generarListaPuestos();
    cargarPuestosEnMapa(); // muestra los puestos conocidos incluso sin la base de personas
    inicializarModuloInfoMIRA();

    actualizarDashboardKPIs();

    // La base de electores no forma parte de esta distribución independiente.
    // Se mantiene vacía hasta conectar una fuente de datos autorizada.
    baseVotantes = [];

    // Carga robusta de la cartografía territorial. El archivo contiene los
    // polígonos y coordenadas oficiales aportados; no se generan coordenadas
    // aproximadas ni se sustituye la geometría por marcadores.
    async function cargarPoligonosTerritoriales() {
        window.MIRA_TERRITORIO_DIAGNOSTICO = {
            ...(window.MIRA_TERRITORIO_DIAGNOSTICO || {}),
            estado: 'descargando',
            fecha: new Date().toISOString(),
            error: null
        };
        const container = document.getElementById('barrios-checkbox-container');
        if (container) container.innerHTML = '<p class="loading-text">Cargando sectores y geometrías territoriales…</p>';

        const fuentes = [
            new URL('./barrios_poligonos_kml_aportado.geojson?v=20261114-territory-svg-recovery-2', document.baseURI).href,
            new URL('./barrios_poligonos_kml_aportado.geojson', document.baseURI).href
        ];
        const errores = [];
        let data = null;
        let fuenteCargada = '';

        for (const url of fuentes) {
            try {
                const response = await fetch(url, { cache: 'no-store' });
                if (!response.ok) throw new Error('HTTP ' + response.status);
                const candidate = await response.json();
                if (!candidate || candidate.type !== 'FeatureCollection' || !Array.isArray(candidate.features) || !candidate.features.length) {
                    throw new Error('El archivo no contiene un FeatureCollection válido');
                }
                const validFeatures = candidate.features.filter(feature =>
                    feature && feature.geometry && Array.isArray(feature.geometry.coordinates) &&
                    feature.geometry.coordinates.length && feature.properties
                );
                if (!validFeatures.length) throw new Error('No se encontraron geometrías con coordenadas');
                if (validFeatures.length !== candidate.features.length) {
                    console.warn('[MIRA] Hay sectores sin geometría válida:', candidate.features.length - validFeatures.length);
                }
                data = { ...candidate, features: validFeatures };
                fuenteCargada = url;
                break;
            } catch (error) {
                errores.push(url + ' → ' + (error.message || error));
                console.warn('[MIRA] Fuente territorial no disponible:', url, error);
            }
        }

        if (!data) {
            const detail = errores.join(' | ');
            window.MIRA_TERRITORIO_DIAGNOSTICO = {
                ...(window.MIRA_TERRITORIO_DIAGNOSTICO || {}),
                estado: 'error_descarga',
                errores,
                fecha: new Date().toISOString()
            };
            console.error('[MIRA] No fue posible cargar la cartografía territorial:', detail);
            if (container) {
                container.innerHTML = '<div class="loading-text" role="alert"><strong>No se pudieron cargar los barrios.</strong><p>La cartografía no se ha eliminado. Comprueba la conexión y vuelve a intentarlo.</p><button type="button" id="retryTerritoryGeoJSON" class="territory-reset-icon">Reintentar carga</button></div>';
                document.getElementById('retryTerritoryGeoJSON')?.addEventListener('click', cargarPoligonosTerritoriales);
            }
            return;
        }

        datosOriginales = data;
        window.MIRA_TERRITORIO_DIAGNOSTICO = {
            ...(window.MIRA_TERRITORIO_DIAGNOSTICO || {}),
            estado: 'datos_descargados',
            fuente: fuenteCargada,
            entidadesGeoJSON: data.features.length,
            tiposGeometria: [...new Set(data.features.map(feature => feature.geometry?.type || 'sin_geometria'))],
            fecha: new Date().toISOString()
        };
        if (map) map.invalidateSize({ pan: false, animate: false });
        barriosFiltroEstado = Object.create(null);
        data.features.forEach((feature, index) => {
            barriosFiltroEstado[obtenerNombreBarrio(feature, index)] = true;
        });
        poligonoSeleccionadoNombre = null;
        poligonosCoincidenciaActiva = new Set();

        try {
            generarListaBarrios();
            window.actualizarMapa();
            if (!window.__MIRA_INITIAL_TERRITORY_FIT_DONE && map && geojsonLayer) {
                const initialBounds = geojsonLayer.getBounds();
                if (initialBounds && initialBounds.isValid()) {
                    const mobileMap = window.matchMedia('(max-width: 600px)').matches;
                    map.fitBounds(initialBounds, mobileMap
                        ? { padding: [22, 22], maxZoom: 14 }
                        : window.miraFitOptions(14));
                    window.__MIRA_INITIAL_TERRITORY_FIT_DONE = true;
                }
            }
            console.info('[MIRA] Cartografía territorial cargada:', {
                sectores: data.features.length,
                geometrias: data.features.filter(f => f.geometry && f.geometry.coordinates?.length).length,
                fuente: fuenteCargada
            });
        } catch (error) {
            window.MIRA_TERRITORIO_DIAGNOSTICO = {
                ...(window.MIRA_TERRITORIO_DIAGNOSTICO || {}),
                estado: 'error_renderizado',
                error: error?.message || String(error),
                fecha: new Date().toISOString()
            };
            console.error('[MIRA] El GeoJSON se descargó, pero falló el renderizado avanzado:', error);

            // Recuperación de producción: si falla la lista o el renderizador avanzado,
            // dibujar la geometría con el estilo nativo mínimo de Leaflet para no dejar
            // el mapa sin barrios.
            let fallbackRendered = false;
            try {
                if (geojsonLayer && map && map.hasLayer(geojsonLayer)) map.removeLayer(geojsonLayer);
                const recoveryRenderer = asegurarRenderizadorTerritorialCanvas();
                geojsonLayer = L.geoJSON(data, {
                    pane: 'overlayPane',
                    renderer: recoveryRenderer,
                    style: () => ({
                        color: '#8B5CF6',
                        weight: 1.7,
                        opacity: 0.95,
                        fillColor: '#8B5CF6',
                        fillOpacity: 0.28
                    })
                });
                if (poligonosKmlVisibles) geojsonLayer.addTo(map);
                const fallbackBounds = geojsonLayer.getBounds();
                if (fallbackBounds && fallbackBounds.isValid()) {
                    map.fitBounds(fallbackBounds, window.matchMedia('(max-width: 600px)').matches
                        ? { padding: [22, 22], maxZoom: 14 }
                        : window.miraFitOptions(14));
                }
                fallbackRendered = true;
                window.MIRA_TERRITORIO_DIAGNOSTICO = {
                    ...(window.MIRA_TERRITORIO_DIAGNOSTICO || {}),
                    estado: 'renderizado_recuperacion',
                    capasLeaflet: geojsonLayer.getLayers().length,
                    capaAgregadaAlMapa: map.hasLayer(geojsonLayer),
                    limitesValidos: fallbackBounds.isValid(),
                    trazadosSVG: miraTerritorySvgRenderer?._container?.querySelectorAll?.('path')?.length || 0,
                    error: error?.message || String(error),
                    fecha: new Date().toISOString()
                };
                console.warn('[MIRA] Se activó el renderizado territorial de recuperación.');
            } catch (fallbackError) {
                console.error('[MIRA] También falló el renderizado territorial de recuperación:', fallbackError);
            }

            if (container) {
                const detail = error && error.message ? error.message : String(error || 'Error desconocido');
                container.innerHTML = '<div class="territory-load-error" role="alert"><strong>' +
                    (fallbackRendered ? 'Los barrios ya están visibles en el mapa, pero falló la lista o el estilo avanzado.' : 'Los barrios se descargaron, pero no fue posible dibujarlos.') +
                    '</strong><p>' + (fallbackRendered ? 'Puedes seguir usando el mapa. El detalle del problema queda registrado para corregirlo.' : 'La geometría está disponible; revisaremos el error de visualización.') +
                    '</p><code class="territory-error-detail"></code><button type="button" id="retryTerritoryGeoJSON" class="territory-retry-button">Reintentar carga</button></div>';
                const detailNode = container.querySelector('.territory-error-detail');
                if (detailNode) detailNode.textContent = detail;
                document.getElementById('retryTerritoryGeoJSON')?.addEventListener('click', cargarPoligonosTerritoriales);
            }
        }
    }
    function obtenerNombreBarrio(feature, index) {
        if (feature && feature.properties) {
            return feature.properties.nombre || feature.properties.Barrio || `Sector ${index + 1}`;
        }
        return `Sector ${index + 1}`;
    }

    function normalizarBusquedaTerritorial(valor) {
        return String(valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').trim();
    }

    function generarListaBarrios() {
        const container = document.getElementById('barrios-checkbox-container');
        const searchInput = document.getElementById('barriosSearchInput');
        const selectAll = document.getElementById('select-all-barrios');
        const toggleLayer = document.getElementById('toggle-poligonos-kml');
        const resetFilters = document.getElementById('reset-barrios-filters');
        if (!container || !datosOriginales || !datosOriginales.features) return;

        function renderBarrios(filtro = '') {
            container.innerHTML = '';
            const query = normalizarBusquedaTerritorial(filtro);
            const matches = datosOriginales.features.map((feature, index) => ({
                feature,
                nombre: obtenerNombreBarrio(feature, index),
                index
            })).filter(item => !query || normalizarBusquedaTerritorial(item.nombre).includes(query));

            matches.forEach(item => {
                const { nombre } = item;
                const row = document.createElement('div');
                row.className = 'territory-filter-row';
                const label = document.createElement('label');
                const checkbox = document.createElement('input');
                checkbox.type = 'checkbox';
                checkbox.className = 'chk-barrio';
                checkbox.dataset.nombre = nombre;
                checkbox.checked = barriosFiltroEstado[nombre] !== false;
                const name = document.createElement('span');
                name.className = 'territory-filter-name';
                name.textContent = nombre;
                label.append(checkbox, name);
                checkbox.addEventListener('change', () => {
                    barriosFiltroEstado[nombre] = checkbox.checked;
                    if (!checkbox.checked && poligonoSeleccionadoNombre === nombre) poligonoSeleccionadoNombre = null;
                    if (!checkbox.checked) poligonosCoincidenciaActiva.delete(nombre);
                    actualizarMapa();
                });
                label.addEventListener('dblclick', e => { e.preventDefault(); seleccionarPoligonoTerritorial(nombre, true); });
                const selectBtn = document.createElement('button');
                selectBtn.type = 'button';
                selectBtn.className = 'territory-select-btn';
                selectBtn.textContent = 'Ver';
                selectBtn.title = 'Centrar el mapa y abrir la ficha de ' + nombre;
                selectBtn.addEventListener('click', () => seleccionarPoligonoTerritorial(nombre, true));
                row.append(label, selectBtn);
                container.appendChild(row);
            });
            if (!container.children.length) {
                container.innerHTML = '<p class="loading-text">No se encontraron sectores con ese nombre.</p>';
            }
        }

        renderBarrios(searchInput ? searchInput.value : '');

        if (searchInput && !searchInput.dataset.v10Bound) {
            searchInput.dataset.v10Bound = '1';
            searchInput.addEventListener('input', () => {
                const query = normalizarBusquedaTerritorial(searchInput.value);
                poligonoSeleccionadoNombre = null;
                poligonosCoincidenciaActiva = new Set();
                if (!query) {
                    datosOriginales.features.forEach((feature, index) => {
                        barriosFiltroEstado[obtenerNombreBarrio(feature, index)] = true;
                    });
                    if (selectAll) selectAll.checked = true;
                } else {
                    // Búsqueda dinámica: todos los nombres que coincidan quedan seleccionados
                    // y visibles; el resto se oculta hasta limpiar/restablecer la búsqueda.
                    datosOriginales.features.forEach((feature, index) => {
                        const nombre = obtenerNombreBarrio(feature, index);
                        const coincide = normalizarBusquedaTerritorial(nombre).includes(query);
                        barriosFiltroEstado[nombre] = coincide;
                        if (coincide) poligonosCoincidenciaActiva.add(nombre);
                    });
                    if (selectAll) selectAll.checked = false;
                }
                renderBarrios(searchInput.value);
                actualizarMapa();
                if (query && poligonosCoincidenciaActiva.size && map) {
                    // Construir los límites directamente desde las geometrías coincidentes para
                    // que el foco funcione incluso al reconstruirse la capa Leaflet.
                    const bounds = L.latLngBounds([]);
                    (datosOriginales.features || []).forEach((feature, index) => {
                        const nombre = obtenerNombreBarrio(feature, index);
                        if (!poligonosCoincidenciaActiva.has(nombre)) return;
                        try {
                            const layer = L.geoJSON(feature);
                            const featureBounds = layer.getBounds();
                            if (featureBounds && featureBounds.isValid()) bounds.extend(featureBounds);
                        } catch (_) {}
                    });
                    if (bounds.isValid()) {
                        const isSingle = poligonosCoincidenciaActiva.size === 1;
                        const mobileMap = window.matchMedia('(max-width: 600px)').matches;
                        map.fitBounds(bounds, mobileMap ? { padding: [22, 64], maxZoom: isSingle ? 17 : 16 } : window.miraFitOptions(isSingle ? 17 : 16));
                    }
                }
            });
        }

        if (selectAll && !selectAll.dataset.v10Bound) {
            selectAll.dataset.v10Bound = '1';
            selectAll.addEventListener('change', () => {
                poligonoSeleccionadoNombre = null;
                poligonosCoincidenciaActiva = new Set();
                datosOriginales.features.forEach((feature, index) => {
                    barriosFiltroEstado[obtenerNombreBarrio(feature, index)] = selectAll.checked;
                });
                renderBarrios(searchInput ? searchInput.value : '');
                actualizarMapa();
            });
        }
        if (toggleLayer && !toggleLayer.dataset.v10Bound) {
            toggleLayer.dataset.v10Bound = '1';
            toggleLayer.checked = poligonosKmlVisibles;
            toggleLayer.addEventListener('change', () => {
                poligonosKmlVisibles = toggleLayer.checked;
                actualizarMapa();
            });
        }
        if (resetFilters && !resetFilters.dataset.v10Bound) {
            resetFilters.dataset.v10Bound = '1';
            resetFilters.addEventListener('click', () => {
                barriosFiltroEstado = Object.create(null);
                datosOriginales.features.forEach((feature, index) => {
                    barriosFiltroEstado[obtenerNombreBarrio(feature, index)] = true;
                });
                poligonoSeleccionadoNombre = null;
                poligonosCoincidenciaActiva = new Set();
                if (searchInput) searchInput.value = '';
                if (selectAll) selectAll.checked = true;
                if (toggleLayer) {
                    poligonosKmlVisibles = true;
                    toggleLayer.checked = true;
                }
                const widget = document.getElementById('floatingPuestoWidget');
                if (widget) widget.classList.add('hidden');
                renderBarrios('');
                actualizarMapa();
                if (map) map.setView([4.8123, -74.3542], 14);
            });
        }
    }

    function puntoEnAnillo(punto, anillo) {
        const x = punto[0], y = punto[1]; let dentro = false;
        for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
            const xi = anillo[i][0], yi = anillo[i][1], xj = anillo[j][0], yj = anillo[j][1];
            const intersecta = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-15) + xi);
            if (intersecta) dentro = !dentro;
        }
        return dentro;
    }

    function geometriaContienePunto(geometry, lon, lat) {
        if (!geometry) return false;
        const point = [lon, lat];
        if (geometry.type === 'Polygon') {
            const rings = geometry.coordinates || [];
            return !!rings.length && puntoEnAnillo(point, rings[0]) && !rings.slice(1).some(r => puntoEnAnillo(point, r));
        }
        if (geometry.type === 'MultiPolygon') {
            return (geometry.coordinates || []).some(poly => poly.length && puntoEnAnillo(point, poly[0]) && !poly.slice(1).some(r => puntoEnAnillo(point, r)));
        }
        return false;
    }

    function encontrarPoligonoDePuesto(puesto) {
        if (!datosOriginales || !puesto) return null;
        const lon = Number(puesto.lon);
        const lat = Number(puesto.lat);
        const feature = datosOriginales.features.find(f => geometriaContienePunto(f.geometry, lon, lat));
        if (feature) {
            const idx = datosOriginales.features.indexOf(feature);
            return { feature, nombre: obtenerNombreBarrio(feature, idx), aproximado: false, distanciaMetros: 0 };
        }

        // Fallback para puestos ubicados justo fuera de un límite dibujado manualmente.
        // Busca el centro geométrico más cercano, con un umbral conservador de 250 m.
        // La relación se marca como aproximada y no se presenta como límite oficial.
        const centroideAproximado = geometry => {
            const rings = [];
            if (geometry?.type === 'Polygon') (geometry.coordinates || []).forEach(r => rings.push(r));
            if (geometry?.type === 'MultiPolygon') (geometry.coordinates || []).forEach(poly => (poly || []).forEach(r => rings.push(r)));
            const pts = rings[0] || [];
            if (!pts.length) return null;
            const usable = pts.slice(0, -1);
            if (!usable.length) return null;
            return [usable.reduce((sum, c) => sum + Number(c[0]), 0) / usable.length,
                    usable.reduce((sum, c) => sum + Number(c[1]), 0) / usable.length];
        };
        const distanciaMetros = (aLon, aLat, bLon, bLat) => {
            const dy = (aLat - bLat) * 111320;
            const dx = (aLon - bLon) * 111320 * Math.cos((aLat * Math.PI) / 180);
            return Math.sqrt(dx * dx + dy * dy);
        };
        let mejor = null;
        datosOriginales.features.forEach((f, idx) => {
            const c = centroideAproximado(f.geometry);
            if (!c) return;
            const distancia = distanciaMetros(lon, lat, c[0], c[1]);
            if (!mejor || distancia < mejor.distanciaMetros) {
                mejor = { feature: f, nombre: obtenerNombreBarrio(f, idx), aproximado: true, distanciaMetros: distancia };
            }
        });
        return mejor && mejor.distanciaMetros <= 250 ? mejor : null;
    }

    function seleccionarPoligonoTerritorial(nombre, abrirFicha = true) {
        if (!datosOriginales || !map) return null;
        const feature = datosOriginales.features.find((f, i) => obtenerNombreBarrio(f, i) === nombre);
        if (!feature) return null;
        // La acción Ver o la selección desde el mapa aísla un solo polígono.
        datosOriginales.features.forEach((f, i) => {
            const n = obtenerNombreBarrio(f, i);
            barriosFiltroEstado[n] = n === nombre;
        });
        const searchInput = document.getElementById('barriosSearchInput');
        const selectAll = document.getElementById('select-all-barrios');
        if (selectAll) selectAll.checked = false;
        document.querySelectorAll('.chk-barrio').forEach(chk => { chk.checked = chk.dataset.nombre === nombre; });
        poligonoSeleccionadoNombre = nombre;
        poligonosCoincidenciaActiva = new Set([nombre]);
        actualizarMapa();
        // actualiza lista si el nombre elegido estaba fuera del filtro de búsqueda
        if (searchInput && searchInput.value && !nombre.toLocaleLowerCase('es').includes(searchInput.value.trim().toLocaleLowerCase('es'))) {
            searchInput.value = '';
            generarListaBarrios();
        }
        const activeCheckbox = Array.from(document.querySelectorAll('.chk-barrio')).find(c => c.dataset.nombre === nombre);
        if (activeCheckbox) activeCheckbox.checked = true;
        const layer = poligonosPorNombre[nombre];
        if (layer && geojsonLayer && map.hasLayer(geojsonLayer)) {
            const bounds = layer.getBounds();
            if (bounds && bounds.isValid()) map.fitBounds(bounds, { padding: [70, 70], maxZoom: 17 });
            layer.setStyle({ color: '#FFFFFF', weight: 3.5, fillOpacity: 0.58, dashArray: null });
        }
        // La ficha no debe depender de que Leaflet encuentre la capa visible tras
        // reconstruir el GeoJSON. Abrirla siempre que la acción lo solicite.
        if (abrirFicha) mostrarFichaBarrio(feature, nombre);
        return { feature, nombre };
    }

    // API pública mínima para que el mapa 3D reutilice las acciones territoriales
    // ya existentes (selección, ficha y filtros), sin replicar su lógica.
    window.MIRA_MAP3D_BRIDGE = {
        selectTerritory: (nombre) => seleccionarPoligonoTerritorial(nombre, true),
        getView: () => map ? { center: map.getCenter(), zoom: map.getZoom() } : null
    };

    function aplicarFiltroTerritorialDesdePuestos(puestosSeleccionados, aislar = true) {
        if (!datosOriginales || !Array.isArray(datosOriginales.features)) return;
        const nombres = new Set();
        puestosSeleccionados.forEach(puesto => {
            const encontrado = encontrarPoligonoDePuesto(puesto);
            if (encontrado && encontrado.nombre) nombres.add(encontrado.nombre);
        });

        // Al seleccionar puestos, aislar exclusivamente los polígonos asociados.
        // Si la relación procede del fallback por proximidad, se trata como aproximada.
        if (aislar) {
            datosOriginales.features.forEach((feature, index) => {
                const nombre = obtenerNombreBarrio(feature, index);
                barriosFiltroEstado[nombre] = nombres.has(nombre);
            });
            poligonoSeleccionadoNombre = nombres.size === 1 ? Array.from(nombres)[0] : null;
            poligonosCoincidenciaActiva = new Set(nombres);
            if (typeof window.actualizarMapa === 'function') window.actualizarMapa();

            const bounds = L.latLngBounds([]);
            nombres.forEach(nombre => {
                const layer = poligonosPorNombre[nombre];
                if (layer && layer.getBounds && layer.getBounds().isValid()) bounds.extend(layer.getBounds());
            });
            if (bounds.isValid() && map) map.fitBounds(bounds, { padding: [55, 55], maxZoom: 17 });
            nombres.forEach(nombre => {
                const layer = poligonosPorNombre[nombre];
                if (layer && layer.setStyle) layer.setStyle({ color: '#FFFFFF', weight: 4, fillOpacity: 0.62 });
            });
        }
        return nombres;
    }

    function restablecerFiltrosPuestos() {
        const searchInput = document.getElementById('puestosSearchInput');
        const selectAll = document.getElementById('select-all-puestos');
        if (searchInput) searchInput.value = '';
        const zonaFilter = document.getElementById('filtroZonaPuestos');
        const numeroFilter = document.getElementById('filtroNumeroPuesto');
        if (zonaFilter) zonaFilter.value = '';
        if (numeroFilter) numeroFilter.value = '';
        puestosFiltroEstado = Object.create(null);
        listaPuestosVotacion.forEach(puesto => { puestosFiltroEstado[puesto.id] = true; });
        if (selectAll) selectAll.checked = true;
        if (datosOriginales && Array.isArray(datosOriginales.features)) {
            barriosFiltroEstado = Object.create(null);
            datosOriginales.features.forEach((feature, index) => {
                barriosFiltroEstado[obtenerNombreBarrio(feature, index)] = true;
            });
            poligonoSeleccionadoNombre = null;
            poligonosCoincidenciaActiva = new Set();
            if (typeof window.actualizarMapa === 'function') window.actualizarMapa();
        }
        generarListaPuestos();
        if (map) map.setView([4.8123, -74.3542], 14);
    }

    function generarListaPuestos() {
        const container = document.getElementById('puestos-checkbox-container');
        const searchInput = document.getElementById('puestosSearchInput');
        const resetBtn = document.getElementById('resetPuestosFiltersBtn');
        const selectAll = document.getElementById('select-all-puestos');
        const zonaFilter = document.getElementById('filtroZonaPuestos');
        const numeroFilter = document.getElementById('filtroNumeroPuesto');
        if (!container) return;

        function renderPuestos(filtro = "") {
            container.innerHTML = '';
            const query = normalizarBusquedaTerritorial(filtro);
            const zonaElegida = zonaFilter ? zonaFilter.value : '';
            const numeroElegido = numeroFilter ? numeroFilter.value : '';
            const coincidencias = listaPuestosVotacion.filter(puesto => {
                const texto = normalizarBusquedaTerritorial(`${puesto.nombre} ${puesto.direccion} zona ${puesto.zona} puesto ${puesto.numero}`);
                return (!query || texto.includes(query)) && (!zonaElegida || String(puesto.zona) === zonaElegida) && (!numeroElegido || String(puesto.numero) === numeroElegido);
            });

            listaPuestosVotacion.forEach(puesto => {
                const coincide = coincidencias.some(p => p.id === puesto.id);
                if (!coincide) return;

                const estaActivo = puestosFiltroEstado[puesto.id] !== false;
                const itemDiv = document.createElement('div');
                itemDiv.className = 'puesto-list-item';
                itemDiv.innerHTML = `
                    <label style="display:flex; align-items:center; gap:8px; cursor:pointer; flex:1; min-width:0; margin:0;">
                        <input type="checkbox" class="chk-puesto" data-id="${puesto.id}" ${estaActivo ? 'checked' : ''}>
                        <span class="puesto-name-clickable" title="${puesto.nombre}">Z${puesto.zona} · P${puesto.numero} — ${puesto.nombre}</span>
                    </label>
                    <button type="button" class="puesto-zoom-btn" title="Ver ficha y barrio asociado en el mapa" style="background:transparent; border:none; color:var(--cyan-tactile); cursor:pointer; font-size:0.9rem; padding:2px 4px; flex-shrink:0;">📍</button>
                `;
                container.appendChild(itemDiv);

                const chk = itemDiv.querySelector('.chk-puesto');
                function abrirDetallePuesto() {
                    if (puestosFiltroEstado[puesto.id] === false) puestosFiltroEstado[puesto.id] = true;
                    // Al elegir un puesto individual, aislar su marcador y el polígono
                    // que contiene sus coordenadas, si existe coincidencia espacial.
                    listaPuestosVotacion.forEach(p => { puestosFiltroEstado[p.id] = p.id === puesto.id; });
                    if (selectAll) selectAll.checked = false;
                    if (searchInput) searchInput.value = puesto.nombre;
                    renderPuestos(puesto.nombre);
                    cargarPuestosEnMapa();
                    const encontrado = encontrarPoligonoDePuesto(puesto);
                    aplicarFiltroTerritorialDesdePuestos([puesto], true);
                    if (map) map.setView([puesto.lat, puesto.lon], 16);
                    const votantesPuesto = baseVotantes.filter(v => coincidePuesto(v, puesto));
                    mostrarFichaPuesto(puesto, votantesPuesto);
                    if (!encontrado) {
                        console.info('No se encontró un polígono cercano al puesto:', puesto.nombre);
                    } else if (encontrado.aproximado) {
                        console.info(`Polígono cercano sugerido para ${puesto.nombre}: ${encontrado.nombre} (~${Math.round(encontrado.distanciaMetros)} m del centro geométrico; relación aproximada, validar).`);
                    }
                }

                chk.addEventListener('change', function(e) {
                    const checked = e.target.checked;
                    if (checked) {
                        // Selección explícita: aislar este puesto, manteniendo el filtro
                        // comprensible y su barrio resaltado.
                        listaPuestosVotacion.forEach(p => { puestosFiltroEstado[p.id] = p.id === puesto.id; });
                        if (selectAll) selectAll.checked = false;
                        if (searchInput) searchInput.value = puesto.nombre;
                        renderPuestos(puesto.nombre);
                        cargarPuestosEnMapa();
                        aplicarFiltroTerritorialDesdePuestos([puesto], true);
                        if (map) map.setView([puesto.lat, puesto.lon], 16);
                    } else {
                        puestosFiltroEstado[puesto.id] = false;
                        cargarPuestosEnMapa();
                    }
                });

                itemDiv.querySelector('.puesto-name-clickable').addEventListener('click', function(e) {
                    e.preventDefault();
                    abrirDetallePuesto();
                });
                itemDiv.querySelector('.puesto-zoom-btn').addEventListener('click', function(e) {
                    e.stopPropagation();
                    abrirDetallePuesto();
                });
            });

            if (!container.children.length) {
                container.innerHTML = '<p class="loading-text">No se encontraron puestos con ese nombre o dirección.</p>';
            }
            cargarPuestosEnMapa();
        }

        renderPuestos(searchInput ? searchInput.value : '');

        if (searchInput && !searchInput.dataset.v11Bound) {
            searchInput.dataset.v11Bound = '1';
            searchInput.addEventListener('input', function() {
                const query = normalizarBusquedaTerritorial(this.value);
                if (!query) {
                    restablecerFiltrosPuestos();
                    return;
                }

                // Búsqueda en vivo: selecciona todas las coincidencias de nombre/dirección.
                listaPuestosVotacion.forEach(p => {
                    const texto = normalizarBusquedaTerritorial(`${p.nombre} ${p.direccion} zona ${p.zona} puesto ${p.numero}`);
                    puestosFiltroEstado[p.id] = texto.includes(query) && (!zonaFilter || !zonaFilter.value || String(p.zona) === zonaFilter.value) && (!numeroFilter || !numeroFilter.value || String(p.numero) === numeroFilter.value);
                });
                if (selectAll) selectAll.checked = false;
                renderPuestos(this.value);
                const matches = listaPuestosVotacion.filter(p => puestosFiltroEstado[p.id] !== false);
                aplicarFiltroTerritorialDesdePuestos(matches, true);
                if (matches.length === 1) {
                    const p = matches[0];
                    if (map) map.setView([p.lat, p.lon], 16);
                }
            });
        }

        [zonaFilter, numeroFilter].forEach(control => {
            if (control && !control.dataset.v12Bound) {
                control.dataset.v12Bound = '1';
                control.addEventListener('change', () => {
                    const q = normalizarBusquedaTerritorial(searchInput ? searchInput.value : '');
                    listaPuestosVotacion.forEach(p => {
                        const t = normalizarBusquedaTerritorial(`${p.nombre} ${p.direccion} zona ${p.zona} puesto ${p.numero}`);
                        puestosFiltroEstado[p.id] = (!q || t.includes(q)) && (!zonaFilter || !zonaFilter.value || String(p.zona) === zonaFilter.value) && (!numeroFilter || !numeroFilter.value || String(p.numero) === numeroFilter.value);
                    });
                    if (selectAll) selectAll.checked = false;
                    renderPuestos(searchInput ? searchInput.value : '');
                    const matches = listaPuestosVotacion.filter(p => puestosFiltroEstado[p.id] !== false);
                    aplicarFiltroTerritorialDesdePuestos(matches, true);
                    if (matches.length === 1 && map) map.setView([matches[0].lat, matches[0].lon], 16);
                });
            }
        });

        if (resetBtn && !resetBtn.dataset.v11Bound) {
            resetBtn.dataset.v11Bound = '1';
            resetBtn.addEventListener('click', restablecerFiltrosPuestos);
        }

        if (selectAll && !selectAll.dataset.v11Bound) {
            selectAll.dataset.v11Bound = '1';
            selectAll.addEventListener('change', function() {
                const isChecked = this.checked;
                listaPuestosVotacion.forEach(p => { puestosFiltroEstado[p.id] = isChecked; });
                if (isChecked) {
                    if (datosOriginales && Array.isArray(datosOriginales.features)) {
                        barriosFiltroEstado = Object.create(null);
                        datosOriginales.features.forEach((feature, index) => {
                            barriosFiltroEstado[obtenerNombreBarrio(feature, index)] = true;
                        });
                        poligonoSeleccionadoNombre = null;
                        poligonosCoincidenciaActiva = new Set();
                        if (typeof window.actualizarMapa === 'function') window.actualizarMapa();
                    }
                } else {
                    cargarPuestosEnMapa();
                }
                renderPuestos(searchInput ? searchInput.value : '');
            });
        }
    }

    function actualizarDashboardKPIs() {
        const metaEsperada = 1200;

        let lideresCount = 0;
        let activosCount = 0;
        let referidosCount = 0;

        baseVotantes.forEach(v => {
            const estado = (v.Estado || v.ESTADO || v.ROL || 'REFERIDO').toString().toUpperCase();
            if (estado.includes('LIDER') || estado.includes('LÍDER') || estado.includes('CUIDADOR')) lideresCount++;
            else if (estado.includes('ACTIVO')) activosCount++;
            else referidosCount++;
        });

        // La meta global cuenta únicamente líderes + referidos; "Activos" se mantiene como indicador independiente.
        const totalMeta = lideresCount + referidosCount;
        const porcentaje = Math.min(100, Math.round((totalMeta / metaEsperada) * 100));

        document.getElementById('kpiMetaVal').innerText = `${porcentaje}% (${totalMeta} / ${metaEsperada})`;
        document.getElementById('kpiBarFill').style.width = `${porcentaje}%`;
        document.getElementById('kpiLideres').innerText = lideresCount;
        document.getElementById('kpiActivos').innerText = activosCount;
        document.getElementById('kpiReferidos').innerText = referidosCount;
    }

    function cargarPuestosEnMapa() {
        puestosLayerGroup.clearLayers();

        listaPuestosVotacion.forEach(puesto => {
            if (puestosFiltroEstado[puesto.id] === false) return;

            const votantesPuesto = baseVotantes.filter(v => coincidePuesto(v, puesto));
            const totalVotantes = votantesPuesto.length;

            const pin3DIcon = L.divIcon({
                className: 'custom-pin-3d-wrapper',
                html: `
                    <div style="position: relative; width: 44px; height: 52px; display: flex; align-items: center; justify-content: center; cursor: pointer; filter: drop-shadow(0px 8px 16px rgba(56, 189, 248, 0.6));">
                        <svg width="44" height="52" viewBox="0 0 100 120" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <defs>
                                <linearGradient id="pinGradDark_${puesto.id}" x1="0%" y1="0%" x2="100%" y2="100%">
                                    <stop offset="0%" stop-color="#38BDF8" />
                                    <stop offset="100%" stop-color="#1D4ED8" />
                                </linearGradient>
                            </defs>
                            <path d="M50 0 C22.4 0 0 22.4 0 50 C0 80 50 120 50 120 C50 120 100 80 100 50 C100 22.4 77.6 0 50 0 Z" fill="url(#pinGradDark_${puesto.id})"/>
                            <circle cx="50" cy="46" r="30" fill="#050817" />
                        </svg>
                        
                    </div>
                `,
                iconSize: [44, 52],
                iconAnchor: [22, 52]
            });

            const marker = L.marker([puesto.lat, puesto.lon], { icon: pin3DIcon });

            marker.bindTooltip(`Zona ${puesto.zona} · Puesto ${puesto.numero}: ${puesto.nombre} (${totalVotantes} votantes)`, {
                permanent: false, direction: 'top', className: 'leaflet-tooltip-barrio'
            });

            marker.on('click', function() {
                window.miraFocusPoint(puesto.lat, puesto.lon, 16);
                const el = marker.getElement && marker.getElement();
                if (el) el.classList.add('nx-pin-selected');
                mostrarFichaPuesto(puesto, votantesPuesto);
            });

            puestosLayerGroup.addLayer(marker);
        });
    }


    /* Foco animado sobre un punto seleccionado: la cámara vuela hasta él dejando libre el lado de la ficha */
    window.miraFocusPoint = function (lat, lon, zoom) {
        try {
            const z = zoom || 16;
            const wide = window.innerWidth > 900;
            const shift = wide ? Math.min(210, window.innerWidth * 0.18) : 0;
            const pt = map.project([lat, lon], z).add([shift, wide ? 0 : window.innerHeight * 0.16]);
            const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            map.flyTo(map.unproject(pt, z), z, { animate: !reduce, duration: 0.9, easeLinearity: 0.2 });
        } catch (e) { map.setView([lat, lon], zoom || 16); }
        document.querySelectorAll('.nx-pin-selected').forEach(el => el.classList.remove('nx-pin-selected'));
    };

    async function mostrarFichaPuesto(puesto, votantes) {
        if (window.MTT_ELECTORAL_WINNERS_READY) { try { await window.MTT_ELECTORAL_WINNERS_READY; } catch (error) { console.warn('No se pudo cargar el detalle electoral:', error); } }
        colapsarPanelesDeFiltros();
        let mesasCount = {};
        votantes.forEach(v => {
            let m = v.MESA || 'S/N';
            mesasCount[m] = (mesasCount[m] || 0) + 1;
        });

        const totalMesas = Object.keys(mesasCount).length;
        const maxVotantesMesa = Math.max(...Object.values(mesasCount), 1);
        const relacionTerritorial = encontrarPoligonoDePuesto(puesto);
        if (relacionTerritorial) seleccionarPoligonoTerritorial(relacionTerritorial.nombre, false);

        const mesasOrdenadas = Object.keys(mesasCount).sort((a, b) => {
            const numA = parseInt(a, 10);
            const numB = parseInt(b, 10);
            if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
            return a.localeCompare(b);
        });

        let htmlMesas = mesasOrdenadas.map(m => {
            let pct = Math.max(14, Math.round((mesasCount[m] / maxVotantesMesa) * 100));
            return `
                <div class="dash-progress-row">
                    <div class="dash-progress-label">
                        <span>Mesa ${m}</span>
                        <strong>${mesasCount[m]} votante(s)</strong>
                    </div>
                    <div class="dash-bar-bg">
                        <div class="dash-bar-fill" style="width: ${pct}%;"></div>
                    </div>
                </div>
            `;
        }).join('');

        const buscarDatosElectorales = (data) => (data?.puestos || []).find(p => Number(p.zona) === Number(puesto.zona) && Number(p.puesto) === Number(puesto.numero));
        const datosElectorales2019 = buscarDatosElectorales(window.MTT_ELECTORAL_2019);
        const datosElectorales2023 = buscarDatosElectorales(window.MTT_ELECTORAL_2023);
        const fmtVotos = n => Number(n || 0).toLocaleString('es-CO');
        const renderGanadores = items => (!items || !items.length) ? '<span class="placeholder-text">Sin registro</span>' : items.map(item => '<span class="electoral-winner-name">' + escapeActivityHtml(item.nombre) + ' <b>' + fmtVotos(item.votos) + ' votos</b></span>').join('');
        const renderBloqueElectoral = (datos, anio) => {
            if (!datos) return '<p class="placeholder-text">No hay resultados de ' + anio + ' asociados a este código de zona y puesto.</p>';
            const winnerPost = window.MTT_ELECTORAL_WINNERS?.[String(anio)]?.puestos?.[puesto.zona + '-' + puesto.numero];
            const resumenGanadores = winnerPost
                ? '<div class="electoral-winners-grid"><div class="electoral-winner-card"><small><svg class="nx-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9H4a1 1 0 0 1-1-1V5h3M18 9h2a1 1 0 0 0 1-1V5h-3"/><path d="M6 4h12v5a6 6 0 0 1-12 0z"/><path d="M12 15v4M8 21h8"/></svg> Candidato más votado del puesto</small>' + renderGanadores(winnerPost.candidato) + '</div><div class="electoral-winner-card"><small>🏛️ Partido más votado del puesto</small>' + renderGanadores(winnerPost.partido) + '</div></div>'
                : '<p class="placeholder-text">No se encontró el detalle de candidatos y partidos para este puesto.</p>';
            const filasMesas = Object.entries(datos.detalleMesas || {}).map(([mesa,v]) => {
                const winnerMesa = winnerPost?.mesas?.[String(mesa)];
                const ganadoresMesa = winnerMesa ? '<div class="electoral-mesa-winners"><span><b>Candidato:</b> ' + renderGanadores(winnerMesa.candidato) + '</span><span><b>Partido:</b> ' + renderGanadores(winnerMesa.partido) + '</span></div>' : '';
                return '<div class="electoral-mesa-row"><strong>Mesa ' + escapeActivityHtml(mesa) + '</strong><span>Total: ' + fmtVotos(v.votosTotales) + '</span><small>Nulos ' + fmtVotos(v.votosNulos) + ' · Blanco ' + fmtVotos(v.votosBlanco) + ' · No marcados ' + fmtVotos(v.votosNoMarcados) + ' · Diana ' + fmtVotos(v.votosDiana) + '</small>' + ganadoresMesa + '</div>';
            }).join('');
            return '<details class="electoral-year-result"><summary><svg class="nx-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 12 2 2 4-4"/><path d="M5 7c0-1.1.9-2 2-2h10a2 2 0 0 1 2 2v12H5z"/><path d="M22 19H2"/></svg> Resultados electorales ' + anio + ' · Concejo</summary>' + resumenGanadores +
              '<div class="electoral-post-kpis"><div><strong>' + fmtVotos(datos.votosNulos) + '</strong><small>Votos nulos</small></div><div><strong>' + fmtVotos(datos.votosBlanco) + '</strong><small>Votos en blanco</small></div><div><strong>' + fmtVotos(datos.votosNoMarcados) + '</strong><small>No marcados</small></div><div><strong>' + fmtVotos(datos.votosDiana) + '</strong><small>Diana Marcela Morales Gutiérrez</small></div><div class="total"><strong>' + fmtVotos(datos.votosTotales) + '</strong><small>Total de votos</small></div></div>' +
              '<details class="electoral-mesa-details"><summary>Ver resultados por mesa (' + (datos.mesas || Object.keys(datos.detalleMesas || {}).length) + ')</summary><div class="electoral-mesa-list">' + filasMesas + '</div></details></details>';
        };
        const bloqueElectoral = datosElectorales2019 || datosElectorales2023 ? `
            <div class="dash-divider"></div><div class="dash-section-title"><svg class="nx-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 12 2 2 4-4"/><path d="M5 7c0-1.1.9-2 2-2h10a2 2 0 0 1 2 2v12H5z"/><path d="M22 19H2"/></svg> Historial de resultados electorales · Concejo</div>
            ${renderBloqueElectoral(datosElectorales2019,2019)}
            ${renderBloqueElectoral(datosElectorales2023,2023)}` : '<p class="placeholder-text">No hay resultados electorales asociados a este código de zona y puesto.</p>';

        const widgetContent = document.getElementById('floatingWidgetContent');
        widgetContent.innerHTML = `
            <div class="dash-header">
                <div class="dash-title-group">
                    <h3><svg class="nx-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 12 2 2 4-4"/><path d="M5 7c0-1.1.9-2 2-2h10a2 2 0 0 1 2 2v12H5z"/><path d="M22 19H2"/></svg> ${puesto.nombre}</h3>
                    <span class="dash-badge">ZONA ${puesto.zona} · PUESTO ${puesto.numero}</span>
                    <span class="dash-badge">PUESTO OFICIAL</span>
                </div>
            </div>

            <div class="dash-circles-row">
                <div class="dash-circle-item">
                    <div class="dash-circle-ring">
                        <span>${puesto.numero}</span>
                    </div>
                    <small>N.º de puesto</small>
                </div>

                <div class="dash-circle-item active">
                    <div class="dash-circle-ring primary">
                        <span>${votantes.length}</span>
                    </div>
                    <small>Inscritos</small>
                </div>

                <div class="dash-circle-item">
                    <div class="dash-circle-ring">
                        <span>${totalMesas}</span>
                    </div>
                    <small>Mesas</small>
                </div>
            </div>

            <div class="dash-divider"></div>

            <div class="dash-info-group">
                <div class="dash-info-item">
                    <span class="dash-icon"><svg class="nx-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg></span>
                    <div>
                        <small>Ubicación / Dirección</small>
                        <strong>${puesto.direccion}</strong>
                    </div>
                </div>
            </div>

            <div class="dash-divider"></div>

            <div class="dash-info-group">
                <div class="dash-info-item">
                    <span class="dash-icon"><svg class="nx-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.7 12 3l9 7.7V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/></svg></span>
                    <div>
                        <small>Barrio / sector asociado</small>
                        <strong>${relacionTerritorial ? escapeActivityHtml(relacionTerritorial.nombre) : 'No se encontró una coincidencia espacial'}</strong>
                    </div>
                </div>
            </div>

            <div class="dash-divider"></div>

            ${bloqueElectoral}

            <div class="dash-section-title">
                <span class="dash-icon"><svg class="nx-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><path d="M8 17v-6M13 17V7M18 17v-3"/></svg></span> Distribución de Censo por Mesas
            </div>
            <div class="dash-progress-container">
                ${htmlMesas || '<p class="placeholder-text" style="font-size:0.75rem; color:var(--text-muted); text-align:center; padding:10px;">Sin mesas asignadas en la base.</p>'}
            </div>

            <button id="downloadExcelBtn" class="excel-download-btn">
                📥 Descargar Reporte Excel (${votantes.length})
            </button>
        `;

        const widgetContainer = document.getElementById('floatingPuestoWidget');
        if (widgetContainer) {
            widgetContainer.dataset.kind = 'post';
            widgetContainer.classList.remove('hidden');
            widgetContainer.setAttribute('aria-live', 'polite');
        }

        document.getElementById('downloadExcelBtn').addEventListener('click', function() {
            exportarExcelPuesto(puesto, votantes);
        });
    }

    function exportarExcelPuesto(puesto, votantes) {
        if (votantes.length === 0) {
            alert("No hay votantes registrados para este puesto.");
            return;
        }

        const datosExportar = votantes.map((v, index) => ({
            "N.º": index + 1,
            "Documento": v.Documento || v.CEDULA || "",
            "Nombre Completo": v.NOMBRE || "",
            "Puesto de Votación": v['PUESTO DE VOTACION'] || puesto.nombre,
            "Mesa": v.MESA || "S/N",
            "Barrio": v.Barrio || "",
            "Líder / Cuidador": v.cuidador || v.CUIDADOR || v.LIDER || "",
            "Estado / Rol": v.Estado || v.ESTADO || v.ROL || "REFERIDO",
            "Teléfono": v['Teléfono / s'] || v.Teléfono || ""
        }));

        const worksheet = XLSX.utils.json_to_sheet(datosExportar);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "Votantes Puesto");

        XLSX.writeFile(workbook, `Reporte_Votantes_${puesto.nombre.replace(/\s+/g, '_')}.xlsx`);
    }

    function inicializarModuloTestigosPMU() {
        if (window.MIRA_TESTIGOS_TEMP_DISABLED) {
            const status = document.getElementById('e14CentralStatus');
            if (status) status.textContent = 'Módulo E-14 temporalmente inactivo. Sus operaciones están bloqueadas durante la renovación.';
            return;
        }
        const modal = document.getElementById('testigosModal');
        const openBtn = document.getElementById('openTestigosModalBtn');
        const closeBtn = document.getElementById('closeTestigosModalBtn');
        const downloadAllBtn = document.getElementById('downloadAllEvidenciasBtn');
        const galleryGrid = document.getElementById('testigosGalleryGrid');
        const statusNode = document.getElementById('e14CentralStatus');
        let evidenciasCentralizadas = [];
        let cargando = false;
        const status = (message, error=false) => {
            if (!statusNode) return;
            statusNode.textContent = message;
            statusNode.style.color = error ? '#ffaaa3' : 'var(--text-muted)';
        };
        const esc = escapeActivityHtml;
        // El marcador técnico identifica migraciones y no debe mostrarse como observación al usuario.
        const notaVisibleE14 = value => String(value ?? '').replace(/\[MIRA-LOCAL-ID:[^\]]+\]/g,'').trim();
        const descargarRespaldoLocal = async registros => {
            const password = prompt('Crea una contraseña para cifrar el respaldo E-14 (mínimo 12 caracteres). No la compartas ni la pierdas.');
            if (!password || password.length < 12) throw new Error('El respaldo requiere una contraseña de al menos 12 caracteres.');
            const confirmation = prompt('Escribe nuevamente la contraseña del respaldo para confirmarla.');
            if (password !== confirmation) throw new Error('Las contraseñas no coinciden. No se inició la migración.');
            if (!window.crypto?.subtle) throw new Error('Este navegador no permite cifrar el respaldo de forma segura.');
            const encoder = new TextEncoder();
            const salt = crypto.getRandomValues(new Uint8Array(16));
            const iv = crypto.getRandomValues(new Uint8Array(12));
            const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
            const key = await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:310000,hash:'SHA-256'}, material, {name:'AES-GCM',length:256}, false, ['encrypt']);
            const backup = {schema:'mira-e14-encrypted-backup-v1',created_at:new Date().toISOString(),source:'localStorage:faca_evidencias_testigos',count:registros.length,records:registros};
            const encrypted = await crypto.subtle.encrypt({name:'AES-GCM',iv}, key, encoder.encode(JSON.stringify(backup)));
            const toBase64 = bytes => {
                let binary = '';
                for (let i=0; i<bytes.length; i+=0x8000) binary += String.fromCharCode(...bytes.subarray(i,i+0x8000));
                return btoa(binary);
            };
            const envelope = {format:'MIRA-E14-AES256-GCM',kdf:'PBKDF2-SHA256-310000',salt:toBase64(salt),iv:toBase64(iv),ciphertext:toBase64(new Uint8Array(encrypted))};
            const blob = new Blob([JSON.stringify(envelope)], {type:'application/json'});
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'MIRA_E14_respaldo_cifrado_' + new Date().toISOString().replace(/[:.]/g,'-') + '.mirae14';
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
            return true;
        };
        const cargarCentral = async () => {
            if (cargando) return;
            cargando = true;
            galleryGrid.innerHTML = '<p class="placeholder-text">Consultando evidencias privadas en Neon…</p>';
            try {
                evidenciasCentralizadas = await window.MIRA_DATA.listE14Evidence();
                await renderizarGaleriaTestigos();
                status('Conectado al repositorio privado. Evidencias centrales: ' + evidenciasCentralizadas.length + '.');
            } catch (error) {
                galleryGrid.innerHTML = '<p class="placeholder-text">No fue posible consultar el repositorio privado. ' + esc(error.message) + '</p>';
                status('Acceso denegado o servicio no disponible. Verifica sesión y permiso Testigos · Consulta.', true);
            } finally { cargando = false; }
        };
        window.MIRA_E14_CARGAR_CENTRAL = cargarCentral;

        // Apertura explícita del modal: evita conflictos entre la clase global .hidden,
        // transiciones y estilos de otros módulos flotantes.
        const abrirPanelE14 = async event => {
            event?.preventDefault();
            event?.stopPropagation();
            if (!modal || !galleryGrid) {
                console.error('[MIRA E-14] No se encontró el contenedor del panel o la galería.');
                alert('No se pudo abrir la consola E-14: falta un elemento de la interfaz. Recarga la plataforma.');
                return;
            }
            modal.classList.remove('hidden');
            modal.style.display = 'flex';
            modal.style.visibility = 'visible';
            modal.style.opacity = '1';
            modal.style.pointerEvents = 'auto';
            modal.setAttribute('aria-hidden','false');
            document.body.style.overflow = 'hidden';
            await cargarCentral();
        };
        const cerrarPanelE14 = event => {
            event?.preventDefault();
            event?.stopPropagation();
            if (!modal) return;
            modal.classList.add('hidden');
            modal.style.display = 'none';
            modal.setAttribute('aria-hidden','true');
            document.body.style.overflow = '';
        };
        // La apertura visual se gestiona por delegación global para soportar
        // reconstrucciones del botón; aquí solo se atiende la carga de la galería.
        if (!document.documentElement.dataset.e14OpenListener) {
            document.documentElement.dataset.e14OpenListener = '1';
            document.addEventListener('mira:e14-panel-open', () => { cargarCentral(); });
        }
        if (closeBtn && !closeBtn.dataset.e14Bound) {
            closeBtn.dataset.e14Bound = '1';
            closeBtn.type = 'button';
            closeBtn.addEventListener('click', cerrarPanelE14);
        }
        if (modal && !modal.dataset.e14EscapeBound) {
            modal.dataset.e14EscapeBound = '1';
            document.addEventListener('keydown', event => {
                if (event.key === 'Escape' && !modal.classList.contains('hidden')) cerrarPanelE14(event);
            });
        }

        downloadAllBtn.addEventListener('click', function() {
            if (!evidenciasCentralizadas.length) {
                alert('No hay evidencias centrales para exportar.');
                return;
            }
            const resumen = evidenciasCentralizadas.map((ev,index) => ({
                'N.º':index+1,'Puesto de Votación':ev.puesto,'Mesa(s)':ev.mesa,
                'Fecha de carga':ev.created_at,'Hora original':ev.hora_original || '',
                'Observaciones':notaVisibleE14(ev.nota),'Nombre de archivo':ev.nombre_original
            }));
            const worksheet = XLSX.utils.json_to_sheet(resumen);
            const workbook = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(workbook, worksheet, 'Reporte Actas E14');
            XLSX.writeFile(workbook, 'Reporte_Consolidado_Actas_E14_PMU.xlsx');
        });

        const filtroPuestoActas = document.getElementById('filtroPuestoActas');
        const filtroZonaActas = document.getElementById('filtroZonaActas');
        const filtroNumeroActas = document.getElementById('filtroNumeroActas');
        const ordenMesasActas = document.getElementById('ordenMesasActas');
        function normalizarMesa(valor) {
            const nums = String(valor ?? '').match(/\d+/g);
            return nums && nums.length ? Math.min(...nums.map(Number)) : Number.MAX_SAFE_INTEGER;
        }
        function actualizarFiltroPuestos(evidencias) {
            if (!filtroPuestoActas) return;
            const anterior = filtroPuestoActas.value;
            const puestos = [...new Set(evidencias.map(ev => ev.puesto).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es'));
            filtroPuestoActas.innerHTML = '<option value="">Todos los puestos</option>' + puestos.map(p => '<option value="' + esc(p) + '">' + esc(p) + '</option>').join('');
            if (puestos.includes(anterior)) filtroPuestoActas.value = anterior;
        }
        if (filtroPuestoActas) filtroPuestoActas.addEventListener('change', renderizarGaleriaTestigos);
        if (filtroZonaActas) filtroZonaActas.addEventListener('change', renderizarGaleriaTestigos);
        if (filtroNumeroActas) filtroNumeroActas.addEventListener('change', renderizarGaleriaTestigos);
        if (ordenMesasActas) ordenMesasActas.addEventListener('change', renderizarGaleriaTestigos);

        async function renderizarGaleriaTestigos() {
            const puestoElegido = filtroPuestoActas ? filtroPuestoActas.value : '';
            const zonaElegida = filtroZonaActas ? filtroZonaActas.value : '';
            const numeroElegido = filtroNumeroActas ? filtroNumeroActas.value : '';
            const orden = ordenMesasActas ? ordenMesasActas.value : 'asc';
            const filtradas = evidenciasCentralizadas.filter(ev => {
                const nombre = normalizarTexto(ev.puesto);
                const oficial = listaPuestosVotacion.find(p => normalizarTexto(p.matchName) === nombre || normalizarTexto(p.nombre) === nombre);
                return (!puestoElegido || ev.puesto === puestoElegido) && (!zonaElegida || (oficial && String(oficial.zona) === zonaElegida)) && (!numeroElegido || (oficial && String(oficial.numero) === numeroElegido));
            }).sort((a,b) => (normalizarMesa(a.mesa) - normalizarMesa(b.mesa)) * (orden === 'desc' ? -1 : 1));
            actualizarFiltroPuestos(evidenciasCentralizadas);
            if (!filtradas.length) {
                galleryGrid.innerHTML = '<p class="placeholder-text">No hay evidencias centrales para los filtros seleccionados. Puedes migrar las fotografías locales desde el panel superior.</p>';
                return;
            }
            galleryGrid.innerHTML = '<p class="placeholder-text">Generando enlaces temporales autorizados…</p>';
            const cards = await Promise.all(filtradas.map(async ev => {
                try {
                    const signed = await window.MIRA_DATA.getE14Download(ev.id);
                    const when = ev.hora_original || (ev.created_at ? new Date(ev.created_at).toLocaleString('es-CO') : 'Sin fecha');
                    return '<div class="testigo-card-item"><img loading="lazy" src="' + esc(signed.download_url) + '" alt="Acta E-14 Puesto ' + esc(ev.puesto) + '"><div class="testigo-card-info"><strong>📍 ' + esc(ev.puesto) + '</strong><small><strong>Mesas:</strong> ' + esc(ev.mesa) + ' | <strong>Hora:</strong> ' + esc(when) + '</small><small><strong>Nota:</strong> ' + esc(notaVisibleE14(ev.nota) || 'Sin observaciones') + '</small><a href="' + esc(signed.download_url) + '" target="_blank" rel="noopener noreferrer" class="testigo-download-link" download="' + esc(ev.nombre_original || 'E14_' + ev.puesto + '_' + ev.mesa) + '">📥 Descargar Foto E-14</a></div></div>';
                } catch (error) {
                    return '<div class="testigo-card-item"><div class="testigo-card-info"><strong>' + esc(ev.puesto) + ' · Mesa ' + esc(ev.mesa) + '</strong><small>No se pudo generar la descarga autorizada: ' + esc(error.message) + '</small></div></div>';
                }
            }));
            galleryGrid.innerHTML = cards.join('');
        }

        const uploadBtn = document.getElementById('e14CentralUploadBtn');
        if (uploadBtn) uploadBtn.addEventListener('click', async () => {
            const fileInput = document.getElementById('e14CentralFile');
            const file = fileInput?.files?.[0];
            const puesto = document.getElementById('e14CentralPuesto')?.value.trim();
            const mesa = document.getElementById('e14CentralMesa')?.value.trim();
            const nota = document.getElementById('e14CentralNota')?.value.trim() || '';
            if (!file || !puesto || !mesa) { status('Selecciona una imagen y completa puesto y mesa.', true); return; }
            uploadBtn.disabled = true;
            try {
                const existing = await window.MIRA_DATA.listE14Evidence();
                if (existing.length >= 70) throw new Error('Se alcanzó el límite operativo de 70 imágenes para esta jornada. Descarga y cierra la operación antes de recibir más evidencias.');
                await window.MIRA_DATA.uploadE14Evidence({file,puesto,mesa,nota});
                fileInput.value = '';
                document.getElementById('e14CentralNota').value = '';
                await cargarCentral();
                status('Evidencia cargada, verificada y registrada en el repositorio privado.');
            } catch (error) { status('No se completó la carga: ' + error.message, true); }
            finally { uploadBtn.disabled = false; }
        });

        const migrationBtn = document.getElementById('e14MigrationBtn');
        if (migrationBtn) migrationBtn.addEventListener('click', async () => {
            const local = leerEvidenciasTestigosLocales();
            if (!local.length) { status('Este navegador no tiene evidencias locales para migrar.'); return; }
            const accepted = confirm('Se descargará primero un respaldo JSON con las fotografías locales. Después se intentará migrarlas a Neon. Los originales NO se borrarán. ¿Continuar?');
            if (!accepted) return;
            migrationBtn.disabled = true;
            try {
                await descargarRespaldoLocal(local);
                const cloud = await window.MIRA_DATA.listE14Evidence();
                let migrated = 0, skipped = 0, failed = 0, capped = 0;
                for (let i=0; i<local.length; i++) {
                    const ev = local[i];
                    const marker = '[MIRA-LOCAL-ID:' + String(ev.id) + ']';
                    if (cloud.some(item => String(item.nota || '').includes(marker))) { skipped++; continue; }
                    if (cloud.length >= 70) { capped++; continue; }
                    try {
                        const blob = await (await fetch(ev.imgData)).blob();
                        const type = ['image/jpeg','image/png','image/webp'].includes(blob.type) ? blob.type : 'image/jpeg';
                        const file = new File([blob], 'E14_' + String(ev.puesto || 'puesto').replace(/[^a-z0-9_-]/gi,'_') + '_Mesa_' + String(ev.mesa || 'NA').replace(/[^a-z0-9_-]/gi,'_') + '_' + ev.id + (type==='image/png'?'.png':type==='image/webp'?'.webp':'.jpg'), {type});
                        const saved = await window.MIRA_DATA.uploadE14Evidence({file,puesto:ev.puesto,mesa:ev.mesa,nota:marker + ' ' + (ev.nota || ''),hora_original:ev.hora || ''});
                        cloud.push({...saved,nota:marker + ' ' + (ev.nota || '')});
                        migrated++;
                    } catch (error) {
                        if (String(error.message || error).includes('máximo seguro de 70 evidencias')) {
                            capped += local.length - i;
                            status('Se alcanzó el máximo de 70 evidencias. Se detuvo la migración; los archivos locales permanecen intactos.');
                            break;
                        }
                        failed++;
                        console.error('[MIRA E-14] Falló migración local', ev.id, error);
                    }
                    status('Migración: ' + (i+1) + '/' + local.length + ' · Migradas: ' + migrated + ' · Ya existentes: ' + skipped + ' · Fallidas: ' + failed + ' · Límite alcanzado: ' + capped);
                }
                evidenciasCentralizadas = await window.MIRA_DATA.listE14Evidence();
                await renderizarGaleriaTestigos();
                status('Conciliación terminada. Migradas: ' + migrated + ' · Ya existentes: ' + skipped + ' · Fallidas: ' + failed + ' · No migradas por límite de 70: ' + capped + '. Respaldo descargado; originales locales conservados.');
                alert('Migración E-14 finalizada. Migradas: ' + migrated + '\\nYa existentes: ' + skipped + '\\nFallidas: ' + failed + '\\nNo migradas por límite de 70: ' + capped + '\\nNo se borró ningún dato local.');
            } catch (error) { status('La migración se detuvo: ' + error.message + '. Los datos locales siguen intactos.', true); }
            finally { migrationBtn.disabled = false; }
        });
    }

    function inicializarModuloInfoMIRA() {
        const inputCuidador = document.getElementById('cuidadorSearchInput');
        const btnBuscarMira = document.getElementById('miraSearchBtn');
        const selectEstado = document.getElementById('miraEstadoSelect');
        const btnResetMira = document.getElementById('miraResetBtn');
        const miraInternalContainer = document.getElementById('miraInternalResultsContainer');
        if (!inputCuidador || !btnBuscarMira || !selectEstado || !btnResetMira || !miraInternalContainer) return;

        let ultimaConsulta = [];
        let searchRequest = 0;
        const loadAllInfoMiraPages = async ({cedula="",search=""}={}) => {
            // Primera página sola (la mayoría de búsquedas cabe en ella); si está llena,
            // las siguientes se piden en lotes paralelos de 4 conservando el orden.
            const pageSize=100,maxRows=5000,batch=4,all=[];
            const fetchPage=async offset=>{
                const page=await window.MIRA_DATA.listInfoMiraDirectory({cedula,search,limit:pageSize,offset});
                if(!Array.isArray(page)) throw new Error("Neon devolvió una respuesta inválida del directorio InfoMIRA.");
                return page;
            };
            const first=await fetchPage(0);
            all.push(...first);
            if(first.length<pageSize) return all;
            for(let offset=pageSize;offset<maxRows;offset+=pageSize*batch){
                const offsets=[];
                for(let k=0;k<batch&&offset+k*pageSize<maxRows;k++) offsets.push(offset+k*pageSize);
                const pages=await Promise.all(offsets.map(fetchPage));
                for(const page of pages){
                    all.push(...page);
                    if(page.length<pageSize) return all;
                }
            }
            throw new Error("InfoMIRA superó el límite de seguridad de paginación (5.000 registros).");
        };

        // Sugerencias inteligentes del directorio centralizado.
        const searchGroup = inputCuidador.closest('.mira-input-group');
        const suggestions = document.createElement('div');
        suggestions.id = 'miraSearchSuggestions';
        suggestions.className = 'mira-search-suggestions';
        suggestions.setAttribute('role','listbox');
        suggestions.hidden = true;
        if (searchGroup) searchGroup.insertAdjacentElement('afterend',suggestions);
        let suggestionTimer = null;
        let suggestionRequest = 0;
        let activeSuggestion = -1;
        let suggestionRows = [];
        const closeSuggestions = () => {
            suggestions.hidden = true;
            suggestions.innerHTML = '';
            activeSuggestion = -1;
        };
        const paintSuggestions = rows => {
            suggestionRows = rows;
            activeSuggestion = -1;
            if (!rows.length) {
                suggestions.innerHTML = '<div class="mira-suggestion-empty">No hay coincidencias con ese texto.</div>';
                suggestions.hidden = false;
                return;
            }
            suggestions.innerHTML = rows.map((row,index) => {
                const person = Array.isArray(row.personas) ? row.personas[0] : row.personas;
                const name = [person?.nombres,person?.apellidos].filter(Boolean).join(' ').trim() || row.nombre_original || 'Nombre sin registrar';
                const doc = person?.cedula || row.cedula_original || '';
                const caregiver = row.cuidador_nombre || '';
                return '<button type="button" class="mira-suggestion-option" role="option" aria-selected="false" data-index="'+index+'">'+
                    '<span class="mira-suggestion-avatar">⌕</span><span class="mira-suggestion-copy"><strong>'+escInfo(name)+'</strong>'+
                    '<small>'+ (doc ? 'Documento: '+escInfo(doc) : 'Documento sin registrar')+
                    (caregiver ? ' · Líder: '+escInfo(caregiver) : '')+'</small></span><span class="mira-suggestion-arrow">↗</span></button>';
            }).join('');
            suggestions.hidden = false;
        };
        const updateSuggestionHighlight = next => {
            const options = [...suggestions.querySelectorAll('.mira-suggestion-option')];
            if (!options.length) return;
            activeSuggestion = (next + options.length) % options.length;
            options.forEach((option,index) => {
                option.classList.toggle('is-active',index === activeSuggestion);
                option.setAttribute('aria-selected',String(index === activeSuggestion));
            });
        };
        const chooseSuggestion = index => {
            const row = suggestionRows[index];
            if (!row) return;
            const person = Array.isArray(row.personas) ? row.personas[0] : row.personas;
            inputCuidador.value = [person?.nombres,person?.apellidos].filter(Boolean).join(' ').trim() || row.nombre_original || row.cedula_original || '';
            closeSuggestions();
            aplicarFiltroInfoMIRA();
        };
        inputCuidador.setAttribute('aria-autocomplete','list');
        inputCuidador.setAttribute('aria-controls','miraSearchSuggestions');
        inputCuidador.addEventListener('input',() => {
            searchRequest++;
            clearTimeout(suggestionTimer);
            const term = inputCuidador.value.trim();
            const requestId = ++suggestionRequest;
            if (term.length < 2 || /^\d+$/.test(term)) { closeSuggestions(); return; }
            suggestions.innerHTML = '<div class="mira-suggestion-loading">Buscando coincidencias…</div>';
            suggestions.hidden = false;
            suggestionTimer = setTimeout(async () => {
                try {
                    const rows = await window.MIRA_DATA.listInfoMiraDirectory({search:term,limit:12});
                    if (requestId !== suggestionRequest || inputCuidador.value.trim() !== term) return;
                    const seen = new Set();
                    const unique = (rows || []).filter(row => {
                        const person = Array.isArray(row.personas) ? row.personas[0] : row.personas;
                        const key = String(person?.cedula || row.cedula_original || row.nombre_original || '').toLowerCase();
                        if (!key || seen.has(key)) return false;
                        seen.add(key);
                        return true;
                    }).slice(0,8);
                    paintSuggestions(unique);
                } catch (error) {
                    if (requestId !== suggestionRequest) return;
                    suggestions.innerHTML = '<div class="mira-suggestion-empty">No se pudieron cargar sugerencias. Puedes presionar buscar.</div>';
                    suggestions.hidden = false;
                }
            },280);
        });
        suggestions.addEventListener('click',event => {
            const option = event.target.closest('.mira-suggestion-option');
            if (option) chooseSuggestion(Number(option.dataset.index));
        });
        inputCuidador.addEventListener('keydown',event => {
            if (suggestions.hidden) return;
            if (event.key === 'ArrowDown') { event.preventDefault(); updateSuggestionHighlight(activeSuggestion+1); }
            else if (event.key === 'ArrowUp') { event.preventDefault(); updateSuggestionHighlight(activeSuggestion<=0 ? suggestionRows.length-1 : activeSuggestion-1); }
            else if (event.key === 'Enter' && activeSuggestion >= 0) { event.preventDefault(); chooseSuggestion(activeSuggestion); }
            else if (event.key === 'Escape') closeSuggestions();
        });
        document.addEventListener('click',event => {
            if (!suggestions.contains(event.target) && event.target !== inputCuidador) closeSuggestions();
        });


        const escInfo = escapeActivityHtml;
        const mostrarValor = value => value === null || value === undefined || String(value).trim() === ''
            ? 'Sin registrar' : escInfo(value);
        const personaDe = row => Array.isArray(row.personas) ? (row.personas[0] || null) : (row.personas || null);
        const normalizarPuestoInfoMira = value => String(value || '').normalize('NFD')
            .replace(/[\u0300-\u036f]/g,'').toUpperCase()
            .replace(/[^A-Z0-9]+/g,' ').trim().replace(/\s+/g,' ');

        function actualizarMapaInfoMira(rows) {
            miraMarkersGroup.clearLayers();
            if (!rows.length) {
                if (!map.hasLayer(puestosLayerGroup)) puestosLayerGroup.addTo(map);
                return;
            }
            const agrupados = new Map();
            rows.forEach(row => {
                const nombrePuesto = row.puesto_votacion || row.puesto_original || personaDe(row)?.puesto_votacion || '';
                const clave = normalizarPuestoInfoMira(nombrePuesto);
                if (clave) agrupados.set(clave, (agrupados.get(clave) || 0) + 1);
            });
            const bounds = [];
            const infoMiraMarkers = [];
            listaPuestosVotacion.forEach(puesto => {
                const cantidad = agrupados.get(normalizarPuestoInfoMira(puesto.matchName)) || agrupados.get(normalizarPuestoInfoMira(puesto.nombre)) || 0;
                if (!cantidad) return;
                bounds.push([puesto.lat, puesto.lon]);
                const icon = L.divIcon({
                    className: 'custom-pin-mira-wrapper',
                    html: '<div style="width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#102c3a;border:2px solid #63e4dc;box-shadow:0 4px 16px rgba(0,0,0,.35);font-size:16px">💙</div>',
                    iconSize:[34,34],iconAnchor:[17,17]
                });
                const marker = L.marker([puesto.lat,puesto.lon],{icon});
                marker.bindTooltip('InfoMIRA · '+cantidad+' registro(s) · '+escInfo(puesto.nombre),{direction:'top',className:'leaflet-tooltip-barrio'});
                marker.bindPopup('<strong>'+escInfo(puesto.nombre)+'</strong><br>Zona '+puesto.zona+' · Puesto '+puesto.numero+'<br>'+cantidad+' registro(s) InfoMIRA');
                marker.on('click',()=>map.setView([puesto.lat,puesto.lon],16));
                infoMiraMarkers.push(marker);
                miraMarkersGroup.addLayer(marker);
            });
            if (bounds.length) {
                if (map.hasLayer(puestosLayerGroup)) puestosLayerGroup.remove();
                if (!map.hasLayer(miraMarkersGroup)) miraMarkersGroup.addTo(map);
                if (bounds.length === 1) {
                    map.setView(bounds[0],16);
                    infoMiraMarkers[0]?.openPopup();
                } else {
                    map.fitBounds(bounds,{padding:[45,45],maxZoom:15});
                }
            } else if (!map.hasLayer(puestosLayerGroup)) {
                puestosLayerGroup.addTo(map);
            }
        }

        function renderizarFichaInfoMira(rows, query, estado) {
            if (!rows.length) {
                miraInternalContainer.innerHTML = '<div class="mira-db-empty">No se encontraron coincidencias en el directorio InfoMIRA de Neon.</div>';
                return;
            }
            const total = rows.length;
            const cards = rows.map((row,index) => {
                const person = personaDe(row);
                const nombre = [person?.nombres,person?.apellidos].filter(Boolean).join(' ').trim() || row.nombre_original || 'Nombre sin registrar';
                const cedula = person?.cedula || row.cedula_original || 'Sin documento';
                const telefono = person?.telefono || row.telefono;
                const estadoRed = row.estado_original || person?.tipo_participacion || 'Sin estado';
                const cuidador = row.cuidador_nombre || 'Sin cuidador/líder asociado';
                const infoMira = person?.info_mira === true ? 'Sí' : person?.info_mira === false ? 'No' : 'Sin configurar';
                const tieneAppInfoMira = person?.tiene_app_infomira === true ? 'Sí' : person?.tiene_app_infomira === false ? 'No' : 'Sin configurar';
                const activo = person?.activo === true ? 'Activo' : person?.activo === false ? 'Inactivo' : 'Sin configurar';
                const puesto = person?.puesto_votacion || row.puesto_votacion || row.puesto_original;
                const mesa = person?.mesa_votacion || row.mesa_votacion;
                const barrio = row.barrio;
                const asistencia = row.asistencia;
                const movilidadDato = row?.movilidad ?? null;
                const extras = [
                    person?.edad !== null && person?.edad !== undefined ? ['Edad',person.edad] : null,
                    person?.tipo_participacion ? ['Tipo de participación',person.tipo_participacion] : null,
                ].filter(Boolean);
                const fields = [
                    ['Documento',cedula],
                    ['Teléfono',telefono],
                    ['Cuidador / líder',cuidador],
                    ['Estado de ficha',activo],
                    ['Inscrito a InfoMIRA',infoMira],
                    ['Tiene la App InfoMIRA',tieneAppInfoMira],
                    ['Barrio',barrio],
                    ['Puesto de votación',puesto],
                    ['Mesa',mesa],
                    ['Movilidad',movilidadDato],
                    ['Asistencia',asistencia],
                    ...extras
                ].map(([label,value]) =>
                    '<div class="mira-db-field"><small>'+escInfo(label)+'</small><strong>'+mostrarValor(value)+'</strong></div>'
                ).join('');
                return '<article class="mira-db-person-card">'+
                    '<div class="mira-db-person-head">'+
                      '<div class="mira-db-person-title"><small>PERSONA '+(index+1)+' · INFO MIRA</small><h4>'+escInfo(nombre)+'</h4></div>'+
                      '<span class="mira-db-status">'+escInfo(estadoRed)+'</span>'+
                    '</div>'+
                    '<div class="mira-db-person-grid">'+fields+'</div>'+
                '</article>';
            }).join('');

            const first = rows.length === 1 ? rows[0] : null;
            const firstPerson = first ? personaDe(first) : null;
            const phone = firstPerson?.telefono || first?.telefono || '';
            const digits = String(phone).replace(/\D/g,'');
            const waNumber = digits.length === 10 ? '57'+digits : digits;
            const waName = [firstPerson?.nombres,firstPerson?.apellidos].filter(Boolean).join(' ') || first?.nombre_original || 'contacto';
            const waButton = digits.length === 10 && digits.startsWith('3')
                ? '<a class="mira-db-wa" href="https://wa.me/57'+digits+'" target="_blank" rel="noopener noreferrer" aria-label="Abrir WhatsApp de '+escInfo(waName)+'"><span aria-hidden="true">◉</span> WhatsApp</a>'
                : '';
            const callButton = digits.length === 10 && digits.startsWith('3')
                ? '<a class="mira-db-export" href="tel:+57'+digits+'" aria-label="Llamar a '+escInfo(waName)+'">☎ Llamar</a>'
                : '';

            miraInternalContainer.innerHTML =
                '<section class="mira-db-results">'+
                  '<header class="mira-db-results-heading">'+
                    '<div><small>CONSULTA CENTRALIZADA · NEON</small><strong><span aria-hidden="true">💙</span> Red InfoMIRA</strong></div>'+
                    '<span class="mira-db-count">'+total+' resultado(s)</span>'+
                  '</header>'+
                  (query ? '<p class="mira-db-query"><span>Búsqueda</span><strong>'+escInfo(query)+'</strong></p>' : '')+
                  cards+
                  '<div class="mira-db-actions">'+
                    '<button id="downloadExcelRedInternalBtn" class="mira-db-export" type="button"><span aria-hidden="true">↧</span> Exportar</button>'+
                    waButton+
                  callButton+
                  '</div>'+
                  (total > 1 ? '<p class="mira-db-action-hint">WhatsApp aparece al consultar una sola persona.</p>' : '')+
                '</section>';

            const exportBtn = document.getElementById('downloadExcelRedInternalBtn');
            if (exportBtn) exportBtn.addEventListener('click',() => {
                if (!window.XLSX) { alert('No se pudo cargar la herramienta de Excel.'); return; }
                const exportRows = rows.map(row => {
                    const p = personaDe(row) || {};
                    return {
                        'Nombre': [p.nombres,p.apellidos].filter(Boolean).join(' ') || row.nombre_original || '',
                        'Documento': p.cedula || row.cedula_original || '',
                        'Teléfono': p.telefono || row.telefono || '',
                        'Estado / rol': row.estado_original || p.tipo_participacion || '',
                        'Cuidador / líder': row.cuidador_nombre || '',
                        'Barrio': row.barrio || '',
                        'Puesto de votación': p.puesto_votacion || row.puesto_votacion || row.puesto_original || '',
                        'Mesa': p.mesa_votacion || row.mesa_votacion || '',
                        'Inscrito a InfoMIRA': p.info_mira === true ? 'Sí' : p.info_mira === false ? 'No' : '',
                        'Tiene la App InfoMIRA': p.tiene_app_infomira === true ? 'Sí' : p.tiene_app_infomira === false ? 'No' : '',
                        'Activo': p.activo === true ? 'Sí' : p.activo === false ? 'No' : '',
                        'Movilidad': row.movilidad || '',
                        'Asistencia': row.asistencia || '',
                        'Edad': p.edad ?? '',
                        'Tipo de participación': p.tipo_participacion || '',
                    };
                });
                const wb = XLSX.utils.book_new();
                XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(exportRows),'InfoMIRA');
                XLSX.writeFile(wb,'Consulta_InfoMIRA.xlsx');
            });
        }

        async function aplicarFiltroInfoMIRA() {
            const requestId = ++searchRequest;
            const query = inputCuidador.value.trim();
            const estadoFiltro = selectEstado.value.toUpperCase();
            if (!query && estadoFiltro === 'TODOS') {
                miraMarkersGroup.clearLayers();
                if (!map.hasLayer(puestosLayerGroup)) puestosLayerGroup.addTo(map);
                miraInternalContainer.innerHTML = '';
                document.getElementById('adminDashboardCard')?.classList.remove('dashboard-compact');
                document.getElementById('dropdown-infomira')?.classList.remove('dropdown-expanded-full');
                return;
            }
            if (!window.MIRA_DATA?.listInfoMiraDirectory) {
                miraInternalContainer.innerHTML = '<div class="mira-db-empty">El cliente de Neon todavía no está disponible. Recarga la plataforma e inténtalo de nuevo.</div>';
                return;
            }

            const buttonHtml = btnBuscarMira.innerHTML;
            btnBuscarMira.disabled = true;
            btnBuscarMira.setAttribute('aria-busy','true');
            miraInternalContainer.innerHTML = '<div class="mira-db-loading"><span></span> Consultando el directorio centralizado…</div>';
            try {
                const isCedula = /^\d+$/.test(query);
                const rows = await loadAllInfoMiraPages({
                    cedula: isCedula ? query : '',
                    search: query && !isCedula ? query : ''
                });
                if(requestId!==searchRequest || inputCuidador.value.trim()!==query) return;
                const rowsFiltered = rows.filter(row => {
                    if (estadoFiltro === 'TODOS') return true;
                    const person = personaDe(row);
                    const role = normalizarTexto(row.estado_original || person?.tipo_participacion || '');
                    if (estadoFiltro === 'ACTIVO') return person?.activo === true || (person?.activo !== false && role === 'ACTIVO');
                    if (estadoFiltro === 'LIDER') return role.includes('LIDER') || role.includes('CUIDADOR');
                    if (estadoFiltro === 'REFERIDO') return role.includes('REFERIDO');
                    return false;
                });
                ultimaConsulta = rowsFiltered;
                renderizarFichaInfoMira(rowsFiltered,query,estadoFiltro);
                actualizarMapaInfoMira(rowsFiltered);
                document.getElementById('adminDashboardCard')?.classList.toggle('dashboard-compact',rowsFiltered.length > 0);
                document.getElementById('dropdown-infomira')?.classList.toggle('dropdown-expanded-full',rowsFiltered.length > 0);
            } catch (error) {
                if(requestId!==searchRequest) return;
                console.error('[InfoMIRA] Error consultando Neon:',error);
                miraInternalContainer.innerHTML = '<div class="mira-db-error">No fue posible consultar Neon: '+escInfo(error.message || 'Error de conexión o permisos')+'</div>';
            } finally {
                btnBuscarMira.disabled = false;
                btnBuscarMira.removeAttribute('aria-busy');
                if (buttonHtml) btnBuscarMira.innerHTML = buttonHtml;
            }
        }

        btnBuscarMira.addEventListener('click',aplicarFiltroInfoMIRA);
        inputCuidador.addEventListener('keydown',event => {
            if (event.key === 'Enter') { event.preventDefault(); aplicarFiltroInfoMIRA(); }
        });
        selectEstado.addEventListener('change',aplicarFiltroInfoMIRA);
        btnResetMira.addEventListener('click',() => {
            searchRequest++;
            clearTimeout(suggestionTimer);
            suggestionRequest++;
            closeSuggestions();
            inputCuidador.value = '';
            selectEstado.value = 'TODOS';
            ultimaConsulta = [];
            miraMarkersGroup.clearLayers();
            if (!map.hasLayer(puestosLayerGroup)) puestosLayerGroup.addTo(map);
            miraInternalContainer.innerHTML = '';
            document.getElementById('adminDashboardCard')?.classList.remove('dashboard-compact');
            document.getElementById('dropdown-infomira')?.classList.remove('dropdown-expanded-full');
            map.setView([4.8123,-74.3542],14);
        });
    }

    function obtenerUltimaActividadPorBarrio(nombreBarrio, tipo) {
        const normalizar = valor => normalizarTexto(String(valor || ''));
        const barrio = normalizar(nombreBarrio);
        let registros = [];
        if (tipo === 'partido') {
            const estado = (typeof activitiesState !== 'undefined' && activitiesState) ? activitiesState : null;
            registros = estado && Array.isArray(estado.activities) ? estado.activities : [];
            registros = registros.filter(a => {
                const lugar = normalizar(a.barrio || a.sector || a.place || a.lugar || '');
                return lugar && (lugar === barrio || lugar.includes(barrio) || barrio.includes(lugar));
            }).map(a => ({ nombre: a.name || a.actividad || a.nombre || '', fecha: a.date || a.fecha || '' }));
        } else {
            // Concejal se consulta únicamente desde la fuente centralizada Neon.
            // No se mezclan registros antiguos del localStorage con la información vigente.
            const centralizados = window.MiraConcejalActivities &&
                typeof window.MiraConcejalActivities.getAll === 'function'
                ? window.MiraConcejalActivities.getAll()
                : [];
            registros = centralizados.filter(a =>
                normalizar(a.barrio || '') === barrio
            ).map(a => ({
                nombre: a.description || a.actividad || a.name || a.nombre || '',
                fecha: a.date || a.fecha || ''
            }));
        }
        registros.sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')));
        return registros[0] || null;
    }

    function htmlResumenActividad(nombreBarrio, tipo) {
        const actividad = obtenerUltimaActividadPorBarrio(nombreBarrio, tipo);
        if (!actividad || !actividad.nombre) return 'Por registrar';
        return `${escapeActivityHtml(actividad.nombre)}${actividad.fecha ? ` · ${escapeActivityHtml(actividad.fecha)}` : ''}`;
    }


    // Al volver a mostrar el mapa en móvil, Leaflet recalcula el viewport y
    // garantiza que la capa territorial siga montada si está habilitada.
    window.addEventListener('mira:mobile-map-visible', () => {
        if (!map) return;
        setTimeout(() => {
            map.invalidateSize({ pan: false });
            if (poligonosKmlVisibles && geojsonLayer && !map.hasLayer(geojsonLayer)) {
                geojsonLayer.addTo(map);
            }
        }, 90);
    });

    function mostrarFichaBarrio(feature, nombre) {
        colapsarPanelesDeFiltros();
        const widget = document.getElementById('floatingPuestoWidget');
        const content = document.getElementById('floatingWidgetContent');
        if (!widget || !content) return;
        const propiedades = feature?.properties || {};
        const barrioNorm = normalizarTexto(nombre);
        // Solo relacionar personas cuando la base contiene un campo territorial explícito.
        const personas = baseVotantes.filter(persona => {
            const sector = persona.BARRIO || persona.Barrio || persona.barrio || persona.SECTOR || persona.Sector || persona.sector || persona.BARRIO_SECTOR || persona.barrio_sector || '';
            return sector && normalizarTexto(sector) === barrioNorm;
        });
        const nombresPersonas = personas.slice(0, 12).map(persona => {
            const nombrePersona = persona.NOMBRE_COMPLETO || persona.nombre_completo || persona.NOMBRE || persona.Nombre || persona.nombre || 'Persona sin nombre disponible';
            const rol = persona.ROL || persona.Rol || persona.Estado || persona.ESTADO || '';
            return `<div class="territory-person-row"><span>👤 ${escapeActivityHtml(nombrePersona)}</span>${rol ? `<small>${escapeActivityHtml(rol)}</small>` : ''}</div>`;
        }).join('');
        const ultimaConcejal = (window.MiraConcejalActivities && window.MiraConcejalActivities.getLatestForBarrio(nombre)) || null;
        const ultimaTexto = ultimaConcejal ? `${ultimaConcejal.description || ultimaConcejal.actividad || 'Actividad registrada'}${ultimaConcejal.date ? ' · ' + ultimaConcejal.date : ''}` : 'Por registrar';
        content.innerHTML = `
          <div class="territory-card-header"><div><h3>${escapeActivityHtml(nombre)}</h3><span class="dash-badge">FICHA TERRITORIAL</span></div></div>
          <div class="territory-card-fields">
            <div><small>Líder del barrio</small><strong>${escapeActivityHtml(propiedades.lider || propiedades.LIDER || 'Por registrar')}</strong></div>
            <div><small>Junta de Acción Comunal (JAC)</small><strong>${escapeActivityHtml(propiedades.jac || propiedades.JAC || 'Por registrar')}</strong></div>
            <div><small>Última actividad de la concejal</small><strong>${escapeActivityHtml(ultimaTexto)}</strong></div>
          </div>
          <div class="activity-actions" style="margin:10px 0"><button type="button" class="activity-secondary-btn" data-open-concejal-barrio="${escapeActivityHtml(nombre)}">Ver historial de este barrio</button></div>
          <div class="dash-divider"></div>
          <div class="territory-people-title">👥 Personas registradas en este sector <b>${personas.length}</b></div>
          <div class="territory-people-list">${nombresPersonas || '<p class="placeholder-text">No hay personas asociadas explícitamente a este barrio en la base cargada. No se asignan personas por aproximación.</p>'}</div>
          ${personas.length > 12 ? `<small class="territory-more-people">Mostrando 12 de ${personas.length} registros.</small>` : ''}
        `;
        const historyBtn = content.querySelector('[data-open-concejal-barrio]');
        if (historyBtn) historyBtn.addEventListener('click', () => {
            const workspace = document.getElementById('concejalWorkspace');
            if (workspace) {
                workspace.classList.remove('hidden');
                document.getElementById('activitiesPlaceholder').classList.add('hidden');
                document.getElementById('landing-hero-overlay').style.display='none';
                document.getElementById('landingHeaderControls').style.display='none';
                const filter = document.getElementById('concejalFilterBarrio'); if (filter) filter.value = nombre;
                const input = document.getElementById('concejalBarrioInput'); if (input) input.value = nombre;
                window.dispatchEvent(new Event('mira:open-concejal-history'));
            }
        });
        widget.dataset.kind = 'territory';
        widget.classList.remove('hidden');
        // Asegura que la ficha territorial se muestre por encima del mapa y
        // de los módulos laterales, incluso tras una transición o un cambio de capa.
        widget.style.display = 'block';
        widget.style.visibility = 'visible';
        widget.style.opacity = '1';
        widget.setAttribute('aria-live', 'polite');
    }

    setTimeout(() => { if (map) map.invalidateSize(); }, 200);
}
function limpiarEstadoVisualPMU(){
  const appContainer = document.getElementById('app-container');
  if (appContainer) appContainer.style.display = 'none';
  const activities = document.getElementById('activitiesPlaceholder');
  if (activities) activities.classList.add('hidden');
  ['testigosModal','testigoStandaloneContainer','concejalWorkspace'].forEach(id=>{
    const el=document.getElementById(id); if(el) el.classList.add('hidden');
  });
  const widget=document.getElementById('floatingPuestoWidget');
  if(widget){widget.classList.add('hidden');widget.style.display='none';}
  const menu=document.querySelector('.neo-tactile-sidebar');
  if(menu) menu.classList.remove('menu-open','expanded','active');
  const admin=document.getElementById('adminCardContainer');
  if(admin){admin.classList.remove('is-open');admin.classList.add('hidden');}
  const backdrop=document.getElementById('adminLoginBackdrop');
  if(backdrop){backdrop.classList.add('hidden');backdrop.setAttribute('aria-hidden','true');}
  document.body.classList.remove('admin-login-active','pmu-neomorphic');
  const landing=document.getElementById('landing-hero-overlay');
  if(landing) landing.style.display='flex';
  const controls=document.getElementById('landingHeaderControls');
  if(controls) controls.style.display='flex';
  // Solo se limpian las credenciales si hubo una sesión real; al cargar la página el
  // navegador puede haber autocompletado correo y contraseña guardados.
  if(window.__miraWasAuthenticated){
    const pass=document.getElementById('password'); if(pass) pass.value='';
    const user=document.getElementById('username'); if(user) user.value='';
    window.__miraWasAuthenticated=false;
  }
  const error=document.getElementById('loginError'); if(error) error.style.display='none';
  window.scrollTo({top:0,behavior:'smooth'});
}

function volverAInterfazInicial(){
  // La sesión remota se cierra desde Neon Auth (mira-auth.js).
  limpiarEstadoVisualPMU();
}
const homeReturnButton = document.getElementById('platformHomeBtn');
if(homeReturnButton){
  homeReturnButton.addEventListener('click', volverAInterfazInicial);
}



// MÓDULO CONCEJAL V14 — separado de las actividades generales del partido.
(function initConcejalModule(){
  const workspace=document.getElementById('concejalWorkspace');
  if(!workspace)return;
  const form=document.getElementById('concejalActivityForm');
  const barrioInput=document.getElementById('concejalBarrioInput');
  const descriptionInput=document.getElementById('concejalActivityDescription');
  const dateInput=document.getElementById('concejalActivityDate');
  const options=document.getElementById('concejalBarriosOptions');
  const list=document.getElementById('concejalHistoryList');
  const notice=document.getElementById('concejalFormNotice');
  let records=[]; let commitments=[]; let editingId=null; let miniMap=null; let miniLayer=null; let miniTileLayer=null; let selectedFeatureLayer=null; let featureCollection=null; let selectedConcejalBarrio=''; let concejalBackendReady=false; let concejalLoading=false;
  function persist(){document.getElementById('concejalSidebarCount').textContent=records.length+' actividades registradas en Neon';renderHistory();renderDashboard()}
  function mapConcejalActivity(r){return {id:r.id,barrio:r.barrio,description:r.descripcion||'',date:String(r.fecha||'').slice(0,10),createdAt:r.created_at||'',updatedAt:r.updated_at||''}}
  function mapConcejalCommitment(c){return {id:c.id,barrio:c.barrio,text:c.compromiso||'',with:c.adquirido_con||'',date:String(c.fecha||'').slice(0,10),deadline:c.fecha_limite?String(c.fecha_limite).slice(0,10):'',status:c.estado||'Pendiente',result:c.resultado||'',achieved:!!c.logrado,createdAt:c.created_at||'',updatedAt:c.updated_at||''}}
  async function loadConcejalFromNeon(){
    if(concejalLoading)return;
    if(!window.MIRA_CURRENT_USER)throw new Error('Inicia sesión para consultar la gestión del concejal.');
    if(!window.MIRA_DATA)throw new Error('El cliente de Neon no está disponible.');
    concejalLoading=true;
    const storageNotice=document.getElementById('concejalStorageNotice');
    if(storageNotice)storageNotice.textContent='Consultando actividades y compromisos en Neon…';
    try{
      const [activityRows,commitmentRows]=await Promise.all([
        window.MIRA_DATA.listConcejalActivities({limit:500}),
        window.MIRA_DATA.listConcejalCommitments({limit:500})
      ]);
      records=(activityRows||[]).map(mapConcejalActivity);
      commitments=(commitmentRows||[]).map(mapConcejalCommitment);
      concejalBackendReady=true;
      if(storageNotice)storageNotice.textContent='Conectado a Neon. Las actividades y los compromisos se guardan de forma centralizada.';
      persist();renderCommitments();renderDashboard();
      return true;
    }catch(error){
      concejalBackendReady=false;
      if(storageNotice)storageNotice.textContent='No fue posible consultar Neon: '+(error.message||'Error de conexión');
      throw error;
    }finally{concejalLoading=false}
  }
  window.addEventListener('mira:authenticated',()=>loadConcejalFromNeon().catch(error=>console.error('[MIRA Concejal] Error cargando Neon:',error)));
  function esc(v){return escapeActivityHtml(v)}
  function norm(v){return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()}
  function getNames(){return Object.keys(poligonosPorNombre||{}).sort((a,b)=>a.localeCompare(b,'es'))}
  function populateNames(){const names=getNames(); options.innerHTML=names.map(n=>'<option value="'+esc(n)+'"></option>').join(''); if(!names.length) fetch('./barrios_poligonos_kml_aportado.geojson').then(r=>r.ok?r.json():Promise.reject()).then(fc=>{featureCollection=fc;const ns=(fc.features||[]).map(f=>(f.properties&&(f.properties.name||f.properties.Name||f.properties.nombre||f.properties.NOMBRE))||'').filter(Boolean);options.innerHTML=[...new Set(ns)].sort((a,b)=>a.localeCompare(b,'es')).map(n=>'<option value="'+esc(n)+'"></option>').join('');}).catch(()=>{});else if(!featureCollection)fetch('./barrios_poligonos_kml_aportado.geojson').then(r=>r.ok?r.json():Promise.reject()).then(fc=>{featureCollection=fc;}).catch(()=>{});}
  function initMiniMap(){
    if(miniMap||!window.L)return;
    const el=document.getElementById('concejalMiniMap');
    if(!el)return;
    miniMap=L.map(el,{zoomControl:false,scrollWheelZoom:false,attributionControl:true,preferCanvas:true}).setView([4.8123,-74.3542],13);
    // La mini cartografía utiliza exactamente la misma fuente satelital que el mapa principal.
    miniTileLayer=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{
      minZoom:10,maxZoom:19,attribution:'Tiles © Esri',crossOrigin:true
    }).addTo(miniMap);
    miniLayer=L.geoJSON(null,{
      style:f=>{
        const p=f.properties||{},st=p.estilo_kml||{};
        return {
          color:st.line||p.stroke||p.color||'#36dce9',
          weight:Math.max(2,Number(st.lineWidth)||2),
          fillColor:st.fill||p.fill||p.color||'#20c7df',
          fillOpacity:Math.max(.18,Math.min(.38,Number(st.fillOpacity)||.26))
        };
      },
      onEachFeature:(f,l)=>{
        const p=f.properties||{},n=p.name||p.Name||p.nombre||p.NOMBRE||'Sector';
        l.bindTooltip(n,{sticky:true});
      }
    }).addTo(miniMap);
    const applyFeatureCollection=fc=>{
      if(!fc||!Array.isArray(fc.features))return;
      featureCollection=fc;
      if(miniLayer){miniLayer.clearLayers();miniLayer.addData(fc);}
      if(selectedConcejalBarrio)requestAnimationFrame(()=>focusBarrio(selectedConcejalBarrio));
    };
    if(featureCollection)applyFeatureCollection(featureCollection);
    else fetch('./barrios_poligonos_kml_aportado.geojson')
      .then(response=>{if(!response.ok)throw new Error('No fue posible cargar los polígonos territoriales.');return response.json();})
      .then(applyFeatureCollection)
      .catch(error=>console.warn('[MIRA Concejal] No se pudo cargar la cartografía del mini mapa:',error));
    setTimeout(()=>{if(miniMap){miniMap.invalidateSize({pan:false,animate:false});if(selectedConcejalBarrio)focusBarrio(selectedConcejalBarrio);}},220);
    miniMap.on('resize',()=>{if(selectedConcejalBarrio)focusBarrio(selectedConcejalBarrio);});
  }
  function findFeature(name){if(!featureCollection)return null;return (featureCollection.features||[]).find(f=>{const p=f.properties||{};return (p.name||p.Name||p.nombre||p.NOMBRE)===name})||null}
  function focusBarrio(name){
    selectedConcejalBarrio=String(name||'').trim();
    document.getElementById('concejalMapSelectedName').textContent=selectedConcejalBarrio||'Selecciona un barrio';
    if(!selectedConcejalBarrio){
      if(miniLayer)miniLayer.eachLayer(layer=>layer.setStyle({color:'#36dce9',weight:2,fillOpacity:.08}));
      return;
    }
    initMiniMap();populateNames();
    const mainLayer=poligonosPorNombre&&poligonosPorNombre[selectedConcejalBarrio];
    if(mainLayer&&map){try{map.fitBounds(mainLayer.getBounds(),{padding:[50,50],maxZoom:16});}catch(error){}}
    if(miniMap&&miniLayer){
      const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es').replace(/[^a-z0-9]+/g,' ').trim();
      const wanted=normalize(selectedConcejalBarrio);
      let matched=null;
      miniLayer.eachLayer(layer=>{
        const p=layer.feature&&layer.feature.properties||{};
        const n=p.name||p.Name||p.nombre||p.NOMBRE||'';
        const yes=normalize(n)===wanted;
        layer.setStyle({color:yes?'#ffffff':'#36dce9',weight:yes?4:1.5,fillColor:yes?'#24cde2':'#36dce9',fillOpacity:yes?.48:.035});
        if(yes)matched=layer;
      });
      if(matched){
        selectedFeatureLayer=matched;
        try{miniMap.fitBounds(matched.getBounds(),{padding:[22,22],maxZoom:16,animate:true,duration:.35});}catch(error){}
      }
    }
  }
  function showNotice(msg,type='success'){notice.textContent=msg;notice.classList.remove('hidden');notice.style.borderColor=type==='error'?'#fb7185':'#2dd4bf';}
  function resetForm(){editingId=null;form.reset();dateInput.value=new Date().toISOString().slice(0,10);document.getElementById('concejalFormTitle').textContent='Registrar actividad';document.getElementById('saveConcejalActivityBtn').textContent='Guardar actividad';document.getElementById('cancelEditConcejalBtn').classList.add('hidden');notice.classList.add('hidden');focusBarrio('')}
  async function openModule(){document.getElementById('activitiesPlaceholder').classList.add('hidden');workspace.classList.remove('hidden');document.getElementById('landing-hero-overlay').style.display='none';document.getElementById('landingHeaderControls').style.display='none';populateNames();initMiniMap();setTimeout(()=>{if(miniMap){miniMap.invalidateSize({pan:false,animate:false});if(selectedConcejalBarrio)focusBarrio(selectedConcejalBarrio);}},260);if(!concejalBackendReady){try{await loadConcejalFromNeon()}catch(error){console.error('[MIRA Concejal] No fue posible cargar datos:',error);showNotice('No se pudo conectar con Neon: '+(error.message||'Error desconocido'),'error')}}else{renderHistory();renderCommitments();renderDashboard()}}
  function closeModule(){workspace.classList.add('hidden');if(miniMap){miniMap.remove();miniMap=null;miniLayer=null;miniTileLayer=null;selectedFeatureLayer=null;}document.getElementById('landing-hero-overlay').style.display='none';document.getElementById('landingHeaderControls').style.display='none';}
  function renderHistory(){const q=norm(document.getElementById('concejalHistorySearch').value);const from=document.getElementById('concejalFilterDateFrom').value;const to=document.getElementById('concejalFilterDateTo').value;const barrio=norm(document.getElementById('concejalFilterBarrio').value);const filtered=records.slice().sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(b.updatedAt||b.createdAt||'').localeCompare(a.updatedAt||a.createdAt||'')).filter(r=>(!q||norm(r.description+' '+r.barrio).includes(q))&&(!from||r.date>=from)&&(!to||r.date<=to)&&(!barrio||norm(r.barrio).includes(barrio)));document.getElementById('concejalHistoryCount').textContent=filtered.length+' de '+records.length+' registros';list.innerHTML=filtered.length?filtered.map(r=>'<article class="concejal-history-item"><h3>'+esc(r.barrio)+'</h3><div class="concejal-history-meta"><span>📅 '+esc(r.date)+'</span><span>Registro: '+esc((r.createdAt||'').slice(0,10))+'</span></div><p class="concejal-history-description">'+esc(r.description)+'</p><div class="concejal-history-actions"><button type="button" data-concejal-edit="'+esc(r.id)+'">Editar</button><button type="button" data-concejal-map="'+esc(r.barrio)+'">Ver barrio en mapa</button></div></article>').join(''):'<div class="activity-empty-drive"><h3>No hay coincidencias</h3><p>Ajusta la búsqueda o los filtros para consultar el historial.</p></div>';list.querySelectorAll('[data-concejal-edit]').forEach(b=>b.addEventListener('click',()=>editRecord(b.dataset.concejalEdit)));list.querySelectorAll('[data-concejal-map]').forEach(b=>b.addEventListener('click',()=>{barrioInput.value=b.dataset.concejalMap;focusBarrio(b.dataset.concejalMap);document.getElementById('concejalBarrioInput').scrollIntoView({behavior:'smooth',block:'center'});}));document.getElementById('concejalSidebarCount').textContent=records.length+' actividades registradas';renderHistoryCommitments(q,from,to,barrio); }
  function editRecord(id){const r=records.find(x=>x.id===id);if(!r)return;editingId=id;barrioInput.value=r.barrio;descriptionInput.value=r.description;dateInput.value=r.date;focusBarrio(r.barrio);document.getElementById('concejalFormTitle').textContent='Editar actividad';document.getElementById('saveConcejalActivityBtn').textContent='Guardar cambios';document.getElementById('cancelEditConcejalBtn').classList.remove('hidden');document.getElementById('concejalTitle').scrollIntoView({behavior:'smooth',block:'start'});}
  form.addEventListener('submit',async e=>{e.preventDefault();const barrio=barrioInput.value.trim();const description=descriptionInput.value.trim();const date=dateInput.value;if(!barrio||!description||!date){showNotice('Completa el barrio, la actividad y la fecha.','error');return;}const names=getNames();if(names.length&&!names.some(n=>norm(n)===norm(barrio))){showNotice('Selecciona un barrio que exista en el listado territorial.','error');return;}if(!window.MIRA_CURRENT_USER){showNotice('Inicia sesión antes de guardar.','error');return;}if(!window.MIRA_DATA){showNotice('El servicio de Neon no está disponible.','error');return;}const button=document.getElementById('saveConcejalActivityBtn');button.disabled=true;try{const payload={barrio,descripcion:description,fecha:date,actualizado_por:window.MIRA_CURRENT_USER.email||null};if(editingId)await window.MIRA_DATA.updateConcejalActivity(editingId,payload);else await window.MIRA_DATA.createConcejalActivity({...payload,creado_por:window.MIRA_CURRENT_USER.email||null});await loadConcejalFromNeon();resetForm();showNotice(editingId?'Actividad actualizada correctamente en Neon.':'Actividad guardada correctamente en Neon.','success');}catch(error){console.error('[MIRA Concejal] Error guardando actividad:',error);showNotice('No fue posible guardar en Neon: '+(error.message||'Error desconocido'),'error')}finally{button.disabled=false}});
  barrioInput.addEventListener('input',()=>{const v=barrioInput.value.trim();const exact=getNames().find(n=>norm(n)===norm(v));if(exact)focusBarrio(exact);else document.getElementById('concejalMapSelectedName').textContent=v?'Selecciona un barrio válido':'Selecciona un barrio';});
  // Presentación personalizada de sugerencias de barrio, con el mismo estilo del selector de puestos.
  // No modifica la lógica de guardado ni los filtros; solo reemplaza el desplegable nativo no estilizable.
  const barrioDropdown=document.getElementById('concejalBarrioDropdown');
  const filterBarrioInput=document.getElementById('concejalFilterBarrio');
  const filterBarrioDropdown=document.getElementById('concejalFilterBarrioDropdown');
  function renderBarrioSuggestions(input,menu,mode){
    if(!input||!menu)return;
    const query=norm(input.value.trim());
    // No desplegar todos los barrios al enfocar: exigir texto de búsqueda.
    // Reduce la lista visual y evita que el selector cubra el formulario.
    if(query.length<1){
      menu.innerHTML='<div class="mira-combobox-empty">Escribe el nombre de un barrio o sector para buscarlo.</div>';
      menu.classList.remove('hidden');
      input.setAttribute('aria-expanded','true');
      return;
    }
    const names=getNames().filter(n=>norm(n).includes(query)).slice(0,30);
    menu.innerHTML=names.length?names.map(n=>'<button type="button" class="mira-combobox-option" role="option" data-barrio-option="'+esc(n)+'">'+esc(n)+'</button>').join(''):'<div class="mira-combobox-empty">No hay barrios coincidentes</div>';
    menu.classList.remove('hidden');input.setAttribute('aria-expanded','true');
    menu.querySelectorAll('[data-barrio-option]').forEach(option=>{
      option.addEventListener('mousedown',event=>event.preventDefault());
      option.addEventListener('click',()=>{
        const selected=option.getAttribute('data-barrio-option')||'';
        input.value=selected;menu.classList.add('hidden');input.setAttribute('aria-expanded','false');
        if(mode==='register'){focusBarrio(selected);}
        else {renderHistory();}
      });
    });
  }
  function closeBarrioSuggestions(input,menu){if(menu){menu.classList.add('hidden');}if(input)input.setAttribute('aria-expanded','false');}
  if(barrioDropdown){
    barrioInput.removeAttribute('list');
    barrioInput.addEventListener('focus',()=>renderBarrioSuggestions(barrioInput,barrioDropdown,'register'));
    barrioInput.addEventListener('input',()=>renderBarrioSuggestions(barrioInput,barrioDropdown,'register'));
    barrioInput.addEventListener('keydown',event=>{if(event.key==='Escape')closeBarrioSuggestions(barrioInput,barrioDropdown);if(event.key==='ArrowDown'){event.preventDefault();barrioDropdown.querySelector('.mira-combobox-option')?.focus();}});
    barrioInput.addEventListener('blur',()=>setTimeout(()=>closeBarrioSuggestions(barrioInput,barrioDropdown),140));
  }
  if(filterBarrioInput&&filterBarrioDropdown){
    filterBarrioInput.removeAttribute('list');
    filterBarrioInput.addEventListener('focus',()=>renderBarrioSuggestions(filterBarrioInput,filterBarrioDropdown,'filter'));
    filterBarrioInput.addEventListener('input',()=>{renderBarrioSuggestions(filterBarrioInput,filterBarrioDropdown,'filter');renderHistory();});
    filterBarrioInput.addEventListener('keydown',event=>{if(event.key==='Escape')closeBarrioSuggestions(filterBarrioInput,filterBarrioDropdown);if(event.key==='ArrowDown'){event.preventDefault();filterBarrioDropdown.querySelector('.mira-combobox-option')?.focus();}});
    filterBarrioInput.addEventListener('blur',()=>setTimeout(()=>closeBarrioSuggestions(filterBarrioInput,filterBarrioDropdown),140));
  }

  // Extensión V26: compromisos, indicadores y exportación mensual compatible con Word.
  const commitmentForm=document.getElementById('concejalCommitmentForm');
  const commitmentList=document.getElementById('concejalCommitmentList');
  const commitmentNotice=document.getElementById('concejalCommitmentNotice');
  const commitmentBarrio=document.getElementById('concejalCommitmentBarrio');
  const commitmentDropdown=document.getElementById('concejalCommitmentBarrioDropdown');
  function persistCommitments(){renderCommitments();renderDashboard();renderHistoryCommitments()}
  function commitmentNoticeText(message,error=false){commitmentNotice.textContent=message;commitmentNotice.classList.remove('hidden');commitmentNotice.style.borderColor=error?'#fb7185':'#2dd4bf'}
  function renderDashboard(){const completed=commitments.filter(c=>c.status==='Cumplido').length;const achieved=commitments.filter(c=>c.achieved&&String(c.result||'').trim()).length;const total=commitments.length;const percent=total?Math.round(completed/total*100):0;document.getElementById('concejalKpiActivities').textContent=records.length;document.getElementById('concejalKpiCommitments').textContent=total;document.getElementById('concejalKpiCompleted').textContent=completed;document.getElementById('concejalKpiAchievements').textContent=achieved;document.getElementById('concejalProgressText').textContent=percent+'%';document.getElementById('concejalProgressBar').style.width=percent+'%';document.getElementById('concejalCommitmentCount').textContent=total+' compromiso'+(total===1?'':'s');}
  function renderCommitments(){if(!commitmentList)return;const q=norm(document.getElementById('concejalCommitmentSearch').value);const filtered=commitments.slice().sort((a,b)=>(b.date||'').localeCompare(a.date||'')).filter(c=>!q||norm([c.barrio,c.text,c.with,c.status,c.result].join(' ')).includes(q));commitmentList.innerHTML=filtered.length?filtered.map(c=>'<article class="concejal-history-item"><div class="concejal-commitment-card-head"><h3>'+esc(c.text)+'</h3><span class="concejal-status-pill" data-status="'+esc(c.status)+'">'+esc(c.status)+'</span></div><div class="concejal-history-meta"><span>🏘️ '+esc(c.barrio)+'</span><span>📅 '+esc(c.date)+'</span>'+(c.deadline?'<span>Vence: '+esc(c.deadline)+'</span>':'')+'</div><p class="concejal-history-description"><strong>Compromiso con:</strong> '+esc(c.with)+'</p><p class="concejal-history-description"><strong>Resultado obtenido:</strong> '+esc(c.result||'Sin resultado registrado')+'</p><p class="concejal-history-description"><strong>Se logró:</strong> '+(c.achieved?'Sí':'No marcado')+'</p><div class="concejal-history-actions"><button type="button" data-commitment-edit="'+esc(c.id)+'">Editar</button><button type="button" data-commitment-delete="'+esc(c.id)+'">Eliminar</button></div></article>').join(''):'<div class="activity-empty-drive"><h3>No hay compromisos coincidentes</h3><p>Registra un compromiso o ajusta la búsqueda.</p></div>';commitmentList.querySelectorAll('[data-commitment-edit]').forEach(b=>b.addEventListener('click',()=>editCommitment(b.dataset.commitmentEdit)));commitmentList.querySelectorAll('[data-commitment-delete]').forEach(b=>b.addEventListener('click',()=>{const item=commitments.find(c=>c.id===b.dataset.commitmentDelete);if(item&&confirm('¿Eliminar definitivamente este compromiso de Neon?')){(async()=>{try{await window.MIRA_DATA.deleteConcejalCommitment(item.id);await loadConcejalFromNeon();commitmentNoticeText('Compromiso eliminado de Neon.')}catch(error){commitmentNoticeText('No fue posible eliminar en Neon: '+(error.message||'Error desconocido'),true)}})()}}));}
  function renderHistoryCommitments(qOverride,fromOverride,toOverride,barrioOverride){
    const target=document.getElementById('concejalHistoryCommitmentList');if(!target)return;
    const q=typeof qOverride==='string'?qOverride:norm(document.getElementById('concejalHistorySearch').value);
    const from=typeof fromOverride==='string'?fromOverride:document.getElementById('concejalFilterDateFrom').value;
    const to=typeof toOverride==='string'?toOverride:document.getElementById('concejalFilterDateTo').value;
    const barrio=typeof barrioOverride==='string'?barrioOverride:norm(document.getElementById('concejalFilterBarrio').value);
    const filtered=commitments.slice().sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(b.updatedAt||b.createdAt||'').localeCompare(a.updatedAt||a.createdAt||'')).filter(c=>(!q||norm([c.text,c.barrio,c.with,c.status,c.result].join(' ')).includes(q))&&(!from||((c.date||'')>=from))&&(!to||((c.date||'')<=to))&&(!barrio||norm(c.barrio).includes(barrio)));
    const count=document.getElementById('concejalHistoryCommitmentCount');if(count)count.textContent=filtered.length+' de '+commitments.length+' compromisos';
    target.innerHTML=filtered.length?filtered.map(c=>'<article class="concejal-history-item"><div class="concejal-commitment-card-head"><h3>'+esc(c.text)+'</h3><span class="concejal-status-pill" data-status="'+esc(c.status)+'">'+esc(c.status)+'</span></div><div class="concejal-history-meta"><span>🏘️ '+esc(c.barrio)+'</span><span>📅 '+esc(c.date)+'</span>'+(c.deadline?'<span>Vence: '+esc(c.deadline)+'</span>':'')+'</div><p class="concejal-history-description"><strong>Compromiso con:</strong> '+esc(c.with)+'</p><p class="concejal-history-description"><strong>Resultado obtenido:</strong> '+esc(c.result||'Sin resultado registrado')+'</p><p class="concejal-history-description"><strong>Se logró:</strong> '+(c.achieved?'Sí':'No marcado')+'</p><div class="concejal-history-actions"><button type="button" data-history-commitment-edit="'+esc(c.id)+'">Editar</button></div></article>').join(''):'<div class="activity-empty-drive"><h3>No hay compromisos coincidentes</h3><p>Ajusta la búsqueda o registra un compromiso nuevo.</p></div>';
    target.querySelectorAll('[data-history-commitment-edit]').forEach(b=>b.addEventListener('click',()=>{setConcejalView('register');setRegisterKind('commitment');editCommitment(b.dataset.historyCommitmentEdit)}));
  }
  function resetCommitmentForm(){commitmentForm.reset();document.getElementById('concejalCommitmentId').value='';document.getElementById('concejalCommitmentDate').value=new Date().toISOString().slice(0,10);document.getElementById('saveConcejalCommitmentBtn').textContent='Guardar compromiso';document.getElementById('cancelConcejalCommitmentEditBtn').classList.add('hidden');commitmentNotice.classList.add('hidden')}
  function editCommitment(id){const c=commitments.find(x=>x.id===id);if(!c)return;document.getElementById('concejalCommitmentId').value=c.id;commitmentBarrio.value=c.barrio;document.getElementById('concejalCommitmentText').value=c.text;document.getElementById('concejalCommitmentWith').value=c.with;document.getElementById('concejalCommitmentDate').value=c.date;document.getElementById('concejalCommitmentDeadline').value=c.deadline||'';document.getElementById('concejalCommitmentStatus').value=c.status;document.getElementById('concejalCommitmentResult').value=c.result||'';document.getElementById('concejalCommitmentAchieved').checked=!!c.achieved;document.getElementById('saveConcejalCommitmentBtn').textContent='Guardar cambios';document.getElementById('cancelConcejalCommitmentEditBtn').classList.remove('hidden');commitmentForm.scrollIntoView({behavior:'smooth',block:'center'})}
  commitmentForm.addEventListener('submit',async e=>{e.preventDefault();const barrio=commitmentBarrio.value.trim();const validNames=getNames();if(validNames.length&&!validNames.some(n=>norm(n)===norm(barrio))){commitmentNoticeText('Selecciona un barrio válido de la lista territorial.',true);return}const achieved=document.getElementById('concejalCommitmentAchieved').checked;const result=document.getElementById('concejalCommitmentResult').value.trim();if(achieved&&!result){commitmentNoticeText('Describe el resultado obtenido antes de marcar “Se logró”.',true);return}if(!window.MIRA_CURRENT_USER){commitmentNoticeText('Inicia sesión antes de guardar.',true);return}const id=document.getElementById('concejalCommitmentId').value;const button=document.getElementById('saveConcejalCommitmentBtn');button.disabled=true;try{const payload={barrio,compromiso:document.getElementById('concejalCommitmentText').value.trim(),adquirido_con:document.getElementById('concejalCommitmentWith').value.trim(),fecha:document.getElementById('concejalCommitmentDate').value,fecha_limite:document.getElementById('concejalCommitmentDeadline').value||null,estado:document.getElementById('concejalCommitmentStatus').value,resultado:result||null,logrado:achieved,actualizado_por:window.MIRA_CURRENT_USER.email||null};if(id)await window.MIRA_DATA.updateConcejalCommitment(id,payload);else await window.MIRA_DATA.createConcejalCommitment({...payload,creado_por:window.MIRA_CURRENT_USER.email||null});await loadConcejalFromNeon();resetCommitmentForm();commitmentNoticeText(id?'Compromiso actualizado correctamente en Neon.':'Compromiso guardado correctamente en Neon.')}catch(error){console.error('[MIRA Concejal] Error guardando compromiso:',error);commitmentNoticeText('No fue posible guardar en Neon: '+(error.message||'Error desconocido'),true)}finally{button.disabled=false}});
  document.getElementById('cancelConcejalCommitmentEditBtn').addEventListener('click',resetCommitmentForm);
  document.getElementById('concejalCommitmentSearch').addEventListener('input',renderCommitments);
  function renderCommitmentSuggestions(){const query=norm(commitmentBarrio.value);const names=getNames().filter(n=>!query||norm(n).includes(query)).slice(0,80);commitmentDropdown.innerHTML=names.length?names.map(n=>'<button type="button" class="mira-combobox-option" role="option" data-commitment-barrio="'+esc(n)+'">'+esc(n)+'</button>').join(''):'<div class="mira-combobox-empty">No hay barrios coincidentes</div>';commitmentDropdown.classList.remove('hidden');commitmentBarrio.setAttribute('aria-expanded','true');commitmentDropdown.querySelectorAll('[data-commitment-barrio]').forEach(b=>b.addEventListener('mousedown',e=>e.preventDefault()));commitmentDropdown.querySelectorAll('[data-commitment-barrio]').forEach(b=>b.addEventListener('click',()=>{commitmentBarrio.value=b.dataset.commitmentBarrio;commitmentDropdown.classList.add('hidden');commitmentBarrio.setAttribute('aria-expanded','false')}))}
  commitmentBarrio.addEventListener('focus',renderCommitmentSuggestions);commitmentBarrio.addEventListener('input',renderCommitmentSuggestions);commitmentBarrio.addEventListener('blur',()=>setTimeout(()=>{commitmentDropdown.classList.add('hidden');commitmentBarrio.setAttribute('aria-expanded','false')},140));
  function downloadMonthlyReport(){
    const month=document.getElementById('concejalReportMonth').value;
    const includeActivities=document.getElementById('concejalReportIncludeActivities').checked;
    const includeCommitments=document.getElementById('concejalReportIncludeCommitments').checked;
    if(!month){alert('Selecciona el mes del informe.');return}
    if(!includeActivities&&!includeCommitments){alert('Selecciona Actividades, Compromisos y logros, o ambas opciones.');return}
    const monthActivities=includeActivities?records.filter(r=>(r.date||'').slice(0,7)===month).sort((a,b)=>(a.date||'').localeCompare(b.date||'')):[];
    const monthCommitments=includeCommitments?commitments.filter(c=>(c.date||'').slice(0,7)===month||(c.updatedAt||'').slice(0,7)===month).sort((a,b)=>(a.date||'').localeCompare(b.date||'')):[];
    const achievements=monthCommitments.filter(c=>c.achieved&&String(c.result||'').trim());
    const monthLabel=new Date(month+'-15T12:00:00').toLocaleDateString('es-CO',{month:'long',year:'numeric'});
    const rowsActivities=monthActivities.length?monthActivities.map((r,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(r.date)+'</td><td>'+esc(r.barrio)+'</td><td>'+esc(r.description)+'</td></tr>').join(''):'<tr><td colspan="4">Sin actividades registradas en este mes.</td></tr>';
    const rowsCommitments=monthCommitments.length?monthCommitments.map((c,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(c.barrio)+'</td><td>'+esc(c.text)+'</td><td>'+esc(c.with)+'</td><td>'+esc(c.status)+'</td><td>'+(c.achieved?'Sí':'No')+'</td><td>'+esc(c.result||'Sin resultado registrado')+'</td></tr>').join(''):'<tr><td colspan="7">Sin compromisos registrados o actualizados en este mes.</td></tr>';
    const summary='<div class="summary">'+(includeActivities?'<div><strong>Actividades</strong><br>'+monthActivities.length+'</div>':'')+(includeCommitments?'<div><strong>Compromisos</strong><br>'+monthCommitments.length+'</div><div><strong>Cumplidos</strong><br>'+monthCommitments.filter(c=>c.status==='Cumplido').length+'</div><div><strong>Logros registrados</strong><br>'+achievements.length+'</div>':'')+'</div>';
    const activitiesSection=includeActivities?'<h2>Actividades realizadas</h2><table><thead><tr><th>#</th><th>Fecha</th><th>Barrio/sector</th><th>Actividad</th></tr></thead><tbody>'+rowsActivities+'</tbody></table>':'';
    const commitmentsSection=includeCommitments?'<h2>Compromisos y seguimiento</h2><table><thead><tr><th>#</th><th>Barrio/sector</th><th>Compromiso</th><th>Adquirido con</th><th>Estado</th><th>¿Se logró?</th><th>Resultado obtenido</th></tr></thead><tbody>'+rowsCommitments+'</tbody></table><h2>Logros del periodo</h2>'+(achievements.length?'<ul>'+achievements.map(c=>'<li><strong>'+esc(c.barrio)+' — '+esc(c.text)+':</strong> '+esc(c.result)+'</li>').join('')+'</ul>':'<p>No hay logros marcados y descritos para este periodo.</p>'):'';
    const scopeLabel=includeActivities&&includeCommitments?'Actividades y compromisos':includeActivities?'Solo actividades':'Solo compromisos y logros';
    const html='<!doctype html><html><head><meta charset="utf-8"><title>Informe mensual de gestión - '+esc(monthLabel)+'</title><style>body{font-family:Arial,sans-serif;color:#1f2937;line-height:1.45}h1,h2{color:#123b5b}table{width:100%;border-collapse:collapse;margin:12px 0 24px}th,td{border:1px solid #cbd5e1;padding:7px;text-align:left;vertical-align:top;font-size:10pt}th{background:#eaf3f8}.summary{display:flex;gap:18px;flex-wrap:wrap}.summary div{border:1px solid #cbd5e1;padding:10px;min-width:130px}</style></head><body><h1>Informe mensual de gestión territorial</h1><p><strong>Periodo:</strong> '+esc(monthLabel)+'</p><p><strong>Contenido:</strong> '+scopeLabel+'</p><p>Informe generado a partir de los registros disponibles en Territorio Faca.</p>'+summary+activitiesSection+commitmentsSection+'<h2>Observaciones para revisión</h2><p>Completar aquí las conclusiones cualitativas, dificultades, articulaciones institucionales y acciones previstas para el siguiente mes.</p><p><em>Nota: este informe se genera a partir de los registros consultados desde la base centralizada Neon.</em></p></body></html>';
    const blob=new Blob(['\ufeff',html],{type:'application/msword'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='Informe_Gestion_Concejal_'+month+'_'+(includeActivities&&includeCommitments?'completo':includeActivities?'actividades':'compromisos')+'.doc';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500)
  }
  document.getElementById('downloadConcejalReportBtn').addEventListener('click',downloadMonthlyReport);
  const monthField=document.getElementById('concejalReportMonth');monthField.value=new Date().toISOString().slice(0,7);
  // Extend persistence/render callbacks without changing the existing activity model.
  const originalPersist=persist; persist=function(){originalPersist();renderDashboard()};
  renderCommitments();renderDashboard();

  function setConcejalView(view){
    const views={register:document.getElementById('concejalRegisterView'),history:document.getElementById('concejalHistoryView'),management:document.getElementById('concejalManagementView'),people:document.getElementById('concejalPeopleView')};
    Object.entries(views).forEach(([key,node])=>{if(node)node.classList.toggle('hidden',key!==view)});
    document.querySelectorAll('#concejalWorkspace [data-concejal-view]').forEach(btn=>{const active=btn.dataset.concejalView===view;btn.classList.toggle('is-active',active);btn.setAttribute('aria-current',active?'page':'false')});
    if(view==='history'){renderHistory();const f=document.getElementById('concejalHistorySearch');if(f)setTimeout(()=>f.focus({preventScroll:true}),80)}
    if(view==='management'){renderDashboard();renderCommitments()}
    if(view==='people'){loadConcejalPeople()}
    if(view==='register'){const kind=document.querySelector('#concejalWorkspace [data-register-kind].is-active')?.dataset.registerKind||'activity';setRegisterKind(kind);}
    if(miniMap)setTimeout(()=>miniMap.invalidateSize(),120);
  }
  function setRegisterKind(kind){
    const activity=kind==='activity';
    document.getElementById('concejalActivityRegisterPane').classList.toggle('hidden',!activity);
    document.getElementById('concejalCommitmentRegisterPane').classList.toggle('hidden',activity);
    document.querySelectorAll('#concejalWorkspace [data-register-kind]').forEach(btn=>{const active=btn.dataset.registerKind===kind;btn.classList.toggle('is-active',active);btn.setAttribute('aria-selected',active?'true':'false')});
    if(!activity){renderCommitmentSuggestions();setTimeout(()=>commitmentBarrio.focus({preventScroll:true}),50)}
    else if(miniMap)setTimeout(()=>miniMap.invalidateSize(),120);
  }
  let concejalPeopleCache=[];
  let concejalPeopleRequest=0;
  function concejalPersonNotice(message,isError=false){
    const notice=document.getElementById('concejalPeopleNotice');
    if(!notice)return;
    notice.textContent=message;
    notice.classList.remove('hidden');
    notice.style.borderColor=isError?'#fb7185':'#2dd4bf';
  }
  function renderConcejalPeople(query=''){
    const body=document.getElementById('concejalPeopleBody');
    const count=document.getElementById('concejalPeopleCount');
    if(!body||!count)return;
    const term=String(query||'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    const rows=concejalPeopleCache.filter(p=>{
      const full=[p.nombres,p.apellidos,p.cedula,p.telefono,p.puesto_votacion,p.mesa_votacion].join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
      return !term||full.includes(term);
    });
    count.textContent=rows.length+' personas externas';
    body.innerHTML=rows.length?rows.map(p=>{
      const name=[p.nombres,p.apellidos].filter(Boolean).join(' ')||'Sin nombre';
      return '<tr><td>'+esc(name)+'</td><td>'+esc(p.cedula||'—')+'</td><td>'+esc(p.telefono||'—')+'</td><td>'+esc(p.puesto_votacion||'—')+'</td><td>'+esc(p.mesa_votacion||'—')+'</td><td>'+(p.activo===false?'Inactivo':'Activo')+'</td><td><button type="button" class="activity-row-btn" data-concejal-person-edit="'+esc(p.id)+'">Editar</button></td></tr>';
    }).join(''):'<tr><td colspan="7">No hay personas externas que coincidan con la búsqueda.</td></tr>';
    body.querySelectorAll('[data-concejal-person-edit]').forEach(btn=>btn.addEventListener('click',()=>editConcejalPerson(btn.dataset.concejalPersonEdit)));
  }
  async function loadConcejalPeople(){
    const body=document.getElementById('concejalPeopleBody');
    const search=document.getElementById('concejalPeopleSearch');
    const request=++concejalPeopleRequest;
    try{
      if(!window.MIRA_DATA||typeof window.MIRA_DATA.listPeople!=='function')throw new Error('La conexión con la base central de personas no está disponible.');
      if(body)body.innerHTML='<tr><td colspan="7">Consultando censo…</td></tr>';
      concejalPeopleNotice('Consultando la base centralizada…');
      const rows=await window.MIRA_DATA.listPeople({limit:1000,tipoParticipacion:'externo'});
      if(request!==concejalPeopleRequest)return;
      concejalPeopleCache=Array.isArray(rows)?rows:[];
      renderConcejalPeople(search?.value||'');
      document.getElementById('concejalPeopleNotice').classList.add('hidden');
    }catch(error){
      if(request!==concejalPeopleRequest)return;
      if(body)body.innerHTML='<tr><td colspan="7">No fue posible consultar el censo.</td></tr>';
      concejalPersonNotice('Error al consultar Neon: '+(error.message||'Error desconocido'),true);
      console.error('[MIRA Concejal] Error consultando censo:',error);
    }
  }
  function resetConcejalPersonForm(){
    const form=document.getElementById('concejalPersonForm');
    if(form)form.reset();
    document.getElementById('concejalPersonId').value='';
    document.getElementById('concejalPersonFormTitle').textContent='Registrar persona externa';
    document.getElementById('saveConcejalPersonBtn').textContent='Guardar persona externa';
    document.getElementById('cancelConcejalPersonEditBtn').classList.add('hidden');
  }
  function editConcejalPerson(id){
    const p=concejalPeopleCache.find(x=>x.id===id);
    if(!p)return;
    document.getElementById('concejalPersonId').value=p.id;
    document.getElementById('concejalPersonCedula').value=p.cedula||'';
    document.getElementById('concejalPersonNames').value=p.nombres||'';
    document.getElementById('concejalPersonSurnames').value=p.apellidos||'';
    document.getElementById('concejalPersonPhone').value=p.telefono||'';
    document.getElementById('concejalPersonEmail').value=p.correo||'';
    document.getElementById('concejalPersonAge').value=p.edad??'';
    document.getElementById('concejalPersonPollingPlace').value=p.puesto_votacion||'';
    document.getElementById('concejalPersonPollingTable').value=p.mesa_votacion||'';
    document.getElementById('concejalPersonNotes').value=p.observaciones||'';
    document.getElementById('concejalPersonConsent').checked=true;
    document.getElementById('concejalPersonFormTitle').textContent='Editar persona externa';
    document.getElementById('saveConcejalPersonBtn').textContent='Guardar cambios';
    document.getElementById('cancelConcejalPersonEditBtn').classList.remove('hidden');
    document.getElementById('concejalPersonForm').scrollIntoView({behavior:'smooth',block:'start'});
  }
  const concejalPersonForm=document.getElementById('concejalPersonForm');
  if(concejalPersonForm)concejalPersonForm.addEventListener('submit',async event=>{
    event.preventDefault();
    const button=document.getElementById('saveConcejalPersonBtn');
    if(!document.getElementById('concejalPersonConsent').checked){concejalPersonNotice('Debes confirmar la autorización de tratamiento de datos antes de guardar.',true);return;}
    const id=document.getElementById('concejalPersonId').value;
    const cedula=document.getElementById('concejalPersonCedula').value.replace(/\D/g,'');
    const names=document.getElementById('concejalPersonNames').value.trim();
    const surnames=document.getElementById('concejalPersonSurnames').value.trim();
    if(!cedula||!names||!surnames){concejalPersonNotice('Cédula, nombres y apellidos son obligatorios.',true);return;}
    button.disabled=true;
    try{
      const found=await window.MIRA_DATA.listPeople({cedula,limit:1});
      const existing=found?.[0];
      const payload={
        cedula,nombres:names,apellidos:surnames,
        telefono:document.getElementById('concejalPersonPhone').value.trim()||null,
        correo:document.getElementById('concejalPersonEmail').value.trim()||null,
        edad:document.getElementById('concejalPersonAge').value?Number(document.getElementById('concejalPersonAge').value):null,
        puesto_votacion:document.getElementById('concejalPersonPollingPlace').value.trim()||null,
        mesa_votacion:document.getElementById('concejalPersonPollingTable').value.trim()||null,
        tipo_participacion:'externo',
        observaciones:[document.getElementById('concejalPersonNotes').value.trim(), 'Autorización de tratamiento de datos confirmada en formulario el '+new Date().toLocaleString('es-CO')].filter(Boolean).join('\n'),
        actualizado_por:window.MIRA_CURRENT_USER?.email||null,
        activo:true
      };
      if(id){
        await window.MIRA_DATA.updatePerson(id,payload);
      }else if(existing){
        if(!confirm('Esta cédula ya existe en la base central. ¿Deseas actualizar esa ficha y clasificarla como EXTERNA para incluirla en el censo?'))return;
        await window.MIRA_DATA.updatePerson(existing.id,payload);
      }else{
        await window.MIRA_DATA.createPerson({...payload,creado_por:window.MIRA_CURRENT_USER?.email||null});
      }
      resetConcejalPersonForm();
      await loadConcejalPeople();
      concejalPersonNotice('La persona externa quedó guardada en la base centralizada.');
    }catch(error){
      concejalPersonNotice('No fue posible guardar la persona: '+(error.message||'Error desconocido'),true);
      console.error('[MIRA Concejal] Error guardando persona:',error);
    }finally{button.disabled=false;}
  });
  document.getElementById('cancelConcejalPersonEditBtn').addEventListener('click',resetConcejalPersonForm);
  document.getElementById('clearConcejalPersonFormBtn').addEventListener('click',resetConcejalPersonForm);
  document.getElementById('concejalPeopleSearch').addEventListener('input',()=>renderConcejalPeople(document.getElementById('concejalPeopleSearch').value));
  document.getElementById('refreshConcejalPeopleBtn').addEventListener('click',loadConcejalPeople);
  async function openConcejalView(view){await openModule();setConcejalView(view);setTimeout(()=>{if(view==='register'&&document.querySelector('#concejalWorkspace [data-register-kind].is-active')?.dataset.registerKind==='activity'){const field=document.getElementById('concejalBarrioInput');if(field)field.focus({preventScroll:true});}if(miniMap)miniMap.invalidateSize();},180)}
  document.getElementById('openConcejalRegisterBtn').addEventListener('click',()=>openConcejalView('register'));
  document.getElementById('openConcejalHistoryBtn').addEventListener('click',()=>openConcejalView('history'));
  document.getElementById('openConcejalManagementBtn').addEventListener('click',()=>openConcejalView('management'));
  document.getElementById('openConcejalPeopleBtn').addEventListener('click',()=>openConcejalView('people'));
  document.querySelectorAll('#concejalWorkspace [data-concejal-view]').forEach(btn=>btn.addEventListener('click',()=>setConcejalView(btn.dataset.concejalView)));
  document.querySelectorAll('#concejalWorkspace [data-register-kind]').forEach(btn=>btn.addEventListener('click',()=>setRegisterKind(btn.dataset.registerKind)));
  setConcejalView('register'); setRegisterKind('activity');
  document.getElementById('closeConcejalModuleBtn').addEventListener('click',closeModule);document.getElementById('cancelEditConcejalBtn').addEventListener('click',resetForm);
  window.addEventListener('mira:open-concejal-history',()=>{populateNames();initMiniMap();renderHistory();setTimeout(()=>miniMap&&miniMap.invalidateSize(),120)});
  ['concejalHistorySearch','concejalFilterDateFrom','concejalFilterDateTo','concejalFilterBarrio'].forEach(id=>document.getElementById(id).addEventListener('input',renderHistory));document.getElementById('resetConcejalFiltersBtn').addEventListener('click',()=>{['concejalHistorySearch','concejalFilterDateFrom','concejalFilterDateTo','concejalFilterBarrio'].forEach(id=>document.getElementById(id).value='');renderHistory()});
  // Expose a read-only accessor for the territorial popup to read the latest activity.
  window.MiraConcejalActivities={getLatestForBarrio:function(name){return records.filter(r=>norm(r.barrio)===norm(name)).sort((a,b)=>(b.date||'').localeCompare(a.date||''))[0]||null;},getAll:function(){return records.slice()}};
  // Sincronización entre dispositivos: consulta Neon periódicamente mientras el módulo está abierto.
  // Evita repintar los formularios si el usuario está escribiendo o editando un registro.
  const concejalSyncInterval=setInterval(()=>{
    if(document.hidden||workspace.classList.contains('hidden')||!window.MIRA_CURRENT_USER||concejalLoading)return;
    const active=document.activeElement;
    const isTyping=active&&(
      active.tagName==='INPUT'||
      active.tagName==='TEXTAREA'||
      active.tagName==='SELECT'||
      active.isContentEditable
    );
    if(isTyping&&((form&&form.contains(active))||(commitmentForm&&commitmentForm.contains(active))))return;
    loadConcejalFromNeon().catch(error=>console.warn('[MIRA Concejal] Sincronización automática pendiente:',error));
  },10000);
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden&&!workspace.classList.contains('hidden')){
      if(miniMap)miniMap.invalidateSize();
      if(window.MIRA_CURRENT_USER&&!concejalLoading)loadConcejalFromNeon().catch(error=>console.warn('[MIRA Concejal] No se pudo actualizar al volver a la pestaña:',error));
    }
  });
  document.getElementById('concejalActivityDate').value=new Date().toISOString().slice(0,10);populateNames();renderHistory();renderCommitments();renderDashboard();
})();


// V25: la casita es el único control para volver a la interfaz inicial.

/* ===== MTT Mobile: gesto pull-to-refresh cuando el contenedor está arriba ===== */
(function initMobilePullToRefresh(){
  if(window.__MTT_PULL_REFRESH_BOUND)return;
  window.__MTT_PULL_REFRESH_BOUND=true;
  if(!('ontouchstart' in window))return;
  let startX=0,startY=0,startAt=0,startTarget=null;
  const ignored='input,textarea,select,button,a,[contenteditable="true"],.leaflet-container,.leaflet-control,.testigo-media-buttons,.hidden-file-input';
  function scrollContainerAtTop(target){
    let node=target instanceof Element?target:null;
    while(node&&node!==document.body&&node!==document.documentElement){
      const style=getComputedStyle(node);
      const canScrollY=/(auto|scroll|overlay)/.test(style.overflowY)&&node.scrollHeight>node.clientHeight+2;
      if(canScrollY)return node.scrollTop<=2;
      node=node.parentElement;
    }
    const root=document.scrollingElement||document.documentElement;
    return root.scrollTop<=2;
  }
  document.addEventListener('touchstart',event=>{
    if(event.touches.length!==1)return;
    const touch=event.touches[0];
    startX=touch.clientX;startY=touch.clientY;startAt=Date.now();startTarget=event.target;
  },{passive:true,capture:true});
  document.addEventListener('touchend',event=>{
    if(!startTarget||event.changedTouches.length!==1)return;
    const touch=event.changedTouches[0];
    const dy=touch.clientY-startY,dx=Math.abs(touch.clientX-startX),elapsed=Date.now()-startAt;
    const target=startTarget;
    startTarget=null;
    if(dy<105||dx>55||elapsed>1400)return;
    if(target instanceof Element&&target.closest(ignored))return;
    if(!scrollContainerAtTop(target))return;
    const active=document.activeElement;
    if(active&&active.matches('input,textarea,select,[contenteditable="true"]'))return;
    window.location.reload();
  },{passive:true,capture:true});
  document.addEventListener('touchcancel',()=>{startTarget=null;},{passive:true,capture:true});
})();

window.addEventListener('mira:authenticated',()=>{window.__miraWasAuthenticated=true;});
