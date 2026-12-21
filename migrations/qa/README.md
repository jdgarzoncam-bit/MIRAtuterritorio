
## Aplicadas en producción el 2026-12-20 (autorizadas expresamente)
- `20261220_pin_lockout_persist.sql` — verificada: 4 intentos "invalid", 5.º y siguientes "locked".
- `20261128_admin_schema_overview.sql` — aplicada; EXECUTE solo para `authenticated` (revocado a PUBLIC; el rol `anon` no existe en este proyecto).
- `20261220_admin_list_access_requests.sql` — aplicada en producción el 2026-12-20 (autorizada). Solo administrador activo; EXECUTE solo `authenticated`.
