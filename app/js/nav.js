// Navegación entre pantallas y avance de la partida completa.
import { h } from './ui.js';
import { state, save, STEPS, endMatch } from './store.js';

export function go(route) {
  if (location.hash === `#${route}`) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = route;
}

/** Botón al terminar una prueba: si es parte de la partida, pasa a la siguiente; si no, vuelve al inicio. */
export function nextButton(key) {
  const st = state.match;
  if (st && STEPS[st.step]?.key === key) {
    const nxt = STEPS[st.step + 1];
    if (nxt) {
      return h('button', {
        class: 'btn green big block',
        onclick: () => { state.match.step += 1; save(); go(nxt.key); },
      }, `Siguiente prueba: ${nxt.name} →`);
    }
    return h('button', { class: 'btn green big block', onclick: () => { endMatch(); go('home'); } }, 'Terminar partida');
  }
  return h('button', { class: 'btn ghost block', onclick: () => go('home') }, 'Volver al inicio');
}

/** Cabecera de prueba con su número en la partida. */
export function testHead(n, title) {
  return h('div', { class: 'test-head' }, h('span', { class: 'tag' }, n), h('h1', null, title));
}
