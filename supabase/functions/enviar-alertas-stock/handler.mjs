import {interpretStockQuestion,menuAction,menuKeyboard,resultKeyboard,stockCommand,stockReply,stockRequest,telegramCommands} from './stock-bot.mjs';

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
   const callback=update?.callback_query;
   const message=callback?.message||update?.message;
   if(!message||String(message.chat?.id)!==String(chatId)
    ||(callback?String(callback.from?.id)!==String(chatId):typeof message.text!=='string'))
    return json({ok:true,ignored:true});
   if(callback){
    // Telegram mantiene el botón en carga hasta recibir esta confirmación.
    try{await request(`https://api.telegram.org/bot${botToken}/answerCallbackQuery`,{
     method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({callback_query_id:callback.id}),
    });}catch{/* La consulta aún puede responderse. */}
   }
   let command=callback?menuAction(callback.data):stockCommand(message.text);
   if(!command)return json({ok:true,ignored:true});
   let text,db,resultForContext;
   if(command.kind==='ia'){
    try{
     db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
     let stored=null;
     try{
      const {data,error}=await db.from('app_bot_chat_context')
       .select('kind,query,items,updated_at').eq('chat_id',String(chatId)).maybeSingle();
      if(error)console.error('Bot context read:',error.code||'unknown');
      else stored=data;
     }catch(error){console.error('Bot context read:',error?.name||'unknown');}
     const previous=stored&&Date.now()-Date.parse(stored.updated_at)<24*60*60*1000
      ?stored:null;
     command=await interpretStockQuestion(command.query,{
      accountId:env('CLOUDFLARE_ACCOUNT_ID'),token:env('CLOUDFLARE_API_TOKEN'),previous,request,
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
   if(!text&&['menu','ask','help','too_long','need_query','need_question','outside','clarify'].includes(command.kind))text=stockReply(command);
   else if(!text){
    db ||= createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data,error}=await db.rpc('app_consultar_stock_bot',stockRequest(command));
    if(error)return json({error:'No se pudo consultar el inventario.'},503);
    resultForContext=data;
    text=stockReply(command,data);
   }
   try{
    const replyMarkup=command.kind==='menu'?menuKeyboard():command.kind==='ask'
     ?{force_reply:true,input_field_placeholder:'Pregunta sobre el inventario'}:resultKeyboard(command.kind);
    let photo=null;
    if(command.kind==='menu'){
     // Reutiliza la foto del propio bot como cabecera; si Telegram no la ofrece,
     // el menú de botones sigue funcionando como mensaje de texto.
     try{
      const me=await (await request(`https://api.telegram.org/bot${botToken}/getMe`)).json();
      if(me.ok&&me.result?.id){
       const photos=await (await request(`https://api.telegram.org/bot${botToken}/getUserProfilePhotos`,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({user_id:me.result.id,limit:1}),
       })).json();
       photo=photos.ok?photos.result?.photos?.[0]?.at(-1)?.file_id:null;
      }
     }catch{/* Telegram puede no devolver la imagen del perfil. */}
    }
    const sendPhoto=command.kind==='menu'&&!!photo;
    let response=await request(`https://api.telegram.org/bot${botToken}/${sendPhoto?'sendPhoto':'sendMessage'}`,{
     method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({chat_id:chatId,...(sendPhoto?{photo,caption:text}:{text}),
      ...(!callback?{reply_to_message_id:message.message_id}:{}),reply_markup:replyMarkup}),
    });
    let result=await response.json();
    if(sendPhoto&&(!response.ok||result.ok!==true)){
     response=await request(`https://api.telegram.org/bot${botToken}/sendMessage`,{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({chat_id:chatId,text,reply_markup:replyMarkup,
       ...(!callback?{reply_to_message_id:message.message_id}:{})}),
     });
     result=await response.json();
    }
    if(response.ok&&result.ok===true&&resultForContext&&typeof db?.from==='function'){
     try{
      const items=(resultForContext.productos||[]).slice(0,20).map(({codigo,nombre})=>({codigo,nombre}));
      const {error:saveError}=await db.from('app_bot_chat_context').upsert({
       chat_id:String(chatId),kind:command.kind==='buscar'?'stock':command.kind,
       query:command.query||'',items,last_message_id:callback?.message?.message_id||message.message_id,
       updated_at:new Date().toISOString(),
      },{onConflict:'chat_id'});
      if(saveError)console.error('Bot context save:',saveError.code||'unknown');
     }catch(error){console.error('Bot context save:',error?.name||'unknown');}
    }
   if(response.ok&&result.ok===true&&!callback&&['/start','/menu','/ayuda'].includes(message.text.trim().toLowerCase())){
    // Los webhooks antiguos solo recibían "message" y descartaban los botones.
    // La primera apertura del menú activa también las consultas por callback.
    try{
     const setup=await request(`https://api.telegram.org/bot${botToken}/setWebhook`,{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({url:`${url}/functions/v1/enviar-alertas-stock`,
       secret_token:telegramSecret,allowed_updates:['message','callback_query']}),
     });
     if(!setup.ok||(await setup.json()).ok!==true)console.error('Telegram webhook update failed');
    }catch{console.error('Telegram webhook update failed');}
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
