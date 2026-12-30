# Optimización de E/S — validación previa a producción

Esta rama no despliega funciones ni ejecuta SQL. Los scripts de `supabase/setup`
son de activación manual, no migraciones automáticas. No contienen métricas
privadas, credenciales ni datos de producción.

## Cambios
- Gmail: comprobar el original por ruta de hash y tamaño; crear sin sobrescribir
  si falta. Si hubo una carrera, comprobar de nuevo. Los errores reales dejan
  el correo pendiente. El original de tamaño inesperado conserva el mecanismo
  previo de reparación; no se pierde la recuperación de PDF ya registrados.
- Comisiones: agrupar las pulsaciones repetidas de actualizar durante un cálculo
  del mismo rango/cuenta. Una escritura manual mantiene el refresco forzado.
  No cambia ninguna regla de liquidación ni amplía la caché existente.
- Push: conservar el cron de 20 segundos y lanzar la petición HTTP solo si
  alguna cola está disponible o corresponde un recordatorio de mensaje.
  Mantener el ID del cron, autenticación, permisos e historial. El script de
  reversión restaura el comando anterior.
- La frecuencia y cursor del importador de Gmail no se cambian. Tampoco se
  desactiva el historial cron ni se modifican tarifas, pedidos, radar o RLS.

## Pruebas
Ejecutar `node --test tests/gmail-import.test.mjs tests/commission-refresh.test.mjs`
(Node 24). Las pruebas usan datos ficticios y no llaman a servicios externos.
Antes de cualquier despliegue, validar en entorno aislado que el cliente
Storage de la versión fijada devuelve los campos y códigos esperados;
probar creación, PDF repetido, recuperación, tamaño anómalo, carrera, y
error de red. Comparar importación, abonos y escaneos con la versión anterior.

Para cron, probar con datos sintéticos todas las condiciones: cola vacía,
cada una de las tres colas elegibles, lease/reintento no vencido,
intentos agotados, mensaje pendiente de recordatorio y mensaje confirmado.
Verificar que no se invoca HTTP en vacío y sí en cada caso elegible, que la
reversión devuelve el comando anterior y que los demás cron siguen intactos.
Medir entrega real en Android y PWA, incluida pantalla bloqueada.

La lectura de pg_stat_statements debe compararse mediante diferencias de
contadores entre dos capturas sin reset y ventanas de mercado equivalentes.
No confundir bloques de temp, WAL y E/S física. No aplicar un cambio de memoria
global ni una eliminación de historial como parte de esta rama. El plan SQL
interno de comisiones todavía necesita una medición comparativa antes de
rediseñarlo. Solo tras las pruebas y aprobación explícita se desplegaría.
