# MIRA NEXUS — Futuristic Spatial Glass Design System (fase 1)

Rama: `claude/mira-nexus-design-system` (QA; no toca `main`, PR #53 ni producción). Costo cero: sin librerías nuevas, sin fuentes remotas, sin paso de compilación.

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

## Pendiente (siguientes fases, en este orden)
1. Barra superior + navegación lateral colapsable + migas de pan (reutilizando la navegación existente).
2. Tabla avanzada propia sin dependencias (virtualizada, paginación en servidor, filtros, columnas, CSV/Excel) — se descartó AG Grid porque Excel/servidor/agrupación son de pago.
3. Rediseño por módulo (Actividades, Participantes, InfoMIRA solo lectura, Testigos, Mapa, Reporte ciudadano, Control administrativo).
4. Visor de esquema de solo lectura (requiere una RPC solo-admin en QA; no se crea en producción sin autorización).
5. Gráficos con datos reales (SVG propio o Chart.js/ECharts, ambos gratuitos), evaluación MapLibre + OpenFreeMap.
6. Deuda: `style.css` tiene reglas `!important` superpuestas del login (líneas ~2633, 2790, 7436) y 146 `backdrop-filter`; se consolidarán al migrar cada vista.
