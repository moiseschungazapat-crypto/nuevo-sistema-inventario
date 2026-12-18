import { rpc } from '../services/data.js';
import { authService } from '../services/session.js';
import { manageUser } from '../services/user-admin.js';
import { heading,e,badge,table,field,options,openEditor,notice,loadError } from '../components/ui.js';

const passwordField = (name,label,help='') => `<div class="field user-password-field">
 <label for="user-${name}">${label}</label>
 <div class="user-password-input"><input id="user-${name}" name="${name}" type="password" required maxlength="128" minlength="12" autocomplete="new-password">
 <button type="button" class="user-password-toggle" data-password-toggle="${name}" aria-label="Mostrar ${name==='password'?'nueva contraseña':'confirmación de contraseña'}" aria-controls="user-${name}" aria-pressed="false" title="Mostrar contraseña"><i class="fa-solid fa-eye" aria-hidden="true"></i></button></div>
 ${help?`<small>${help}</small>`:''}</div>`;
const passwordFields = () => passwordField('password','Nueva contraseña','Mínimo 12 caracteres.')+
 passwordField('confirm_password','Confirmar contraseña');
function checkPassword(values) {
 if (values.password.length < 12 || values.password.length > 128) throw new Error('La contraseña debe tener entre 12 y 128 caracteres.');
 if (values.password !== values.confirm_password) throw new Error('Las contraseñas no coinciden.');
}
function setupPasswords(form) {
 for (const name of ['password','confirm_password']) {
  const input=form.elements[name],button=form.querySelector(`[data-password-toggle="${name}"]`);
  button.addEventListener('click',()=>{
   const visible=input.type==='password';
   input.type=visible?'text':'password';
   button.setAttribute('aria-pressed',String(visible));
   button.setAttribute('aria-label',`${visible?'Ocultar':'Mostrar'} ${name==='password'?'nueva contraseña':'confirmación de contraseña'}`);
   button.title=visible?'Ocultar contraseña':'Mostrar contraseña';
   button.querySelector('i').classList.toggle('fa-eye',!visible);
   button.querySelector('i').classList.toggle('fa-eye-slash',visible);
  });
 }
}

export async function usersPage(root,access){
 let rows=[];
 const isAdmin=access.rol==='administrador';
 root.innerHTML=heading(isAdmin?'Usuarios':'Mi acceso',isAdmin?'Crea cuentas y asigna permisos. Cada usuario cambia únicamente su propia contraseña.':'Consulta tu acceso y cambia tu contraseña.',
  (isAdmin?'<button id="new-user" class="button primary">+ Crear usuario</button>':'')+'<button id="own-password" class="button">Cambiar mi contraseña</button>')+
  (isAdmin?'<section class="panel"><p class="muted">Solo un administrador puede crear usuarios o asignar roles. Cada persona cambia su contraseña al iniciar sesión en el proyecto.</p><div class="toolbar"><label class="search-label">Buscar<input id="search" type="search" placeholder="Nombre o correo"></label><button id="refresh" class="button">Actualizar</button></div><div id="results"></div></section>':
  '<section class="panel"><h2>'+e(access.nombre)+'</h2><p>'+badge(access.rol)+'</p><p class="muted">Contacta al administrador para cambiar tus permisos.</p></section>');

 function ownPassword(){
  openEditor({title:'Cambiar mi contraseña',fields:passwordFields(),setup:setupPasswords,
   save:async values=>{checkPassword(values);await authService.updatePassword(values.password);notice('Tu contraseña fue actualizada.');}});
 }
 root.querySelector('#own-password').onclick=ownPassword;
 if(!isAdmin)return {refresh:async()=>{},tables:[]};

 function render(){
  const query=root.querySelector('#search').value.toLowerCase();
  root.querySelector('#results').innerHTML=table(['Nombre','Correo','Rol','Estado','Acciones'],rows.filter(r=>[r.nombre,r.email].some(v=>String(v||'').toLowerCase().includes(query))).map(row=>[
   e(row.nombre),e(row.email),badge(row.rol),badge(row.activo?'Habilitado':'Inactivo',row.activo?'success':'neutral'),
   '<button class="button small" data-edit="'+e(row.user_id)+'">Editar acceso</button>'
  ]));
  root.querySelectorAll('[data-edit]').forEach(button=>button.onclick=()=>edit(rows.find(r=>r.user_id===button.dataset.edit)));
 }
 async function refresh(){try{rows=await rpc('app_listar_usuarios');loadError(null);render();}catch(error){loadError(error);}}
 function roleField(selected){return field('rol','Rol',{choices:options([{id:'consulta',nombre:'Consulta: solo lectura'},{id:'operador',nombre:'Operador: catálogos y movimientos'},{id:'administrador',nombre:'Administrador: usuarios y ajustes'}],selected||'consulta','Seleccionar rol'),required:true});}
 function activeField(active){return field('activo','Acceso',{choices:'<option value="true" '+(active!==false?'selected':'')+'>Habilitado</option><option value="false" '+(active===false?'selected':'')+'>Inactivo</option>'});}
 function create(){
  openEditor({title:'Crear usuario',fields:field('email','Correo',{type:'email',required:true})+field('nombre','Nombre',{required:true,maxLength:150})+roleField('consulta')+activeField(true)+passwordFields(),
   setup:setupPasswords,
   save:async values=>{checkPassword(values);await manageUser({action:'create',email:values.email.trim(),nombre:values.nombre.trim(),rol:values.rol,activo:values.activo==='true',password:values.password});notice('Usuario creado con acceso al inventario.');await refresh();}});
 }
 function edit(row){
  openEditor({confirmEdit:true,title:'Editar acceso',fields:field('email','Correo',{type:'email',required:true,value:row.email})+field('nombre','Nombre',{required:true,value:row.nombre||'',maxLength:150})+roleField(row.rol)+activeField(row.activo),
   setup(form){form.elements.email.readOnly=true;},
   save:async values=>{await rpc('app_guardar_usuario',{p_email:row.email,p_nombre:values.nombre.trim(),p_rol:values.rol,p_activo:values.activo==='true'});notice('Acceso actualizado.');await refresh();}});
 }
 root.querySelector('#new-user').onclick=create;root.querySelector('#refresh').onclick=refresh;root.querySelector('#search').oninput=render;await refresh();
 return {refresh,tables:['auth_perfiles']};
}
