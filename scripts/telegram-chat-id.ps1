# Ejecuta este script después de enviar /start a tu bot o un mensaje en el grupo.
# El token se pide en esta consola y no se escribe en ningún archivo.
$secureTelegramToken = Read-Host 'Token de BotFather (no se mostrará)' -AsSecureString
$telegramTokenPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureTelegramToken)
try {
    $telegramTokenValue = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($telegramTokenPointer)
    $telegramUpdates = Invoke-RestMethod -Method Get -Uri ('https://api.telegram.org/bot' + $telegramTokenValue + '/getUpdates')
    $telegramChats = @($telegramUpdates.result | ForEach-Object { if ($_.message) { $_.message.chat } } | Sort-Object id -Unique)
    if ($telegramChats.Count -eq 0) {
        Write-Host 'No hay chats: abre el bot, pulsa Iniciar y envía /start. En un grupo, envía un mensaje después de añadir el bot.'
    } else {
        $telegramChats | Select-Object id, type, title, first_name | Format-Table -AutoSize
        Write-Host 'Usa el valor de id como TELEGRAM_CHAT_ID en los secretos de la Edge Function.'
    }
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($telegramTokenPointer)
    Remove-Variable telegramTokenValue -ErrorAction SilentlyContinue
}
