# Migración de lectura de pedidos y facturas (enero de 2027)

## Plazo y alcance

OpenAI fija el apagado de GPT-4.1-mini y de sus versiones fechadas para el 14 de enero de 2027; recomienda GPT-6 Luna. Referencias oficiales:
- https://developers.openai.com/api/docs/deprecations
- https://developers.openai.com/api/docs/models/gpt-6-luna

La base del cambio es rc.183, `3b569aa16029a5556ffe842f923b8ab5926ea3d5`. El código de las tres funciones de lectura coincide con el desplegado consultado en Supabase (interpretar v22, escaneo v1 y Gmail v20). No desplegar ni fusionar esta rama hasta la aprobación de Hugo.

| Función | API | Parámetros de Luna |
| --- | --- | --- |
| sg-interpretar | Chat Completions | `reasoning_effort: "none"`, `store: false` |
| sg10-escanear-factura | Responses | `reasoning: {effort: "none"}`, `store: false` |
| sg10-gmail | Responses | `reasoning: {effort: "none"}`, `store: false` |

Los prompts, formatos JSON, unidad, signo, autorización, límites de tiempo, procesamiento de Gmail, reglas de persistencia y deduplicación permanecen iguales. El escaneo manual deja el original para lectura manual si la respuesta está incompleta. No se cambia la base de datos, cron, interfaz, APK, ni se fusionan PR60/61.

### Configuración

- `OPENAI_MODEL` gobierna pedidos y `SG10_INVOICE_MODEL` las dos lecturas de factura.
- Los valores de estos secretos de producción no se han podido inspeccionar mediante el conector. El panel web requiere iniciar sesión. No se han leído ni cambiado claves ni secretos.
- El selector común elimina espacios y convierte valores ausentes, alias GPT-4.1/4o retirados y sus versiones fechadas a `gpt-6-luna`; así un secreto antiguo no sigue llamando a un modelo retirado. Si existiera un modelo alternativo expresamente configurado que no pertenece a esos grupos, se respeta y no se envía un parámetro de razonamiento incompatible. Antes del despliegue, confirmar los dos overrides y fijarlos a `gpt-6-luna` si esa es la elección.
- Se encontró una mención a GPT-4.1-mini en `sg-aguacatin-voz/legacy-uppercase.ts`. Es código de legado, no el punto de entrada actual de voz (usa ElevenLabs). No se cambia ni se despliega ese archivo. Si se reactiva el legado, migrarlo antes de hacerlo.

## Validación efectuada

`node --test tests/*.test.mjs`: 98 pruebas pasadas (87 anteriores + 11 nuevas). Se ejecutan los manejadores reales con proveedor HTTP y datos simulados: pedido de texto, foto y segunda revisión, factura escaneada, abono, factura Gmail, respuesta incompleta, unidades y kilos, JSON schema, permisos, hash/duplicado, privacidad y compatibilidad con secretos antiguos. No se utiliza la cuenta de OpenAI ni Supabase real en estas pruebas.

Las tres muestras en `tests/fixtures/ia-luna/` son ficticias, sin datos de clientes reales. Se ha comprobado la construcción de cuatro solicitudes en `node tests/luna-smoke.manual.mjs` sin acceso a red ni gasto.

### Pendiente antes de publicar (plan inicial; ver resultados de Playground al final)

1. Confirmar autorización de un pequeño consumo de API y disponer de una clave de un proyecto de pruebas para el ensayo HTTP directo. No utilizar claves de producción ni documentos reales.
2. Ejecutar `tests/luna-smoke.manual.mjs` con `SG_LUNA_SMOKE_APPROVED=1` y la clave de pruebas en `SG_LUNA_TEST_API_KEY` (introducirla fuera del código, sin imprimirla). Máximo cuatro solicitudes sin reintentos; comprobar cantidades, importes, kg, signos y uso/latencia. Por defecto el script no hace solicitudes. El ensayo HTTP directo con el script todavía no se ha ejecutado. Consultar el resultado de las cuatro pruebas reales de Playground más abajo; las pruebas simuladas por sí solas no acreditan precisión OCR real.
3. Revisar los overrides y las funciones de producción una vez más. No alterar los permisos/configuración JWT actuales ni usar flags de despliegue que cambien su estado. Preparar copia exacta de las funciones previas para rollback previo al 14 de enero; después, la versión anterior retirada ya no es una alternativa funcional.
4. Si el usuario autoriza explícitamente, desplegar solo las tres funciones y su helper; comprobar lectura de pedidos, escaneo y el importador con un entorno de prueba sin correo real. Validar permisos y comprobar cola, cron y capturas reales solo como parte de la operación ordinaria.
5. Supervisar posteriores resultados de importación y no dar por conciliados kilos y comisiones sin cotejo. Los duplicados y conflictos fiscales detectados anteriormente son una tarea separada, no se arreglan con el cambio de modelo.

La tarifa oficial de Luna para texto hasta 272K tokens es de 0,10 USD por millón de tokens de entrada y 0,50 USD por millón de salida. El rendimiento y coste efectivo de PDF e imágenes requieren medición de uso real.

## Resultado de la prueba real (30/12/2026)

Hugo autorizó cuatro pruebas reales con datos ficticios y un máximo de 0,10 USD. Se creó un proyecto OpenAI aislado de producción y se ejecutaron exactamente cuatro solicitudes en Responses Playground, seleccionando `gpt-6-luna`, servicio Standard, esfuerzo none, almacenamiento de logs desactivado y sin herramientas externas. No se usaron claves o datos de producción.

| Prueba | Resultado observado | Tokens entrada/salida |
| --- | --- | --- |
| Pedido de texto | 0,5 palet iceberg, 15 Kanzi (manzanas), 2 sacos patatas. Reconocimiento correcto; unidad Kanzi no explícita (normalización local verificada). El prompt abreviado devolvió «lectura literal» en lugar de «lectura», por lo que la prueba de formato de pedido completo no se da por superada en la API real. | 151 / 201 |
| Pedido desde imagen PNG | 10 cajas kiwi, 2 palets pera Conferencia y 0,5 palet iceberg; los tres artículos, cantidades, unidades y clave lectura correctos. | 622 / 183 |
| Factura PDF con esquema estricto factura_escaneada | PRUEBA-001, 5 bultos, 20 kg, 5 €/kg, base 100 €, IVA 4 €, total 104 €; CIF y fecha coinciden. | 719 / 154 |
| Abono PDF con esquema estricto factura_gmail | AB-001 rectifica PRUEBA-001, documentos 1, signo negativo correcto: −5 bultos, −20 kg, −100 € base, −4 € IVA, −104 € total. | 774 / 165 |

Total mostrado: 2.266 tokens de entrada y 703 de salida. A la tarifa estándar indicada por OpenAI, coste estimado de los tokens: 0,0005781 USD (<0,001 USD), sin reclamar facturación exacta no visible. Sin más llamadas. El PDF y el abono utilizaron los esquemas estrictos reales; pedidos usaron instrucciones abreviadas de lectura en Playground. No se ejecutó el script manual con clave API: falta la prueba de Chat Completions por HTTP directo con el prompt completo y el ensayo de extremo a extremo en Supabase aislado. No se publicaron funciones, no se cambió `main`, no se modificó Gmail, pedidos, facturas, permisos, ni comisiones reales. Pendiente aprobación de publicación.

## Comprobación en rama Supabase temporal (30/12/2026)

Hugo autorizó crear una rama temporal sin datos de producción, con coste de cómputo de 0,01344 USD/h más consumos y un máximo de una hora. Rama creada a las 09:08:32 de Madrid. Supabase informó `MIGRATIONS_FAILED` con proyecto de preview activo; no estaban presentes las tablas sg_members, sg_clients, sg_invoices ni las colas de Gmail. Se desplegaron los tres archivos y sus dependencias en la rama únicamente: sg-interpretar v23, sg10-escanear-factura v2 y sg10-gmail v21. Las tres devolvieron HTTP 401 ante un POST sin autenticación, confirmando que el runtime ejecuta los controles de acceso. No se probaron escrituras, correo ni extracción real en esa rama: el acceso al panel para configurar la clave de pruebas se canceló. La comprobación local de Deno no pudo descargar dependencias npm por conexión rechazada. La validación no es completa. Se eliminó la rama temporal a las 09:12, verificada ausente en la lista de ramas (menos de 4 minutos). Producción mantiene exactamente los hashes y versiones anteriores: interpretar v22, escaneo v1 y Gmail v20. No se ha aprobado la publicación de producción.
