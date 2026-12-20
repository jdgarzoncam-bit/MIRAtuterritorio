# Auditoría de viabilidad, ramas y conexiones — 2026-11-27

Alcance: repositorio `jdgarzoncam-bit/MIRAtuterritorio` (rama `main`, commit `46fc467`), proyecto Neon `soft-bar-53270058` (`my-first-project`) y todas sus ramas. Solo se hicieron **lecturas** en Neon; no se ejecutó ningún cambio de esquema, permisos ni datos. No se pudo abrir el sitio publicado en GitHub Pages desde la sesión de auditoría, por lo que la comprobación visual en navegador sigue pendiente.

## Veredicto de viabilidad

**Viable**, con tres condiciones antes de crecer: (1) tener copias de seguridad reales, (2) registrar la evidencia de consentimiento de datos personales y (3) endurecer algunos ajustes de autenticación. La arquitectura (sitio estático + Neon Auth + Data API con RLS) es adecuada para el tamaño actual (596 personas, 1 actividad activa, 8 perfiles) y no tiene costo de servidor propio. La base de datos de producción está limpia: sin asistencias huérfanas, sin cédulas duplicadas y sin cédulas nulas.

## Estado verificado de producción (rama `production`, `br-winter-night-b758ke2j`)

| Elemento | Valor |
| --- | --- |
| Personas / asistencias / actividades | 596 / 43 / 1 (activa) |
| Perfiles de usuario | 8 (1 admin, 1 operator, 6 viewer; 4 viewer inactivos) |
| InfoMIRA red | 636 |
| Eventos de auditoría | 202 |
| RLS | Activo en todas las tablas de negocio |
| Tablas sin RLS | `participant_access_attempts`, `participant_access_pin_config`, `participant_access_sessions` (sin grants para los roles de la API: no explotable hoy) |
| Grants a `anonymous` | Solo `INSERT` en `pqrs` y `reportes_ciudadanos` |
| Funciones `SECURITY DEFINER` | Todas fijan `search_path`; solo las RPC públicas previstas son ejecutables por anónimos |
| Código vs. Neon | Auth y Data API apuntan al mismo endpoint de producción `ep-round-dawn-b7l3ya3h` |

## Ramas de Neon

| Rama | Estado | Diferencia con producción | Recomendación |
| --- | --- | --- | --- |
| `production` (por defecto) | lista | referencia | Proteger la rama (`protected`) |
| `qa-role-capabilities-2026-11-10` | lista | Mismo esquema (34 funciones); datos distintos (3 actividades, 21 asistencias, 62 permisos vs 48) | Mantener como QA principal; refrescar desde producción antes de la próxima migración |
| `qa-control-admin-2026-11-17` | lista | Sin tablas de acceso PIN; 18 funciones (vs 34) | Obsoleta: eliminar o recrear |
| `qa-audit-export-reportes-cleanup` | lista | Sin tablas de acceso PIN; 18 funciones | Obsoleta: eliminar |
| `qa-personas-integrity-2026-11-18` | lista | Sin tablas de acceso PIN; 19 funciones | Obsoleta: eliminar |
| `pre-sync-production-2026-11-24` | lista | Copia previa a la sincronización del 24/11 | Conservar unos días como punto de retorno y luego eliminar |
| `sync-test-production-2026-11-24` | lista | Aún contiene la tabla retirada `reportes_operativos` | Eliminar |
| `mira-crud-dev`, `mcp-migration-2026-11-03…` | archivadas | Antiguas | Eliminar |

El plan gratuito permite 10 ramas y hay 8 en uso; llegar al límite impediría crear la rama QA de la próxima migración. Ninguna rama QA debe usarse como espejo de producción ni promoverse.

El mismo organizador tiene otros dos proyectos (`laus-accesorios-qa`, regiones `us-east-1` y `sa-east-1`) que no pertenecen a este sistema; conviene confirmar que no se necesitan.

## Hallazgos y estado

### Corregido en esta revisión
1. **Inyección de HTML en el portal público** (`activity-portal.js`): nombre y lugar de la actividad se insertaban con `innerHTML` sin escapar en una página sin sesión. Ahora se construyen con `new Option(...)`. Versión de caché actualizada (`20261127-safe-options-1`).
2. **Versión única de `mira-data.js`** (`?v=20261127-data-unified-1`): había tres URLs distintas del mismo módulo, lo que crea instancias separadas y puede dejar una copia vieja en caché. Prueba de regresión incluida.
3. **Despliegue**: `pages.yml` valida (`npm run validate`) antes de publicar y publica solo los archivos del sitio (sin `docs/`, `migrations/`, `tests/`, workflows ni copias ZIP).
4. **ZIP de 410 KB versionado en la raíz** (copia antigua del proyecto con migraciones y documentos distintos): retirado del repositorio y añadido a `.gitignore`. Sigue disponible en el historial de Git.
5. **`package.json`, `scripts/check-syntax.cjs` y README**: se añadieron comandos `npm run validate`, y el README (estaba vacío) documenta estructura y reglas.
6. **Pruebas nuevas** (`tests/site-hygiene.test.cjs`, `tests/module-version-consistency.test.cjs`): referencias locales existentes, portal sin `innerHTML` interpolado, versión única del cliente de datos. Total: 42 pruebas, todas pasan.

### Pendiente (estado del 2026-11-27 — ver «Actualización 2026-11-28» al final, donde casi todo quedó ejecutado)
| Prioridad | Hallazgo | Acción recomendada |
| --- | --- | --- |
| Alta | **No hay snapshots ni programación de respaldo** en Neon y la retención de historial es de 6 horas | Crear un snapshot manual de `production` ya y programar uno periódico; exportar `personas` y `asistencias` cifradas fuera de Neon |
| Alta | **El consentimiento no se guarda**: `public_register_activity_participant_v2` recibe `p_consentimiento`, pero `personas` y `asistencias` no tienen columnas de consentimiento (solo `testigos_publicos`) | Migración en QA: `consentimiento_datos`, `consentimiento_en`, `consentimiento_version` y escribirlos en la RPC. Es evidencia necesaria bajo la Ley 1581 de 2012 |
| Alta | `revoke_sessions_on_password_reset = false` | Activarlo: un restablecimiento de contraseña debería cerrar las sesiones abiertas |
| Media | Neon Auth: `verify_email_on_sign_up` y `verify_email_on_sign_in` en `false` pero `require_email_verification` en `true`; configuración contradictoria | Unificar y probar el registro completo en QA |
| Media | `allow_localhost` y orígenes `localhost:8000` / `127.0.0.1:8000` activos en producción | Quitarlos de producción y dejarlos solo en una rama QA |
| Media | El correo de Auth sale de `auth@mail.myneon.app` (proveedor compartido) | Configurar un remitente propio para evitar spam y mejorar la confianza |
| Media | Rama `production` sin protección | Marcarla como protegida |
| Media | Sin CSP ni SRI para `unpkg.com`, `cdn.jsdelivr.net` y `esm.sh` (`@neondatabase/auth@0.7.0-beta`, versión beta) | Añadir `integrity` a las librerías, fijar la versión de Auth y valorar una CSP. No se calcularon los hashes porque la sesión no tiene salida a esas CDN |
| Media | `xlsx@0.18.5` es una versión con avisos de seguridad en el análisis de archivos; MIRA solo **escribe** Excel, por lo que la exposición es baja | Pasar a la versión oficial de SheetJS 0.20.x |
| Baja | El UUID del administrador principal está fijo en `pqrs.js` y `reportes.js` (`ADMIN_ID`) | Es solo control de interfaz (la seguridad real es RLS), pero conviene derivarlo de un rol del servidor |
| Baja | `mira-data.js` contiene un endpoint E-14 (`…-e14secure.compute…`) detrás de `assertTestigosEnabled`; el módulo de testigos está bloqueado | Confirmar si sigue vigente; si no, borrar el código muerto |
| Baja | Restos heredados: claves `faca_evidencias_testigos` y `mtt_*` en `localStorage` | Retirar cuando se confirme que ya no se usan |
| Baja | `app.js` tiene 4.067 líneas y `style.css` 8.618 | Dividir por módulos antes de añadir funciones nuevas |
| Baja | `docs/neon-security.sql` es un archivo histórico marcado "NO EJECUTAR" | Eliminarlo para que nadie lo ejecute por error |

## Hoja de ruta sugerida

1. **Esta semana**: snapshot de producción, activar revocación de sesiones al restablecer contraseña, quitar localhost de producción, proteger la rama `production`.
2. **Próximas dos semanas**: migración de consentimiento (primero en QA), política de tratamiento de datos visible en los formularios públicos, limpieza de ramas obsoletas.
3. **Siguiente mes**: SRI y CSP, actualizar SheetJS, dividir `app.js`, y una prueba de humo automatizada con navegador (Playwright) para los flujos de registro y de administración.
4. **Producto**: panel de tendencias de participación por barrio, recordatorio por WhatsApp a inscritos, y un reporte mensual automático para el concejal. Estas ideas dependen de la consolidación del consentimiento y de los respaldos.


---

## Actualización 2026-11-28 — ejecución de los puntos pendientes

Antes de cualquier cambio en producción se creó el snapshot `production-antes-de-hardening-2026-11-27` (`snap-aged-wind-b7u41l6e`). Los cambios de base de datos se probaron en una rama temporal creada desde `production` (ya eliminada) y después se aplicaron a producción. Todas las sentencias están en `migrations/`.

### Corrección de hallazgos anteriores de este informe
- **Consentimiento:** sí quedaba una huella (texto en `asistencias.observaciones`) y la RPC ya rechazaba registros sin consentimiento. Lo que faltaba eran campos estructurados y la versión de la política.
- **Verificación de correo en Auth:** no era una contradicción. El cliente envía el código a mano tras el registro (`registro-usuario.js`); activar el envío automático duplicaría los correos, por lo que se dejó como estaba.
- **SRI:** Leaflet (CSS y JS) ya lo tenía. Solo faltan SheetJS y el CSS de MapLibre.
- **`reportes_ciudadanos`:** no había un fallo para usuarios con sesión; el cliente siempre envía el reporte con el rol anónimo. El permiso `INSERT` de `authenticated` no se usaba y se retiró.

### Neon — hecho
| Punto | Resultado |
| --- | --- |
| Respaldo | Snapshot manual creado. **El plan gratuito no permite programar snapshots** (`backup schedule creation is not enabled`) ni proteger ramas (límite de ramas protegidas). Hay que repetir el snapshot manual antes de cada migración o subir de plan |
| Consentimiento | Columnas `consentimiento_datos/en/version` en `personas` y `asistencias`; la RPC las escribe (política `v1-2026-11`). **Corrige además un bug:** una persona que ya existía y se volvía a inscribir sin teléfono perdía el teléfono guardado. Los registros anteriores no se modificaron |
| Neon Auth | `revoke_sessions_on_password_reset` activado, `allow_localhost` desactivado y orígenes `localhost` retirados, nombre de aplicación en los correos: «MIRA TU TERRITORIO» |
| Ramas | Eliminadas `qa-control-admin-2026-11-17`, `qa-audit-export-reportes-cleanup`, `qa-personas-integrity-2026-11-18` y `sync-test-production-2026-11-24`. Quedan `production`, `qa-role-capabilities-2026-11-10`, `pre-sync-production-2026-11-24` y 2 archivadas |
| Seguridad RLS | Política de inserción anónima de reportes limitada a `estado='recibido'` y categorías válidas; `INSERT` de `authenticated` retirado; `PUBLIC` ya no ejecuta dos RPC |
| Integridad | CHECK de consentimiento consistente, correo único (sin distinguir mayúsculas) y una sola cuenta `admin` |
| Trigger que faltaba | `module_permissions_guard_last_view` activa la regla «no retirar el último permiso de consulta de una cuenta activa» |
| Limpieza | Eliminados `public.playing_with_neon`, `public_person_exists`, `public_person_exists_v2` e `idx_asistencias_persona` (redundante) |

### Neon — no se hizo, y por qué
- **Triggers de auditoría específicos** (`*_change_audit`): se conservan porque la interfaz lee esas tablas (`listPeopleAudit`, `listAttendanceAudit`, `listActivitiesAudit`).
- **`public_lookup_participant`** devuelve datos personales completos a quien tenga el PIN y un token válido. Es el diseño actual del formulario de actividades; enmascarar campos cambia la API y la interfaz, y requiere una decisión de producto.
- **`infomira_red`:** 34 cédulas aparecen repetidas (68 filas). Son datos importados y limpiarlos requiere decidir cuál registro conservar.
- **Correos de prueba:** no se envió ninguno. La herramienta solo funciona con un proveedor SMTP propio y no se dispuso de una dirección indicada por el propietario. Prueba manual recomendada: registrar una cuenta nueva (código OTP), pedir un restablecimiento de contraseña y comprobar que el enlace abre `reset-password.html` y que las sesiones anteriores se cierran.
- **Proveedor de correo:** sigue el compartido de Neon (`auth@mail.myneon.app`). Para producción conviene un SMTP propio para evitar Spam y límites.
- **Proyectos `laus-accesorios-qa`:** no pertenecen a este sistema; no se tocaron.

### Frontend — hecho
- Botón «Módulos» superpuesto en la portada móvil: `mira-mobile-performance.css` forzaba `display:grid` sobre un botón que debía estar oculto.
- Listener `mira:pmu-ready` registrado dos veces en `mobile-operations.js` y funciones de escape HTML duplicadas en `app.js` (ahora una sola).
- Objetivos táctiles de 44 px en filtros, buscador, pestañas y botones de cierre; campos de 16 px (evita el zoom de iOS); flecha de los `<select>` en el panel autenticado.
- Registro de usuario: enfriamiento de 30 s al reenviar el código y reintento si el correo ya tenía un registro sin confirmar (misma respuesta exista o no la cuenta, para no revelar correos registrados). Contraseña mínima unificada en 10 caracteres en el formulario de restablecimiento.
- Versiones de caché unificadas (`style.css`, `app.js`, `mobile-operations.js`, CSS móvil).

### Jank de transiciones — medido
Mismo recorrido con la CPU limitada 4× y renderizado por software, versión anterior frente a la corregida:

| Escenario | Fotograma medio | p95 | Fotogramas > 50 ms |
| --- | --- | --- | --- |
| Móvil: carrusel + abrir/cerrar 3 módulos | 26,0 → 18,4 ms | 66,7 → 33,2 ms | 33 → 5 |
| Móvil: solo el carrusel (6 pasos) | — | 17 ms | 0 (60 fps estables) |
| Escritorio: colapsar/expandir barra lateral ×6 | 18,9 → 18,3 ms | 33 → 33 ms | 4 → 1 (recálculo de estilos 385 → 201 ms) |

Causas corregidas: `backdrop-filter: blur(30px)` y sombras de 55 px en cada una de las 7 tarjetas apiladas, luces ambientales con `blur(150px)` activas detrás del panel, transiciones de 0,82 s con rebote sobre `width`/`min-width`/`border-radius`/`filter` en la barra lateral, y un pulso infinito sobre los bordes de las tarjetas de estadísticas.

Limitación: son mediciones sintéticas en un navegador de escritorio con la CPU limitada, no en un teléfono real. Aun así, la mejora relativa es la referencia útil.

### Evaluación por módulo (puntos a favor y en contra)
Revisión visual a 390 px con datos simulados (sin desbordes horizontales en los 7 módulos del Centro de Operaciones). No se probaron escrituras reales contra la base de datos desde la interfaz.

| Módulo | A favor | En contra / pendiente |
| --- | --- | --- |
| Centro de Operaciones (carrusel) | Navegación clara, 60 fps tras la corrección, historial del navegador integrado | Las flechas se ocultan en móvil (solo gesto y puntos) |
| InfoMIRA | Panel + mapa, datos enlazados con `personas` (618 de 636 filas) | 34 cédulas repetidas en la red importada; 18 filas sin cédula |
| Actividades y portal público | Registro con PIN, consentimiento estructurado, exportación a Excel, un solo flujo atómico | El formulario público muestra datos personales a quien tenga PIN y token; sin límite de consultas por token |
| PQRS | Política anónima con longitudes y estado inicial acotados | Un usuario autenticado podría insertar con otro estado (el CHECK de tabla lo cubre parcialmente) |
| Reportes ciudadanos | Política anónima endurecida | Sin notificación al concejal cuando entra un reporte |
| Concejal | Registro y seguimiento de gestión; formularios a 16 px en móvil | Sincronización cada 10 s mientras el módulo está abierto |
| Info Electoral / Barrios y puestos | Datos de puestos incrustados, sin latencia de red | Los puestos son una lista estática en `app.js`; actualizarlos requiere un despliegue |
| Testigos y Auditoría E-14 | Bloqueado en producción (RLS y `has_module_permission`) | Código local heredado (`faca_evidencias_testigos`, `localStorage`) aún referenciado; retirar en bloque cuando se descarte el módulo |
| Control administrativo | Roles, permisos por módulo y bitácora con RPC `SECURITY DEFINER` | El UUID del administrador principal está repetido en 6 archivos del cliente; una sola cuenta admin forzada por índice |
| Autenticación y correos | OTP por correo, restablecimiento con revocación de sesiones, aprobación administrativa | Remitente compartido de Neon; correos sin probar de extremo a extremo |

### Todavía pendiente
1. SRI para SheetJS (`xlsx@0.18.5`, pasar a 0.20.x) y para el CSS de MapLibre; una CSP. La sesión no tiene salida a las CDN para calcular los hashes.
2. Probar en un teléfono real y con la base de producción: login, registro con PIN, PQRS y reporte ciudadano.
3. Prueba de extremo a extremo de los correos (registro y restablecimiento) y SMTP propio.
4. Decidir el enmascaramiento de datos en `public_lookup_participant` y la limpieza de `infomira_red`.
5. Plan de pago de Neon si se necesitan snapshots programados y ramas protegidas.


---
## Actualización 2026-12-20 (validación contra el estado actual)
- RLS: las 3 tablas que aquí figuran sin RLS (`participant_access_*`) ya lo tienen; 25/25 tablas de `mira` con RLS.
- Conteos vigentes: 2 actividades (aquí 1), 356 eventos de auditoría (aquí 202), 616 personas, 636 InfoMIRA.
- Ramas de Neon: varias listadas como obsoletas ya están archivadas; sigue pendiente proteger la rama de producción.
- Veredicto: vigente como línea base histórica; las cifras deben leerse con esta actualización. Ver `ANALISIS_PROFUNDO_2026-12-20.md`.
