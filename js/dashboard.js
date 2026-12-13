import { sessionReady } from './guard.js';
import { mountShell } from './components/shell.js';
import { startPage } from './app.js';
mountShell();
function setupWelcomeVoice(session) {
 const speech = window.speechSynthesis;
 const Utterance = window.SpeechSynthesisUtterance;
 const actions = document.querySelector('#page-content .page-heading .actions');
 if (!speech || !Utterance || !actions) return;

 const firstName = String(session.profile.nombre || '').trim().match(/^\p{L}+/u)?.[0]?.slice(0, 30);
 const greeting = firstName ? `Bienvenido, ${firstName}. Tu inventario está listo.` : 'Bienvenido. Tu inventario está listo.';
 const button = document.createElement('button');
 button.type = 'button';
 button.className = 'button small';
 button.setAttribute('aria-label', 'Escuchar saludo de bienvenida');
 button.innerHTML = '<i class="fa-solid fa-volume-high" aria-hidden="true"></i><span>Escuchar bienvenida</span>';
 actions.prepend(button);

 function speak() {
  if (document.visibilityState !== 'visible') return;
  speech.cancel();
  const utterance = new Utterance(greeting);
  utterance.lang = 'es-PE';
  utterance.rate = .96;
  utterance.pitch = 1.03;
  const voices = speech.getVoices();
  utterance.voice = voices.find(voice => voice.lang?.toLowerCase() === 'es-pe')
   || voices.find(voice => voice.lang?.toLowerCase().startsWith('es-')) || null;
  const label = button.querySelector('span');
  utterance.onstart = () => { label.textContent = 'Reproduciendo…'; };
  utterance.onend = utterance.onerror = () => { label.textContent = 'Escuchar bienvenida'; };
  speech.speak(utterance);
 }
 button.addEventListener('click', speak);

 try {
  const pending = window.sessionStorage.getItem('liguria-welcome-pending') === '1';
  window.sessionStorage.removeItem('liguria-welcome-pending');
  if (pending) {
   if (document.visibilityState === 'visible') speak();
   else document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') speak();
   }, { once: true });
  }
 } catch { /* Si el almacenamiento está bloqueado, el botón sigue disponible. */ }
}

document.addEventListener('DOMContentLoaded', async () => {
 const session = await sessionReady;
 if (!session) return;
 await startPage('dashboard');
 setupWelcomeVoice(session);
});
