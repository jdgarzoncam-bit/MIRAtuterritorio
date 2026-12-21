# Análisis profundo por módulo — MIRA Nexus (2026-12-20)

Alcance: funcionalidad, código fuente, escritorio (1440×900) y móvil (390×844), seguridad, rendimiento, accesibilidad y pruebas.
Método: pruebas automatizadas con Playwright (datos simulados, Leaflet simulado), consultas de solo lectura a Neon, lectura de código. **No verificado en hardware real** (iPhone, mapa Leaflet real, RPC reales con dos cuentas): marcado como "pendiente de prueba real".

## 1. Hallazgos transversales

| # | Hallazgo | Impacto | Estado |
|---|---|---|---|
| T1 | `pmu-navigation.js` (acordeón heredado) ignoraba clics durante su animación de ~400 ms (`busy`) → "el módulo no cambia / no carga" | Alto | **Corregido**: los clics se encolan y se reproducen; el último módulo pulsado siempre queda activo (prueba t63) |
| T2 | SheetJS bloqueaba el `<head>` | Medio (carga inicial) | **Corregido**: `defer` |
| T3 | `style.css` 421 KB, ~3.641 `!important`; cascada frágil | Medio (mantenibilidad, repintado) | Mitigado con `mira-bundle.css` (1 petición); refactor de fondo pendiente |
| T4 | `app.js` 280 KB monolítico, 76 `innerHTML`, 187 `addEventListener` vs 1 `removeEventListener` | Medio | Pendiente (dividir por módulo, escapar HTML) |
| T5 | 10 `setInterval`; ya pausados con pestaña oculta | Bajo | Mitigado |
| T6 | InfoMIRA pagina de 100 en 100 secuencialmente hasta 5.000 | **Alto en red lenta/móvil** (probable causa real del "lento") | Pendiente: paginar en servidor/carga bajo demanda |
| T7 | `backdrop-filter` en móvil → repintado costoso | Alto en móvil | **Corregido** (sin blur ≤900 px / táctil) |
| T8 | Referencias muertas: `btnSelectActividades`, `btnSelectTestigo`, `openTestigosModalBtn`, `floatingReopenBtn` | Bajo | Pendiente de limpieza |
| T9 | `app.js:2038` carga GeoJSON de respaldo desde `raw.githubusercontent.com/.../preview/neon-qa-control-admin/` (rama de QA) | Medio (acopla producción a una rama) | Pendiente: apuntar a archivo del propio sitio |
| T10 | Archivos sin uso en raíz: `barrios_poligonos_borrador_no_oficial.geojson` (132 KB), `ZONAS_LIDERES_MIRA_fuente.kml` (123 KB) | Bajo | Pendiente de confirmar con usted antes de borrar |
| T11 | SheetJS sin SRI; sin CSP | Medio (cadena de suministro) | Pendiente (autoalojar o SRI) |
| T12 | Token de sesión en `sessionStorage` | Medio (XSS lo expondría) | Aceptable con T4 resuelto; sin credenciales privadas en frontend (regla 12 OK) |
| T13 | PIN: constantes PBKDF2 en cliente (`mira-quick-modules.js`); vigencia 45 min / 5 intentos / bloqueo 15 min **no verificados del lado servidor en esta revisión** | Alto (regla 10/13) | Pendiente de verificación en RPC |
| T14 | Objetivos táctiles <44 px (26+ en escritorio; en móvil: filtros, botones de cierre, casillas 13–16 px de Barrios) | Medio (accesibilidad) | **Parcial**: corregidos botones/selects principales en móvil; casillas de Barrios pendientes |
| T15 | "Invalid origin" al ingresar: Neon Auth solo confía en `https://jdgarzoncam-bit.github.io` | Medio | Pendiente: agregar dominios (requiere su autorización) |

## 2. Por módulo (escritorio / móvil)

**InfoMIRA** (solo lectura). Escritorio: abre sin errores, búsqueda y filtro de estado funcionan. Móvil: botón buscar/reiniciar 44×42 (corregido a 44), campos 40 px (corregidos). Código: carga completa secuencial (T6). Riesgo: lentitud percibida. Prioridad alta.

**Base de datos general.** Abre sin errores en escritorio; en móvil se comporta como ventana. Depende de las mismas cargas que InfoMIRA. Pendiente: prueba real de exportación xlsx (SheetJS con `defer`: verificar que el botón espere a que cargue).

**Testigos.** Siempre muestra el bloqueo por renovación (regla del proyecto). Verificado en escritorio y móvil. Quedan emojis en pantallas internas (cosmético).

**Info Electoral (puestos).** Abre bien; filtro de año 40 px (corregido). Ventana móvil ya no se desplaza fuera de pantalla. Pendiente: prueba con datos reales de votación por persona/partido.

**Barrios y puestos.** 27 controles visibles en móvil; casillas de modo/selección de 13×13 px (T14, pendiente: ampliar el área táctil con `label`). Nombres al pasar el mouse corregidos (probar con Leaflet real). Reinicio de búsqueda al cambiar de módulo verificado.

**Actividades.** Pestañas 38 px y cierre 42 px (corregidos a 44). Nombres históricos intactos (regla 8). Producción: 2 actividades.

**Concejal.** Botones de 42 px → 44. Pendiente: tono azul residual en la cabecera; la lista de sugerencias de barrio se superpone en móvil.

**PQRS / Reportes ciudadanos.** Funcional; quedan emojis. Producción: 1 PQRS, 1 reporte.

**Permisos / Control Administrativo.** Solo administrador; solicitudes y mensajes aquí. Migración aplicada en producción (autorizada 2026-12-15). `access_requests`: 0 registros → flujo no probado con datos reales.

**Mapa (móvil).** Cambio de módulo reinicia búsqueda. Errores `map.hasLayer` solo del arnés (Leaflet simulado). Pendiente de prueba real.

**Mi cuenta / Mensajes / Notificaciones.** Mensajería casi en vivo (sondeo 3 s con ventana abierta, 15 s en reposo); estilo WhatsApp en móvil. Producción: 9 mensajes (funciona), 0 notificaciones (**nunca se han generado en producción**: verificar el disparador).

**Páginas públicas** (registro-usuario, reset-password, testigo-publico, actividad, testigos-admin). Enlazan el bundle. `actividad.html` depende de Leaflet por unpkg.

**Login / PIN.** Mensajes de error específicos; sin autocompletado erróneo. Ver T13 y T15.

## 3. Seguridad de base de datos (verificado en producción, solo lectura)
- RLS activo en 25/25 tablas de `mira` (las 3 de acceso de participantes se activaron con su autorización el 2026-12-16; ENABLE, sin FORCE).
- 38 funciones SECURITY DEFINER, todas con `search_path` fijo; 0 ejecutables por PUBLIC.
- Rama de producción de Neon **sin proteger** (requiere su decisión). Rama `tmp-nexus-account-test` conservada (regla 2).

## 4. Pruebas
`npm run validate`: 61 pasan / 0 fallan. Barridos Playwright: 9 chips en escritorio sin errores, clics rápidos (90 ms) terminan en el último módulo, 7 tarjetas móviles abren sin desbordamiento horizontal (scrollWidth 390). Fuente mínima observada 10,4 px (conviene ≥12 px; pendiente).

## 5. Orden recomendado
1. Verificar PIN en servidor (T13). 2. Paginación de InfoMIRA (T6). 3. Dominio de Neon Auth (T15, autorización). 4. Fallback GeoJSON propio (T9). 5. Dividir `app.js` y escapar `innerHTML` (T4). 6. Área táctil de casillas y fuente mínima (T14). 7. SRI/autoalojar SheetJS y Leaflet (T11). 8. Limpiar referencias y archivos sin uso (T8, T10). 9. Probar en iPhone y Leaflet real.

## Actualización (mismo día, tarde)
- T13 resuelto: bloqueo del PIN corregido y aplicado en producción (ver migrations/qa/README.md).
- T9 resuelto (respaldo GeoJSON del propio sitio). T10 resuelto (archivos sin uso eliminados del repositorio).
- Rama de producción de Neon: la protección no está disponible en el plan gratuito (HTTP 422).
- T15: dominios de confianza actuales = solo `https://jdgarzoncam-bit.github.io`; falta conocer el dominio adicional desde el que aparece el error.

## Actualización (noche)
- Botón "Módulos" de la portada móvil: quedaba una capa fija vacía tras cerrar el PIN que bloqueaba los toques → corregido (`mira-quick-modules.js`).
- Notificaciones en móvil: no existía la campana → añadida (historial servidor + punto de aviso).
- **Hueco funcional:** existía `resolve_access_request` pero ninguna función listaba las solicitudes pendientes para el administrador ni la interfaz las mostraba. Migración `migrations/qa/20261220_admin_list_access_requests.sql` probada en la rama temporal; **pendiente de autorización para producción**. La interfaz ya está lista y se oculta sola si la función no existe.
- `app.js`: la lista de puestos ya no usa `innerHTML` con datos; el resto de usos con datos dinámicos ya escapa (`escapeActivityHtml`/`escInfo`); el resto son plantillas estáticas.
- T4 (parcial): el módulo Concejal salió de `app.js` (4.110 → 3.724 líneas) a `concejal.js` (388 líneas, se carga justo después y usa los globales `map`, `poligonosPorNombre`, `escapeActivityHtml`). Probado: 61 pruebas, barrido de escritorio (26 botones, 0 errores) y apertura/historial en móvil.
- Migración `20261220_admin_list_access_requests.sql` aplicada en producción (autorizada 2026-12-20; EXECUTE solo `authenticated`).
- Exportación Excel: el código está entrelazado con cuatro módulos distintos; separarlo exige refactor por módulo (no se hizo para no arriesgar funciones que hoy exportan bien).
- 2026-12-21: `app.js` 3.484 líneas. Extraídos además: `recovery-ui.js`, `menu-transitions.js`, `pull-to-refresh.js` (cada uno se carga tras `app.js` y usa sus globales `adminLoginFormInline` / `manejarBotonFlotanteReapertura`). Verificado: 61 pruebas, barrido escritorio 26 botones 0 errores, Concejal móvil, recuperación de contraseña igual que antes del cambio. `vendor/xlsx.full.min.js` (SheetJS) subido por el usuario: el sitio ya usa copia propia.
- 2026-12-21 (causa de la demora de ~40 s del botón Módulos en iPhone): `mira-quick-modules.js` y el manejador del botón estaban DESPUÉS del script de Leaflet (unpkg, bloqueante); con una red lenta el navegador no ejecutaba nada posterior hasta descargarlo. Ahora `mira-quick-modules.js` (async) y `landing-modules.js` (async, con aviso "Cargando módulos…") se cargan antes de Leaflet. Reproducido con Leaflet retrasado 30 s: antes el PIN nunca aparecía en 70 s; ahora aparece en ~7 s mientras Leaflet sigue cargando. Se añadieron preconnect/modulepreload para unpkg y esm.sh.
