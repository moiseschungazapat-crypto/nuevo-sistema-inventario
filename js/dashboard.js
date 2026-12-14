import { sessionReady } from './guard.js';
import { mountShell } from './components/shell.js';
import { startPage } from './app.js';
mountShell();
function setupWelcomeVoice(session) {
 const speech = window.speechSynthesis;
 const Utterance = window.SpeechSynthesisUtterance;
 if (!speech || !Utterance) return;

 const firstName = String(session.profile.nombre || '').trim().match(/^\p{L}+/u)?.[0]?.slice(0, 30);
 const greeting = firstName ? `¡Hola, ${firstName}! Qué gusto verte. ¡Tu inventario está listo!` : '¡Hola! Qué gusto verte. ¡Tu inventario está listo!';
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
  speech.speak(utterance);
 }

 try {
  const pending = window.sessionStorage.getItem('liguria-welcome-pending') === '1';
  window.sessionStorage.removeItem('liguria-welcome-pending');
  if (pending) {
   if (document.visibilityState === 'visible') speak();
   else document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') speak();
   }, { once: true });
  }
 } catch { /* El saludo se omite si el almacenamiento está bloqueado. */ }
}

document.addEventListener('DOMContentLoaded', async () => {
 const session = await sessionReady;
 if (!session) return;
 await startPage('dashboard');
 setupWelcomeVoice(session);
});
