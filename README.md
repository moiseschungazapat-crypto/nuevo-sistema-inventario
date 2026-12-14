# Inventario - La Liguria S.A.

Aplicación web HTML/CSS/JavaScript con Supabase Auth, PostgreSQL, Realtime y publicación estática en Vercel.

## Puesta en marcha

### Recuperación de contraseña

En **Supabase > Authentication > URL Configuration**, agrega la URL exacta de la página de cambio de contraseña a **Redirect URLs**: `https://TU-DOMINIO/restablecer.html` (usa el dominio público donde abres el inventario). Configura **Site URL** con `https://TU-DOMINIO` para que el destino alternativo sea el mismo sitio. Si usas varios dominios de Vercel, agrega la ruta de cada uno que vayas a utilizar. En **Authentication > Email Templates > Reset Password**, el botón debe enlazar a `{{ .ConfirmationURL }}` para que Supabase valide el enlace y conserve el destino solicitado; enlazar directamente a `{{ .SiteURL }}` solo abre el login. Después de guardar estos ajustes, solicita un correo nuevo: los enlaces anteriores no cambian.


1. Configura el proyecto de Supabase y aplica las migraciones de `supabase/migrations/` en orden. **No vuelvas a ejecutar migraciones históricas de limpieza en una base que ya opera con datos reales.** Antes de cualquier cambio de esquema, conserva un respaldo.
2. Para que las pantallas abiertas reciban cambios de otros usuarios, aplica `supabase/migrations/202612030001_realtime_completo.sql` en el SQL Editor del proyecto si ya tienes instaladas las migraciones anteriores. Comprueba que `supabase_realtime` existe. La migración se puede repetir sin duplicar tablas en la publicación.
3. Publica el frontend. Vercel sirve los archivos estáticos; no ejecuta las migraciones de Supabase. La URL y la clave pública de Supabase están en `js/supabase.js`. Las claves de servicio y de Google solo se configuran como secretos de las Edge Functions.

Las pantallas usan un canal Realtime por página y agrupan eventos cercanos en una actualización. Cuando se interrumpe la conexión, consultan los datos periódicamente; al volver a la pestaña, actualizan la información. El indicador **En vivo** muestra el estado del canal. Para validar la configuración de producción, abre dos sesiones con usuarios distintos, modifica un registro y comprueba que aparece en la otra sin recargar.

Google Sheets se integra mediante `exportar-google-sheets` y `sincronizar-inventario-sheets`, con sus credenciales configuradas en Supabase. Las recepciones se registran manualmente y no usan análisis de facturas con IA.

### Inventario general en Google Sheets

La pestaña **Inventario actual** muestra una fila por producto y sede, incluso si el artículo todavía no tiene lotes, movimientos ni mínimo: en ese caso figura con stock **0**. Incluye código, nombre, sede, lotes con stock, próximo vencimiento, cantidad, unidad, mínimo y estado. La primera fila queda fija y el encabezado permite filtrar o buscar por código, producto, sede y estado.

Publica la versión actual de `sincronizar-inventario-sheets` y actualiza `google-apps-script/inventario-operativo.gs` en **Extensiones → Apps Script** de la hoja. Ejecuta una sincronización manual desde el Dashboard para aplicar el filtro y llenar el listado inicial. En la hoja, **Inventario → Activar sincronización automática** crea el activador de un minuto; si ya estaba activado, el activador existente usa la nueva lógica después de guardar el script. **Inventario → Actualizar inventario ahora** fuerza una lectura inmediata. Entradas y salidas registradas en la hoja siguen actualizándola al terminar su registro; los cambios realizados en la web o desde PowerShell aparecen en la siguiente ejecución automática, normalmente dentro de un minuto. Esta hoja es una vista de Supabase: edita saldos mediante Recepciones o Movimientos para conservar lotes y auditoría.

## Alertas de stock por Telegram

La migración `supabase/migrations/202612030002_alertas_stock_telegram.sql` detecta cambios al final de cada transacción. Cuando un producto con mínimo mayor que cero pasa a stock bajo o a cero, agrega una sola alerta a `stock_alert_outbox`. Si se repone, queda habilitado un nuevo aviso para una caída posterior. Un cambio de bajo a agotado genera un aviso distinto.

1. Crea un bot en Telegram con `@BotFather` y envíale `/start` (o agrégalo al grupo de almacén). Para obtener el chat ID en Windows, desde la raíz del proyecto ejecuta `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\telegram-chat-id.ps1`. Si ya probaste `sendMessage` y conoces el ID, puedes omitirlo. No compartas el token ni lo subas a Git.
2. Aplica únicamente la migración nueva `202612030002_alertas_stock_telegram.sql` en la base donde ya están instaladas las migraciones anteriores. Respalda la base antes del cambio.
3. Despliega la Edge Function `enviar-alertas-stock` con `verify_jwt = false` (consulta `supabase/config.toml`). En Supabase > Edge Functions > Secrets configura `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `STOCK_ALERT_WEBHOOK_SECRET` y `TELEGRAM_WEBHOOK_SECRET`; los dos últimos deben ser valores aleatorios diferentes, de letras, números, guiones o guion bajo. La plantilla de nombres está en `supabase/functions/enviar-alertas-stock/.env.example`. Supabase proporciona `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` a la función. El archivo `.env` local por sí solo no configura la función publicada.
4. En Supabase > Database > Webhooks, crea un webhook para `public.stock_alert_outbox`, solo `INSERT`, con destino a la Edge Function `enviar-alertas-stock`. Agrega el encabezado `x-stock-alert-secret` con exactamente el valor de `STOCK_ALERT_WEBHOOK_SECRET`.
5. En Supabase Cron programa una llamada POST a esa Edge Function cada minuto, con el mismo encabezado, para recuperar avisos si Telegram o el webhook fallan. El webhook envía el aviso al momento; Cron solo recupera pendientes.

Para consultar existencias desde el chat autorizado, configura el webhook de Telegram con la URL pública `https://<PROJECT_REF>.supabase.co/functions/v1/enviar-alertas-stock` y `secret_token` igual a `TELEGRAM_WEBHOOK_SECRET`. Telegram enviará ese valor en el encabezado `X-Telegram-Bot-Api-Secret-Token`; la función también comprueba que el chat coincida con `TELEGRAM_CHAT_ID`. El webhook de Telegram y el de la base usan secretos diferentes. Después de activar un webhook de Telegram, `getUpdates` ya no se puede utilizar hasta que se quite el webhook.

En este proyecto puedes guardar los cuatro valores en el archivo privado `supabase/functions/enviar-alertas-stock/.env`, ignorado por Git. Después de copiarlos también a **Edge Functions > Secrets** y desactivar la verificación JWT heredada solo para esta función, registra el webhook desde PowerShell con `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\\scripts\\telegram-registrar-webhook.ps1`. El script lee el token sin mostrarlo ni incluirlo en el comando. El archivo local no sube los secretos automáticamente a Supabase.

Comandos del bot: `/resumen`, `/stock`, `/stock harina`, `/buscar harina`, `/producto H-224`, `/disponibles`, `/bajo`, `/agotados`, `/reponer`, `/minimos`, `/ia pregunta` y `/ayuda` (también `/start` y `/menu`). Envía `/start` o `/menu` para abrir una tarjeta visual con la foto del bot y botones para resumen, stock general, disponibles, stock bajo, agotados, reposición, mínimos y «Hazle una pregunta a tu asistente». Ese último botón abre la respuesta de Telegram para escribir una pregunta libre; el bot continúa la conversación sobre inventario. Los resultados tienen botones para actualizar y volver al menú. Si Telegram no entrega la foto del perfil, el menú aparece con texto e iconos. También se puede preguntar sin comando, por ejemplo «¿Qué productos tienen stock?». `/disponibles` enseña artículos con saldo positivo; `/minimos` identifica artículos sin mínimo positivo. Los listados enseñan saldo y mínimo. `/stock` prioriza los productos con existencias; la búsqueda sigue incluyendo resultados con cero. La consulta lee el saldo confirmado de Supabase en cada mensaje, sin caché, para la sede de Av. Arica 281. Al abrir `/start` o `/menu`, el bot registra el webhook con los tipos de actualización `message` y `callback_query`; el script `telegram-registrar-webhook.ps1` también usa ambos para que los botones funcionen después de volver a registrar el webhook.

Para la interpretación de preguntas libres, configura `CLOUDFLARE_ACCOUNT_ID` (32 caracteres hexadecimales) y `CLOUDFLARE_API_TOKEN` en **Supabase > Edge Functions > Secrets**. La función llama a Workers AI solo para clasificar la intención y extraer el nombre o código; los saldos se consultan siempre en Supabase. El token no se coloca en el frontend, el chat ni el repositorio. Si la IA no está disponible, los comandos directos siguen funcionando. La migración `202612060001_bot_busqueda_palabras.sql` permite buscar palabras no contiguas como «harina Benoti». La migración `202612060002_bot_chat_context.sql` guarda durante 24 horas el último filtro y los productos mostrados en el chat autorizado para responder preguntas seguidas como «¿Y solo en harinas?» o «¿Y su mínimo?». Cada respuesta vuelve a consultar el saldo actual. «Todos los productos con harina» incluye los que tienen cero; «harinas con stock» muestra solo saldos positivos. El bot responde únicamente sobre datos disponibles del inventario.

Para activar alertas automáticas, en **Catálogo → Productos → Stock mínimo** configura un valor mayor que cero en cada artículo crítico. Esto no añade existencias: ingrésalas desde **Recepciones** o **Movimientos**. No fijes un mismo mínimo arbitrario para todos los productos, pues usan unidades y ritmos de consumo distintos. Tras actualizar la función y aplicar `202612040001_bot_stock_actual.sql`, vuelve a ejecutar `scripts/telegram-registrar-webhook.ps1`: actualiza el webhook y el menú de comandos de Telegram. La función y la migración deben estar publicadas en el mismo proyecto Supabase que usa la web. Si se modifica stock desde PowerShell, la operación debe confirmar su transacción en ese proyecto, producto y sede; el bot no observa una copia local ni una hoja pendiente de sincronizar.

Comprueba con un producto de prueba que tenga mínimo 5: saldo 6 → 4 envía **Stock bajo**; 4 → 3 no repite; 3 → 0 envía **Sin stock**; tras reponer a 6, una nueva caída a 4 vuelve a avisar. Las alertas requieren conexión a Internet y que Telegram tenga notificaciones activadas en el celular.

## Módulos

Dashboard; catálogo de productos, categorías y proveedores; sedes; recepciones; inventario por lote; movimientos; gastos; reportes Excel; auditoría y usuarios. Roles: administrador, operador y consulta.

## Desarrollo

Node.js 20 o posterior y pnpm:

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm test
```

Servidor local: http://127.0.0.1:4173. También puedes iniciarlo con `node scripts/dev-server.mjs` sin instalar dependencias. Las dependencias de `package.json` se usan para pruebas, no para ejecutar el sitio. Las pruebas de navegador requieren Playwright y un navegador instalado.
