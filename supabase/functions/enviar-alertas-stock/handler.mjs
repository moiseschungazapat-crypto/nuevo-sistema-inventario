import {interpretStockQuestion,stockCommand,stockReply,stockRequest,telegramCommands} from './stock-bot.mjs';

const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8'}});

export function createHandler({createClient,env,request=fetch}) {
 return async req=>{
  if(req.method!=='POST')return json({error:'Método no permitido.'},405);
  const webhookSecret=env('STOCK_ALERT_WEBHOOK_SECRET');
  const telegramSecret=env('TELEGRAM_WEBHOOK_SECRET');
  const incomingTelegram=req.headers.has('x-telegram-bot-api-secret-token');
  if(incomingTelegram){
   if(!telegramSecret||req.headers.get('x-telegram-bot-api-secret-token')!==telegramSecret)
    return json({error:'No autorizado.'},401);
  }else if(!webhookSecret||req.headers.get('x-stock-alert-secret')!==webhookSecret)
   return json({error:'No autorizado.'},401);
  const url=env('SUPABASE_URL'),key=env('SUPABASE_SERVICE_ROLE_KEY')||env('SUPABASE_SECRET_KEY');
  const botToken=env('TELEGRAM_BOT_TOKEN'),chatId=env('TELEGRAM_CHAT_ID');
  if(!url||!key||!botToken||!chatId)return json({error:'Falta configurar Supabase o Telegram.'},503);
  if(incomingTelegram){
   let update;
   try{update=await req.json();}catch{return json({error:'Mensaje inválido.'},400);}
   const message=update?.message;
   if(!message||String(message.chat?.id)!==String(chatId)||typeof message.text!=='string')
    return json({ok:true,ignored:true});
   let command=stockCommand(message.text);
   let text;
   if(command.kind==='ia'){
    try{
     command=await interpretStockQuestion(command.query,{
      accountId:env('CLOUDFLARE_ACCOUNT_ID'),token:env('CLOUDFLARE_API_TOKEN'),request,
     });
    }catch(error){
     const reason=String(error?.message||'ai_unknown');
     console.error('Workers AI:',reason.startsWith('ai_')?reason:error?.name||'unknown');
     command={kind:'ai_error'};
     text=reason==='ai_config'
      ?'La IA aún no está configurada. Revisa el Account ID de 32 caracteres y el token en Supabase Secrets.'
      :/^ai_http_(401|403)$/.test(reason)
       ?'Cloudflare rechazó las credenciales de Workers AI. Revisa CLOUDFLARE_ACCOUNT_ID y CLOUDFLARE_API_TOKEN en Supabase Secrets.'
       :reason==='ai_http_429'
        ?'Se alcanzó el límite de Workers AI. Los comandos de stock siguen disponibles.'
        :'La IA no pudo interpretar la pregunta ahora. Prueba /stock nombre o /ayuda.';
    }
   }
   if(!text&&['help','too_long','need_query','need_question','outside'].includes(command.kind))text=stockReply(command);
   else if(!text){
    const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data,error}=await db.rpc('app_consultar_stock_bot',stockRequest(command));
    if(error)return json({error:'No se pudo consultar el inventario.'},503);
    text=stockReply(command,data);
   }
   try{
    const response=await request(`https://api.telegram.org/bot${botToken}/sendMessage`,{
     method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({chat_id:chatId,text,reply_to_message_id:message.message_id}),
    });
    const result=await response.json();
   if(response.ok&&result.ok===true&&['/start','/ayuda'].includes(message.text.trim().toLowerCase())){
    // Telegram muestra este menú al escribir / en el chat. Un fallo al
    // actualizarlo no debe ocultar la respuesta de ayuda ya enviada.
    try{await request(`https://api.telegram.org/bot${botToken}/setMyCommands`,{
     method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({commands:telegramCommands}),
    });}catch{/* El texto de /ayuda sigue disponible. */}
   }
    return response.ok&&result.ok===true?json({ok:true}):json({error:'Telegram rechazó la respuesta.'},502);
   }catch{return json({error:'No se pudo responder por Telegram.'},502);}
  }
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:alerts,error:claimError}=await db.rpc('app_reclamar_alertas_stock',{p_limite:20});
  if(claimError)return json({error:'No se pudieron leer las alertas pendientes.'},503);
  let sent=0,failed=0;
  for(const alert of alerts||[]){
   const severity=alert.estado==='agotado'?'🔴 Sin stock':'⚠️ Stock bajo';
   const text=`${severity}\n${alert.producto} (${alert.codigo})\nSede: ${alert.sede}\nDisponible: ${alert.cantidad} ${alert.unidad}\nMínimo: ${alert.minimo} ${alert.unidad}\nRevisa la reposición en el sistema de inventario.`;
   let delivered=false,reason='No se recibió confirmación de Telegram.';
   try{
    const response=await request(`https://api.telegram.org/bot${botToken}/sendMessage`,{
     method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({chat_id:chatId,text}),
    });
    const result=await response.json();
    delivered=response.ok&&result.ok===true;
    if(!delivered)reason=`Telegram rechazó el envío (${response.status}).`;
   }catch{reason='No se pudo conectar con Telegram.';}
   const {error:finishError}=await db.rpc('app_finalizar_alerta_stock',{
    p_id:alert.id,p_enviado:delivered,p_error:delivered?null:reason,
   });
   if(finishError)return json({error:'No se pudo guardar el resultado del envío.'},503);
   if(delivered)sent++;else failed++;
  }
  return json({processed:(alerts||[]).length,sent,failed},failed?502:200);
 };
}
