# MIRA NEXUS — Futuristic Spatial Glass Design System (fase 1)

Rama: `claude/mira-nexus-design-system` (QA; no toca `main`, PR #53 ni producción). Costo cero: sin librerías nuevas, sin fuentes remotas, sin paso de compilación.

## Actualización 2026-12-16 · identidad visual y móvil (vigente sobre lo anterior)
- **Paleta:** base grafito (`--id-bg #0A0D14`, superficies `rgba(20,24,35,.82)`, línea `rgba(255,255,255,.11/.2)`, texto `#EEF1F8`). El azul de marca (`#3F63F0` → `#2748C8`) queda sólo en acciones principales. Cada módulo tiene color propio (`--mod`): InfoMIRA `#FF7A9C`, Base de datos `#4CC9F0`, Testigos `#FFB547`, Info Electoral `#9A8BFF`, Barrios `#2DD4A8`, Actividades `#FF8A4C`, Concejal `#5C86FF`, PQRS `#A3E635`, Permisos `#CBD5E1`, Mapa `#F472B6` (fuente: `mira-icons.js` → `MIRA_MODCOLOR`).
- **Íconos:** `mira-icons.js` (`MIRA_ICONS`), duotono: trazo `currentColor` + relleno `var(--mod)`. Los usan el menú de escritorio y el carrusel móvil.
- **Barra superior (≥601 px):** menú de módulos centrado en su isla; búsqueda, mensajes, notificaciones y perfil en islas redondas independientes a la derecha.
- **Móvil (≤600 px):** carrusel con tarjeta por módulo; cada módulo abre como ventana a pantalla completa con barra única "‹ Volver"; InfoMIRA y Barrios muestran el mapa en una esfera de cristal inferior; sin acceso → pantalla completa con candado (`MiraAccount.showLock`).
- **Estilos:** `mira-nexus.css` + `mira-mobile-nexus.css` + `mira-identity.css` (+ `mira-mobile-performance.css`) se unen en `mira-bundle.css` con `npm run build:css`; el test `css-bundle` falla si el bundle está desactualizado. Capas: `@layer nx-keep, nx-off` (sólo lo listado en `nx-keep` conserva `backdrop-filter`).
- **Reglas aprendidas:** no centrar tarjetas con `transform` (iOS Safari lo dejaba sin aplicar; usar `inset:0; margin:auto`); eventos `mira:authenticated`/`mira:signed-out` se emiten en `window`; la mensajería consulta cada 3 s con el chat abierto y cada 15 s en segundo plano.

## Referentes (inspiración, sin copiar)
| Referente | Qué se tomó como criterio | Dónde se refleja |
|---|---|---|
| Linear / Vercel (Geist) | Jerarquía, neutros fríos, tipografía sobria, números tabulares | tokens `--nx-text*`, `.nx-num` |
| Raycast / Arc | Paleta de comandos por teclado | `mira-nexus.js` (Ctrl/⌘+K) |
| Apple (macOS) | Vidrio con borde luminoso y profundidad por capas | `.nx-glass`, `--nx-z0..z3` |
| Stripe / Retool / Airtable | Tablas legibles, sólidas, sin desenfoque en áreas de lectura | `.nx-table`, `.nx-reading` |
| Datadog / Palantir | Paneles densos de estado, color solo con significado | paleta Success/Warning/Danger |
Licencias: Geist (SIL OFL 1.1) y Lucide (ISC) permiten uso libre; en esta fase **no se descarga ni se enlaza ninguna fuente**: la pila es `Geist → Inter → system-ui` (usa Geist si el equipo la tiene). Autoalojar los `.woff2` de Geist es un paso posterior (archivo local, sin CDN).

## Qué contiene la fase 1
- `mira-nexus.css`: tokens oscuro/claro (paleta del prompt), vidrio principal/secundario/borde, desenfoque 22 px, radios 14–26, profundidad Z0–Z3, respaldo sin `backdrop-filter`, foco visible, botones/inputs/esqueletos, entradas escalonadas, tokens de movimiento (140–560 ms, solo `transform`/`opacity`) y `prefers-reduced-motion`.
- Acceso rediseñado (mismos ids y lógica; PIN, sesión y bloqueos no cambian), iconos SVG en lugar de emojis en esa vista, objetivos táctiles ≥ 44 px.
- Paleta de comandos: lista únicamente accesos que **ya están visibles y habilitados** para el usuario y los activa con `click()`; cada módulo conserva su autorización y la base de datos su RLS.

## Fase 2 (2026-11-29)
| # | Punto | Estado | Evidencia |
|---|---|---|---|
| 1 | Barra superior, migas, búsqueda universal, estado de conexión | Hecho (escritorio; en móvil se conserva la navegación actual) | Capturas Playwright; migas = módulo desplegado; el menú lateral colapsable ya existía y se reutiliza |
| 2 | Tabla avanzada propia (`mira-table.js`) | Componente hecho y probado; **aún sin conectar a un módulo** | 100 000 filas sintéticas → 16 filas en el DOM; ordenar, filtrar, paginar, columnas, densidad, CSV seguro (anti-fórmulas); 6 pruebas unitarias |
| 3 | Rediseño por módulo | **Pendiente**: requiere conectar cada módulo a la tabla/estados nuevos y datos QA | Se hará módulo por módulo para no romper reglas de negocio |
| 4 | Visor de esquema solo lectura | Hecho en QA: `migrations/qa/20261128_admin_schema_overview.sql` + `mira-schema-viewer.js` + `getSchemaOverview()` | Probada en transacción revertida (22 tablas, 34 funciones, no admin → 42501); **no aplicada en producción** (requiere autorización) |
| 5 | Gráficos con datos reales | Componente SVG listo (`mira-charts.js`, estado vacío sin inventar datos); falta alimentarlo desde cada módulo. MapLibre: sin evaluar (sin red para medir) | Prueba unitaria |
| 6 | Control administrativo | Ya existen aprobar/suspender/reactivar, roles, matriz de permisos por módulo y auditoría con RLS. **Falta** revocar sesiones: Neon Auth lo hace con su API de administración (clave de servidor), que no puede vivir en el frontend | Requiere una función de borde/servidor y tu autorización |

Siguientes pasos sugeridos: conectar la tabla a «Base de datos general» (lectura paginada en servidor con `fetchPage`), luego Actividades y Testigos; activar el visor de esquema en QA dentro de Control administrativo.

## Actualización 2026-12-20
Paleta oficial única: #0F172A, #1D4ED8, #3B82F6, #93C5FD, #DBEAFE, #F8FAFF. Los colores por módulo (`MIRA_MODCOLOR`) ciclan solo estos tonos. Objetivo táctil mínimo en móvil: 44 px. Tras editar cualquier CSS fuente: `node scripts/build-css.cjs`.
