# Android Auto — integración privada (borrador, no desplegar)

Este adaptador usa la categoría oficial de mensajería por notificaciones. No presenta pedidos ni gestión empresarial como conversaciones falsas. No inicia automáticamente una actividad de gestión en Android Auto. La APK habitual conserva sus funciones de pedidos.

## Contrato de servidor pendiente (bloqueo de publicación)

El servidor actual acepta mensajes entrantes de la zona clientes (sg10_submit_client_message), pero no existe una operación de respuesta bidireccional ni una cola nativa de mensajes de cliente. No se ha habilitado el productor FCM ni desplegado el endpoint de acciones.

- Añadir chat bidireccional con autorización de miembro del espacio, empresa y conversación, política RLS por empresa, comprobación de cuenta activa, y confirmación de persistencia antes de mostrar éxito.
- Registro opt-in de mensajes para Android Auto, separado de los avisos de pedidos. El productor debe verificar el dispositivo y la pertenencia al espacio antes de cada envío, y respetar las preferencias.
- FCM data: kind=mensaje_cliente, event=ID decimal, sender=nombre autorizado, body=texto, reply_capability y read_capability: dos secretos aleatorios independientes de 256 bits, codificados en 64 caracteres hexadecimales. No incluir JWT, credenciales de servicio o información de otros clientes.
- Endpoint POST sg10-auto-message-action: recibe event, action, capability, body (solo reply). Guardar exclusivamente hashes de capacidades, ámbito evento/usuario/dispositivo/espacio/empresa/acción, caducidad breve y revocación por salida o baja. Validar en servidor con transacción y consumir de forma idempotente; limitar frecuencia. Responder HTTP 200 {"ok":true} exclusivamente cuando la operación real se haya confirmado. Nunca reutilizar el identificador de evento como autorización.
- No publicar esta rama antes de completar el endpoint, visibilidad de respuestas en portal, protección de privacidad y pruebas de expiración, repetición, aislamiento entre empresas y revocación.

## Pruebas necesarias

Compilar APK de prueba; verificar recepción de un mensaje real, lectura, respuesta dictada, entrega en portal y marcado de lectura, pérdida de conexión, permiso denegado, sesión cerrada, varias conversaciones y ausencia de avisos duplicados. Probar Android Auto Desktop Head Unit y después coche estacionado. Distribución mediante fuente de confianza o modo de desarrollador autorizado para notificaciones de mensajería. La integración por notificaciones no garantiza un icono de inicio; para una bandeja de conversaciones se requiere una experiencia de mensajería con plantillas y revisión adicional.

Referencia oficial: https://developer.android.com/training/cars/communication/notification-messaging
