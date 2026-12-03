# Inventario - La Liguria S.A.

Aplicación web HTML/CSS/JavaScript con Supabase Auth, PostgreSQL, Realtime y publicación estática en Vercel.

## Puesta en marcha

1. Configura el proyecto de Supabase y aplica las migraciones de `supabase/migrations/` en orden. **No vuelvas a ejecutar migraciones históricas de limpieza en una base que ya opera con datos reales.** Antes de cualquier cambio de esquema, conserva un respaldo.
2. Para que las pantallas abiertas reciban cambios de otros usuarios, aplica `supabase/migrations/202612030001_realtime_completo.sql` en el SQL Editor del proyecto si ya tienes instaladas las migraciones anteriores. Comprueba que `supabase_realtime` existe. La migración se puede repetir sin duplicar tablas en la publicación.
3. Publica el frontend. Vercel sirve los archivos estáticos; no ejecuta las migraciones de Supabase. La URL y la clave pública de Supabase están en `js/supabase.js`. Las claves de servicio y de Google solo se configuran como secretos de las Edge Functions.

Las pantallas usan un canal Realtime por página y agrupan eventos cercanos en una actualización. Cuando se interrumpe la conexión, consultan los datos periódicamente; al volver a la pestaña, actualizan la información. El indicador **En vivo** muestra el estado del canal. Para validar la configuración de producción, abre dos sesiones con usuarios distintos, modifica un registro y comprueba que aparece en la otra sin recargar.

Google Sheets se integra mediante `exportar-google-sheets` y `sincronizar-inventario-sheets`, con sus credenciales configuradas en Supabase. Las recepciones se registran manualmente y no usan análisis de facturas con IA.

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
