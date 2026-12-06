import '../theme.js';
import { setupMotion } from '../motion.js';

const primarySections = [
 ['dashboard','Inicio','house'], ['recepciones','Recepciones','cart-shopping'], ['inventario','Inventario','boxes-stacked'],
 ['movimientos','Movimientos','arrow-right-arrow-left'], ['reportes','Reportes','chart-line'],
];
const sectionGroups = [
 {id:'settings',label:'Configuración',icon:'gear',children:[['catalogo','Catálogo','boxes-stacked'],['proveedores','Proveedores','truck'],['sedes','Sedes','building']]},
 {id:'administration',label:'Administración',icon:'diamond',children:[['gastos','Gastos','wallet'],['auditoria','Auditoría','clipboard-list'],['usuarios','Usuarios','users']]},
];
const sectionLink = ([key,label,icon],section,submenu=false) => `<a href="${key}.html" ${key==='gastos'?'data-admin-only hidden':''} class="menu-item ${submenu?'submenu-item ':''}${key===section?'active':''}" ${key===section?'aria-current="page"':''}><i class="fa-solid fa-${icon}" aria-hidden="true"></i><span>${label}</span></a>`;
const sectionGroup = (group,section) => {
 const open=group.children.some(([key])=>key===section);
 return `<div class="menu-group ${open?'open has-active':''}" data-menu-group="${group.id}">
  <button type="button" class="menu-item menu-group-toggle" aria-expanded="${open}" aria-controls="menu-${group.id}"><i class="fa-solid fa-${group.icon}" aria-hidden="true"></i><span class="menu-group-label">${group.label}</span><i class="fa-solid fa-chevron-down menu-caret" aria-hidden="true"></i></button>
  <div class="submenu" id="menu-${group.id}">${group.children.map(item=>sectionLink(item,section,true)).join('')}</div>
 </div>`;
};
export function mountShell() {
 const section = document.body.dataset.section;
 document.getElementById('app-root').innerHTML = `
 <div class="app-layout" hidden>
 <aside class="sidebar">
 <div class="sidebar-brand"><span class="sidebar-logo-wrap"><img src="img/logo.png" alt="" class="brand-logo"></span><span class="brand-copy"><span class="brand-name">LA LIGURIA S.A.</span><small>Gestión de inventario</small></span><button type="button" id="sidebar-toggle" class="sidebar-toggle" aria-label="Colapsar menú"><i class="fa-solid fa-bars"></i></button></div>
 <nav class="sidebar-menu" aria-label="Menú principal"><div class="menu-primary">${primarySections.map(item=>sectionLink(item,section)).join('')}</div><div class="menu-secondary">${sectionGroups.map(group=>sectionGroup(group,section)).join('')}</div></nav>
 <div class="sidebar-footer"><button id="btn-logout" class="btn-logout"><i class="fa-solid fa-power-off" aria-hidden="true"></i><span>Cerrar sesión</span></button></div>
 </aside>
 <div class="main-wrapper">
 <header class="top-navbar"><div class="navbar-left"><button id="toggle-sidebar" class="btn-toggle" aria-label="Abrir o cerrar menú"><i class="fa-solid fa-bars"></i></button><span class="navbar-title">INVENTARIO DE LA LIGURIA</span></div>
 <div class="account"><button type="button" id="theme-toggle" class="theme-toggle" aria-label="Cambiar a modo oscuro" aria-pressed="false"><i class="fa-solid fa-moon" data-theme-icon aria-hidden="true"></i><span data-theme-label>Modo oscuro</span></button><span id="sync-state" class="sync-state">Conectando…</span><span class="user-chip"><span class="user-avatar" aria-hidden="true"><i class="fa-solid fa-user"></i></span><span class="user-copy"><span id="user-display-name">Usuario</span><span id="user-role" class="badge-blue"></span></span></span></div></header>
 <main class="content-body" id="page-content"><div class="loading">Cargando sección…</div></main>
 <footer class="app-footer">LA LIGURIA S.A. · Inventario de La Liguria</footer>
 </div>
 <a class="inventory-assistant" href="https://t.me/LaLiguriaBot" target="_blank" rel="noopener noreferrer" aria-label="Abrir asistente de inventario en Telegram" title="Consultar inventario en Telegram">
  <span class="inventory-assistant-icon" aria-hidden="true"><i class="fa-solid fa-robot"></i></span>
  <span class="inventory-assistant-copy"><strong>Asistente de inventario</strong><small>Pregúntale en Telegram <i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i></small></span>
 </a>
 </div>
 <div id="notice" role="status" aria-live="polite" hidden></div>
 <dialog id="editor"><form id="editor-form"><header class="dialog-header"><h2 id="editor-title"></h2><button type="button" class="button icon-only" id="close-editor" aria-label="Cerrar">×</button></header><div id="editor-fields" class="form-grid"></div><p id="editor-error" role="alert" class="form-error"></p><footer class="dialog-footer"><button type="button" class="button" id="cancel-editor">Cancelar</button><button type="submit" class="button primary" id="save-editor">Guardar</button></footer></form></dialog>`;
 setupMotion();
}
