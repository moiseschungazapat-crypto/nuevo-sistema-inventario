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
    allowed_updates = '["message"]'
}
if (-not $result.ok) { throw 'Telegram no pudo registrar el webhook.' }
Write-Host 'Webhook del bot registrado. Comandos: /stock, /stock nombre, /bajo, /ayuda.'
