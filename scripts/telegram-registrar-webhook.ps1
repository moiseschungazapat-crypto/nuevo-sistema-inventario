# Ejecutar después de publicar la función, guardar sus secretos y desactivar
# la validación JWT heredada para este webhook externo.
$configPath = Join-Path $PSScriptRoot '..\supabase\functions\enviar-alertas-stock\.env'
if (-not (Test-Path -LiteralPath $configPath)) {
    throw 'Falta el archivo privado supabase/functions/enviar-alertas-stock/.env.'
}
$settings = @{}
foreach ($line in Get-Content -LiteralPath $configPath) {
    if ($line -match '^([A-Z_]+)=(.*)$') { $settings[$matches[1]] = $matches[2].Trim() }
}
$botToken = $settings['TELEGRAM_BOT_TOKEN']
$webhookSecret = $settings['TELEGRAM_WEBHOOK_SECRET']
if (-not $botToken -or -not $webhookSecret) {
    throw 'Completa TELEGRAM_BOT_TOKEN y TELEGRAM_WEBHOOK_SECRET en el archivo privado.'
}
$functionUrl = 'https://qdqzgvspqxtgbxubaywm.supabase.co/functions/v1/enviar-alertas-stock'
$result = Invoke-RestMethod -Method Post -Uri ('https://api.telegram.org/bot' + $botToken + '/setWebhook') -Body @{
    url = $functionUrl
    secret_token = $webhookSecret
    allowed_updates = '["message","callback_query"]'
}
if (-not $result.ok) { throw 'Telegram no pudo registrar el webhook.' }
$commands = @(
    @{command='start'; description='Abrir menú de inventario'},
    @{command='menu'; description='Mostrar botones de consultas'},
    @{command='resumen'; description='Totales del inventario'},
    @{command='stock'; description='Existencias y búsqueda por nombre'},
    @{command='buscar'; description='Buscar productos por nombre o código'},
    @{command='producto'; description='Detalle, saldo y mínimo'},
    @{command='disponibles'; description='Productos con existencias'},
    @{command='bajo'; description='Productos bajo el mínimo'},
    @{command='agotados'; description='Productos sin stock'},
    @{command='reponer'; description='Productos por reponer'},
    @{command='minimos'; description='Productos sin mínimo configurado'},
    @{command='ia'; description='Preguntar a la IA sobre inventario'},
    @{command='ayuda'; description='Todos los comandos y ejemplos'}
)
$menu = Invoke-RestMethod -Method Post -Uri ('https://api.telegram.org/bot' + $botToken + '/setMyCommands') -ContentType 'application/json' -Body (@{commands=$commands} | ConvertTo-Json -Depth 5 -Compress)
if (-not $menu.ok) { throw 'El webhook quedó registrado, pero Telegram no pudo actualizar el menú de comandos.' }
Write-Host 'Webhook registrado con botones y menú actualizado. Prueba /start.'
