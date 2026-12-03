// Arranque, cabecera con marcador, menú de inicio, ajustes y navegación.
import { h, mount, modal, confirmModal, toast, fmtTime } from './ui.js';
import {
  state, save, playerName, setPlayerName, addPoint, addSeconds, resetScores, onScoreChange,
  STEPS, startMatch, endMatch, DEFAULTS,
} from './store.js';
import { loadCatalog, importZip, clearLocal, localCount } from './songs.js';
import { unlockAudio } from './sfx.js';
import canciones from './canciones.js';
import pistas from './pistas.js';
import memoria from './memoria.js';
import rosco, { modeOf } from './rosco.js';
import repaso from './repaso.js';

import { go } from './nav.js';

const app = document.getElementById('app');
const top = document.getElementById('top');
const routes = { home, ajustes, canciones, pistas, memoria, rosco, repaso };
let cleanup = null;

// ---------------- Cabecera ----------------
function drawTop() {
  const chip = (p) => h('button', { class: `chip j${p + 1}`, onclick: scoreModal, 'aria-label': `Marcador ${playerName(p)}` },
    h('span', { class: 'n' }, playerName(p)),
    h('span', { class: 's' }, state.scores[p], state.extra[p] ? h('small', null, ` +${state.extra[p]}s`) : null));
  mount(top,
    h('button', { class: 'icon-btn', onclick: () => go('home'), 'aria-label': 'Inicio' }, '⌂'),
    h('div', { class: 'score-chips' }, chip(0), chip(1)),
    h('button', { class: 'icon-btn', onclick: () => go('ajustes'), 'aria-label': 'Ajustes' }, '⚙'));
}
onScoreChange(drawTop);

function scoreModal() {
  const line = (p, label, id, value, add) => h('div', { class: 'row' },
    h('div', { class: 'grow sub' }, label),
    h('button', { class: 'btn small', onclick: () => { add(-1); refresh(); } }, '−'),
    h('b', { style: { fontSize: '24px', minWidth: '44px', textAlign: 'center' }, id }, value),
    h('button', { class: 'btn small', onclick: () => { add(1); refresh(); } }, '+'));
  const block = (p) => h('div', { style: { display: 'grid', gap: '6px' } },
    h('div', { style: { fontWeight: 800, color: `var(--j${p + 1})` } }, playerName(p)),
    line(p, `Puntos (×${state.settings.bonusPerPoint} s)`, `sc${p}`, state.scores[p], (n) => addPoint(p, n)),
    line(p, 'Segundos de memoria', `ex${p}`, state.extra[p], (n) => addSeconds(p, n)));
  const body = h('div', { style: { display: 'grid', gap: '14px' } }, block(0), block(1));
  function refresh() {
    [0, 1].forEach((p) => {
      body.querySelector(`#sc${p}`).textContent = state.scores[p];
      body.querySelector(`#ex${p}`).textContent = state.extra[p];
    });
  }
  modal({ title: 'Ajustar marcador', body, buttons: [{ label: 'Listo', cls: 'primary' }] });
}

// ---------------- Inicio ----------------
function miniRosco() {
  const letters = 'ABCDEFGHIJLMNÑOPQRSTUVXYZ'.split('');
  const svg = ['<svg viewBox="0 0 120 120" class="mini-rosco" aria-hidden="true">'];
  letters.forEach((l, i) => {
    const a = (-90 + (i * 360) / letters.length) * (Math.PI / 180);
    const x = 60 + 50 * Math.cos(a), y = 60 + 50 * Math.sin(a);
    const fill = i % 7 === 3 ? '#ef4444' : i % 3 === 0 ? '#22c55e' : '#2f6bff';
    svg.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7.5" fill="${fill}"/>`,
      `<text x="${x.toFixed(1)}" y="${(y + 3).toFixed(1)}" font-size="8" font-weight="800" text-anchor="middle" fill="#fff" font-family="system-ui">${l}</text>`);
  });
  svg.push('</svg>');
  return h('div', { html: svg.join('') });
}

function home(root) {
  const m = state.match;
  const S = state.settings;
  const items = [
    ['1', 'canciones', 'La canción', `${S.songsPerRound} canciones · adivina título o artista`],
    ['2', 'pistas', 'Dos pistas', `12 palabras · ${S.pistasSeconds} s · ${S.pistasRounds} rondas`],
    ['3', 'memoria', 'Memoria', `9 tarjetas · ${S.memoriaSeconds} s · un turno cada uno`],
    ['4', 'rosco', 'El rosco', `De la A a la Z · ${fmtTime(S.roscoSoloSeconds)} cada uno · ${modeOf(S).name}`],
  ];
  mount(root, h('section', { class: 'screen' },
    h('div', { class: 'hero' }, miniRosco(), h('div', { class: 'logo' }, 'Cruza', h('span', null, 'Letras'))),
    installButton(),
    h('div', { class: 'big-score' },
      [0, 1].map((p) => h('div', { class: `j${p + 1}` },
        h('div', { class: 'who' }, playerName(p)),
        h('div', { class: 'pts' }, state.scores[p]),
        h('div', { class: 'sub' }, `puntos${state.extra[p] ? ` · +${state.extra[p]} s memoria` : ''}`)))),
    m && h('button', { class: 'btn green big block', onclick: () => go(STEPS[m.step].key) },
      `▶ Continuar partida (${m.step + 1}/4: ${STEPS[m.step].name})`),
    h('button', {
      class: `btn ${m ? 'ghost' : 'primary big'} block`,
      onclick: async () => {
        unlockAudio();
        if ((state.scores[0] || state.scores[1] || state.extra[0] || state.extra[1] || m) && !(await confirmModal('Nueva partida', 'Se pondrá el marcador a 0.', 'Empezar', 'Cancelar', 'green'))) return;
        startMatch();
        go('canciones');
      },
    }, '★ Nueva partida completa'),
    h('div', { class: 'label', style: { marginTop: '6px' } }, 'Jugar una prueba suelta'),
    h('div', { class: 'menu' }, items.map(([n, key, t, d]) => h('button', {
      class: 'menu-item',
      onclick: () => { unlockAudio(); go(key); },
    }, h('div', { class: 'num' }, n), h('div', null, h('div', { class: 't' }, t), h('div', { class: 'd' }, d))))),
    h('button', { class: 'menu-item', onclick: () => go('repaso') },
      h('div', { class: 'num' }, '📚'),
      h('div', null, h('div', { class: 't' }, 'Palabras para repasar'),
        h('div', { class: 'd' }, state.repaso.length
          ? `${state.repaso.length} ${state.repaso.length === 1 ? 'palabra' : 'palabras'} del rosco · exportar a JSON`
          : 'Las del rosco que se fallan · exportar a JSON'))),
  ));
}

// ---------------- Ajustes ----------------
function ajustes(root) {
  const S = state.settings;
  const num = (label, key, min, max, step = 1, suffix = '') => h('div', { class: 'field' },
    h('label', null, label),
    h('div', { class: 'row' },
      h('input', {
        class: 'input', type: 'number', inputmode: 'numeric', min, max, step, value: S[key],
        onchange: (e) => {
          const v = Math.max(min, Math.min(max, Math.round(Number(e.target.value) || DEFAULTS.settings[key])));
          S[key] = v; e.target.value = v; save();
        },
      }),
      suffix && h('span', { class: 'sub' }, suffix)));

  const cats = h('div', { class: 'check-list' }, h('div', { class: 'sub' }, 'Cargando canciones…'));
  const songStatus = h('div', { class: 'sub' }, 'Comprobando…');
  const progress = h('div', { class: 'bar hidden' }, h('i', { style: { width: '0%' } }));
  const fileInput = h('input', { type: 'file', accept: '.zip,application/zip,application/x-zip-compressed', class: 'hidden' });
  const importBtn = h('button', { class: 'btn primary', onclick: () => fileInput.click() }, 'Cargar canciones.zip');
  const clearBtn = h('button', {
    class: 'btn ghost hidden',
    onclick: async () => {
      if (!(await confirmModal('¿Borrar las canciones de este móvil?', 'Tendrás que volver a cargar el .zip para jugar a La canción.'))) return;
      await clearLocal();
      toast('Canciones borradas');
      go('ajustes');
    },
  }, 'Borrar canciones del móvil');
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    importBtn.disabled = true;
    progress.classList.remove('hidden');
    songStatus.textContent = 'Leyendo el .zip…';
    try {
      const n = await importZip(file, (done, total) => {
        progress.firstChild.style.width = `${(done / total) * 100}%`;
        songStatus.textContent = `Guardando canciones en el móvil… ${done} / ${total}`;
      });
      toast(`✓ ${n} canciones guardadas en el móvil`, { cls: 'ok', ms: 3000 });
      go('ajustes');
    } catch (e) {
      songStatus.textContent = `No se pudo cargar: ${e.message}`;
      songStatus.className = 'msg-ko';
      importBtn.disabled = false;
    }
  });
  localCount().then((n) => {
    if (n) { songStatus.textContent = `En este móvil hay ${n} canciones guardadas. Funcionan sin conexión.`; clearBtn.classList.remove('hidden'); importBtn.textContent = 'Cambiar canciones (.zip)'; }
  });
  loadCatalog().then((cat) => {
    if (!cat) {
      songStatus.textContent = 'No hay canciones. Copia canciones.zip al móvil y cárgalo aquí (solo hace falta una vez).';
      cats.replaceChildren(h('div', { class: 'sub' }, 'Aparecerán cuando cargues las canciones.'));
      return;
    }
    if (cat.source === 'server') songStatus.textContent = `Usando las ${cat.songs.length} canciones del PC. Si cargas el .zip, el móvil no necesitará el PC.`;
    const counts = new Map();
    cat.songs.forEach((s) => counts.set(s.c, (counts.get(s.c) || 0) + 1));
    const off = new Set(S.disabledCategories);
    cats.replaceChildren(...[...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c, n]) => h('label', null,
      h('input', {
        type: 'checkbox', checked: !off.has(c),
        onchange: (e) => {
          const set = new Set(S.disabledCategories);
          if (e.target.checked) set.delete(c); else set.add(c);
          S.disabledCategories = [...set]; save();
        },
      }), c, h('span', { class: 'count' }, n))));
  }).catch((e) => cats.replaceChildren(h('div', { class: 'msg-ko' }, `Error con las canciones: ${e.message}`)));

  mount(root, h('section', { class: 'screen' },
    h('div', { class: 'test-head' }, h('h1', null, 'Ajustes')),
    h('div', { class: 'card', style: { display: 'grid', gap: '12px' } },
      [0, 1].map((p) => h('div', { class: 'field' }, h('label', null, `Nombre jugador ${p + 1}`),
        h('input', { class: 'input', value: state.players[p], maxlength: 14, oninput: (e) => setPlayerName(p, e.target.value) })))),
    h('div', { class: 'card', style: { display: 'grid', gap: '12px' } },
      h('h3', null, 'El rosco'),
      num('Rosco suelto (desde el inicio): segundos por jugador', 'roscoSoloSeconds', 30, 900, 10, 's'),
      num('Partida completa: segundos base por jugador', 'roscoSeconds', 30, 900, 10, 's'),
      num('Partida completa: segundos extra por cada punto', 'bonusPerPoint', 0, 60, 1, 's'),
      h('h3', null, 'Pruebas'),
      num('Canciones por prueba (máx. 9)', 'songsPerRound', 1, 9),
      num('Cuenta atrás antes de cada canción', 'countdown', 0, 5, 1, 's'),
      num('Dos pistas: segundos', 'pistasSeconds', 20, 300, 5, 's'),
      num('Dos pistas: rondas', 'pistasRounds', 1, 10),
      num('Memoria: segundos para resolver', 'memoriaSeconds', 20, 300, 5, 's'),
      num('Memoria: segundos viendo las tarjetas', 'memoriaReveal', 3, 30, 1, 's'),
      num('Memoria: segundos de premio por acertar las 9', 'memoriaFullBonus', 9, 60, 1, 's')),
    h('div', { class: 'card', style: { display: 'grid', gap: '10px' } },
      h('h3', null, 'Canciones'),
      songStatus, progress, importBtn, clearBtn, fileInput),
    h('div', { class: 'card', style: { display: 'grid', gap: '10px' } },
      h('h3', null, 'Carpetas de música'),
      h('div', { class: 'sub' }, 'Desmarca las que no quieras que salgan en la prueba de canciones.'),
      cats),
    h('div', { class: 'card', style: { display: 'grid', gap: '10px' } },
      h('h3', null, 'Reiniciar'),
      h('button', { class: 'btn ghost', onclick: async () => { if (await confirmModal('¿Poner el marcador a 0?')) { resetScores(); endMatch(); toast('Marcador a 0'); } } }, 'Marcador a 0'),
      h('button', {
        class: 'btn ghost',
        onclick: async () => {
          if (await confirmModal('¿Olvidar lo ya jugado?', 'Las palabras y canciones que ya han salido podrán repetirse.')) {
            state.history = JSON.parse(JSON.stringify(DEFAULTS.history)); save(); toast('Historial borrado');
          }
        },
      }, 'Borrar historial de palabras y canciones')),
    h('button', { class: 'btn primary block', onclick: () => go('home') }, 'Listo'),
  ));
}

// ---------------- Router ----------------
function render() {
  if (cleanup) { try { cleanup(); } catch { /* */ } cleanup = null; }
  document.getElementById('overlay-root').replaceChildren();
  const name = (location.hash || '#home').slice(1);
  if (updateReady && name === 'home') { location.reload(); return; }
  const fn = routes[name] || home;
  drawTop();
  window.scrollTo(0, 0);
  cleanup = fn(app) || null;
}

// ---------------- Instalación (app en pantalla de inicio + sin conexión) ----------------
let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  if ((location.hash || '#home') === '#home') render();
});
window.addEventListener('appinstalled', () => { installPrompt = null; toast('✓ App instalada', { cls: 'ok' }); });
export function installButton() {
  if (!installPrompt) return null;
  return h('button', {
    class: 'btn yellow block',
    onclick: async () => {
      const p = installPrompt;
      installPrompt = null;
      p.prompt();
      await p.userChoice.catch(() => null);
      render();
    },
  }, '⬇ Instalar la app en el móvil');
}
// Versión nueva publicada: se aplica sola (recargando) al abrir la app o al volver al inicio,
// nunca en mitad de una prueba.
let updateReady = false;
const loadedAt = Date.now();
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return; // primera instalación: no hace falta recargar
    const atHome = (location.hash || '#home') === '#home';
    if (atHome || Date.now() - loadedAt < 8000) location.reload();
    else { updateReady = true; toast('Hay una versión nueva: se pondrá al volver al inicio', { ms: 3500 }); }
  });
  navigator.serviceWorker.register('sw.js').catch(() => { /* sin modo offline */ });
}

window.addEventListener('hashchange', render);
document.addEventListener('pointerdown', unlockAudio, { once: true });
render();
