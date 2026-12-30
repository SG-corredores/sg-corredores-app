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

### Pendiente antes de publicar

1. Confirmar autorización de un pequeño consumo de API y disponer de una clave de un proyecto de pruebas. No utilizar claves de producción ni documentos reales.
2. Ejecutar `tests/luna-smoke.manual.mjs` con `SG_LUNA_SMOKE_APPROVED=1` y la clave de pruebas en `SG_LUNA_TEST_API_KEY` (introducirla fuera del código, sin imprimirla). Máximo cuatro solicitudes sin reintentos; comprobar cantidades, importes, kg, signos y uso/latencia. Por defecto el script no hace solicitudes. La API real de Luna **todavía no se ha probado**, y las pruebas simuladas no acreditan precisión OCR real.
3. Revisar los overrides y las funciones de producción una vez más. No alterar los permisos/configuración JWT actuales ni usar flags de despliegue que cambien su estado. Preparar copia exacta de las funciones previas para rollback previo al 14 de enero; después, la versión anterior retirada ya no es una alternativa funcional.
4. Si el usuario autoriza explícitamente, desplegar solo las tres funciones y su helper; comprobar lectura de pedidos, escaneo y el importador con un entorno de prueba sin correo real. Validar permisos y comprobar cola, cron y capturas reales solo como parte de la operación ordinaria.
5. Supervisar posteriores resultados de importación y no dar por conciliados kilos y comisiones sin cotejo. Los duplicados y conflictos fiscales detectados anteriormente son una tarea separada, no se arreglan con el cambio de modelo.

La tarifa oficial de Luna para texto hasta 272K tokens es de 0,10 USD por millón de tokens de entrada y 0,50 USD por millón de salida. El rendimiento y coste efectivo de PDF e imágenes requieren medición de uso real.
