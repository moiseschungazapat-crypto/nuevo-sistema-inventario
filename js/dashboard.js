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
 const greeting = firstName ? `¡Hola, ${firstName}! Qué gusto verte. ¡Tu inventario está listo!` : '¡Hola! Qué gusto verte. ¡Tu inventario está listo!';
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
  utterance.rate = 1.08;
  utterance.pitch = 1.18;
  const voices = speech.getVoices();
  const spanishVoices = voices.filter(voice => voice.lang?.toLowerCase().startsWith('es'));
  utterance.voice = spanishVoices.find(voice => /natural|neural/i.test(voice.name) && voice.lang?.toLowerCase() === 'es-pe')
   || spanishVoices.find(voice => /natural|neural|google/i.test(voice.name))
   || spanishVoices.find(voice => voice.lang?.toLowerCase() === 'es-pe')
   || spanishVoices[0] || null;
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
