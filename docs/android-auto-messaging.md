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

## Alcance máximo autorizado — revisión 4 de diciembre de 2026

### Perfil estable: notificaciones de conversaciones
- Mensajes reales entre clientes y personal autorizado; también conversaciones internas entre empleados cuando exista el mismo servicio de chat bidireccional.
- Agrupación por identificador estable de conversación (no por nombre ni por evento), deduplicación, orden cronológico por fecha del servidor; conservar la ventana de mensajes no leídos. Lectura por voz, respuesta dictada y marcado de leído por acciones oficiales.
- Identidad del remitente, icono SG, configuración voluntaria de privacidad y silencio por conversación. No anunciar cambios de puesto, precios, facturas, radar ni otros eventos de gestión como mensajes.
- Mantener la preferencia actual de sonido exclusivo de pedidos nuevos en la app principal; los mensajes Auto requieren consentimiento separado. No exponer datos de clientes en coches compartidos sin activación explícita. Desactivar y limpiar avisos al cerrar sesión.

### Perfil avanzado: bandeja de conversaciones nativa (beta, separado de estable)
- Android for Cars App Library, CarAppService con categoría MESSAGING y Car API mínima 7. Declarar notification y template únicamente en la variante experimental cuando esté completa.
- ListTemplate o SectionedItemTemplate con ConversationItem, título y remitente autenticados, hasta 10 conversaciones recientes/importantes y 5 mensajes recientes por conversación. Historial igual al del móvil, ordenado y actualizado al recibir/responder; leído y respuesta mediante callbacks oficiales. Usar identificadores coincidentes con shortcuts si se añaden.
- Cargar de forma asíncrona desde un repositorio autenticado y aislado por sesión; mostrar estado de carga, error y vacío real. No usar datos de demostración en producción. Invalidar la pantalla al cambiar conversaciones; objetivo de refresco <500 ms con caché autorizada.
- Controles físicos, selección y voz gestionados por el host Android Auto. No forzar apertura automática, ni micrófono permanente, ni interfaz WebView sobre Android Auto. No declarar CALLING hasta que existan llamadas reales y se verifique su categoría.
- Distribuir la variante templated exclusivamente mediante prueba interna/cerrada de Google Play (o programa de acceso temprano autorizado); no utilizar fuentes desconocidas como sustituto para esta variante. No pagar ni abrir cuentas de publicación sin autorización.
- Compatibilidad: probar notificaciones básicas en hosts antiguos y bandeja en hosts API >=7, conexión por cable/inalámbrica, reconexión, diferentes pantallas, permisos y sesión expirada. La presencia del icono y apertura dependen del host.

### Separación de gestión completa
Pedidos, compras, cargas, radar y Aguacatín siguen en el modo coche independiente, solo estacionado. No son categorías admitidas en Android Auto, tampoco como app estacionada de gestión; a esta fecha Android Auto solo admite juegos en la categoría de apps estacionadas. No simular juegos, navegador, mensajería o navegación para saltarse restricciones.

### Puertas de aceptación
1. Implementar chat real de doble sentido y autorización por conversación; comprobar lectura y respuesta en portal y móvil.
2. Completar emisión y consumo de capacidades independientes; prueba de identidad, aislamiento, revocación, expiración e idempotencia.
3. Notificaciones agrupadas y pruebas DHU/vehículo; verificar entrega y sonido sin interferir con pedidos.
4. Variante avanzada con conversaciones reales, pruebas de host y distribución cerrada. La APK de producción no se altera hasta superar los controles.

Fuentes oficiales adicionales (consultadas 2026-12-04):
- https://developer.android.com/training/cars/communication/templated-messaging
- https://developer.android.com/docs/quality-guidelines/car-app-quality
- https://developer.android.com/training/cars/testing
- https://developer.android.com/training/cars/parked/auto
