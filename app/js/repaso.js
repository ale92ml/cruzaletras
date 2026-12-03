// Palabras para repasar: las del rosco que se fallaron o quedaron sin responder, con su significado.
// Se pueden quitar, vaciar y exportar a JSON (también el diccionario completo del rosco).
import { h, mount, confirmModal, exportButtons, downloadJSON, toast } from './ui.js';
import { state, removeRepaso, clearRepaso } from './store.js';
import { loadJSON } from './data.js';
import { go, testHead } from './nav.js';
import { norm } from './text.js';

const LEVEL_NAME = { 1: 'Fácil', 2: 'Normal', 3: 'Difícil', 4: 'Rarísima' };
const ORDERS = [
  ['recientes', 'Recientes'],
  ['az', 'A–Z'],
  ['veces', 'Más falladas'],
];
const LETTER_ORDER = 'ABCDEFGHIJLMNÑOPQRSTUVXYZ';

function exportList(list) {
  return {
    app: 'CruzaLetras',
    tipo: 'repaso',
    exportado: new Date().toISOString(),
    total: list.length,
    palabras: list.map((x) => ({
      letra: x.L,
      palabra: x.w,
      significado: x.d,
      nivel: LEVEL_NAME[x.lvl] || '',
      otrasValidas: x.s || [],
      veces: x.veces,
      ultimaVez: x.fecha,
      estado: x.estado,
    })),
  };
}

export default function repaso(root) {
  let order = 'recientes';
  let query = '';

  function sorted() {
    const q = norm(query.trim());
    let list = state.repaso.filter((x) => !q || norm(x.w).includes(q) || norm(x.d).includes(q));
    if (order === 'az') {
      list = list.slice().sort((a, b) => LETTER_ORDER.indexOf(a.L) - LETTER_ORDER.indexOf(b.L) || a.w.localeCompare(b.w, 'es'));
    } else if (order === 'veces') {
      list = list.slice().sort((a, b) => b.veces - a.veces);
    }
    return list;
  }

  function row(x) {
    return h('div', { class: 'res-row' },
      h('div', { class: `L ${x.estado === 'fallada' ? 'ko' : ''}`, 'aria-hidden': 'true' }, x.L),
      h('div', { class: 'x' },
        h('div', { class: 'row', style: { gap: '6px', alignItems: 'baseline', flexWrap: 'wrap' } },
          h('b', null, x.w),
          h('span', { class: `lvl-name l${x.lvl}` }, LEVEL_NAME[x.lvl] || '')),
        h('div', { class: 'd' }, x.d),
        x.s && x.s.length ? h('div', { class: 'sub', style: { fontSize: '13px' } }, `También: ${x.s.join(', ')}`) : null,
        h('div', { class: 'sub', style: { fontSize: '12px' } },
          `${x.veces === 1 ? '1 vez' : `${x.veces} veces`} · ${x.estado} · ${x.fecha.split('-').reverse().join('/')}`)),
      h('button', {
        class: 'rm', 'aria-label': `Quitar ${x.w}`, title: 'Quitar de la lista',
        onclick: () => { removeRepaso(x.w, x.L); toast(`«${x.w}» quitada`); draw(); },
      }, '✕'));
  }

  function draw(keepFocus = false) {
    const list = sorted();
    const search = h('input', {
      class: 'input', placeholder: 'Buscar palabra o significado…', value: query,
      autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false',
      oninput: (e) => { query = e.target.value; draw(true); },
    });
    mount(root, h('section', { class: 'screen' },
      testHead('Rosco', 'Para repasar'),
      h('p', { class: 'sub', style: { margin: 0 } },
        'Aquí se guardan las palabras del rosco que se fallan o se quedan sin responder, con su significado.'),
      state.repaso.length
        ? [
          h('div', { class: 'label' }, `${state.repaso.length} ${state.repaso.length === 1 ? 'palabra' : 'palabras'} · exportar la lista`),
          exportButtons(`palabras_para_repasar_${new Date().toISOString().slice(0, 10)}.json`, () => exportList(sorted())),
          search,
          h('div', { class: 'tabs' }, ORDERS.map(([k, name]) => h('button', {
            class: `btn small ${order === k ? 'on' : ''}`, onclick: () => { order = k; draw(); },
          }, name))),
          h('div', { class: 'res-table' }, list.length ? list.map(row) : h('div', { class: 'sub center' }, 'Nada coincide con la búsqueda.')),
          h('button', {
            class: 'btn ghost block',
            onclick: async () => {
              if (await confirmModal('Vaciar la lista', 'Se borrarán todas las palabras para repasar.', 'Vaciar', 'Cancelar')) { clearRepaso(); draw(); }
            },
          }, '🗑 Vaciar la lista'),
        ]
        : h('div', { class: 'card center sub' }, 'Todavía no hay palabras. Al acabar un rosco, las falladas y las que quedan sin responder aparecerán aquí.'),
      h('div', { class: 'label', style: { marginTop: '8px' } }, 'Diccionario del rosco'),
      h('button', {
        class: 'btn ghost block',
        onclick: async () => {
          try {
            const d = await loadJSON('data/rosco.json');
            const palabras = Object.entries(d.letters).flatMap(([L, arr]) => arr.map((e) => ({
              letra: L, palabra: e.w, significado: e.d, nivel: LEVEL_NAME[e.lvl] || '', otrasValidas: e.s || [],
            })));
            downloadJSON('diccionario_rosco.json', { app: 'CruzaLetras', tipo: 'diccionario', total: palabras.length, palabras });
            toast('JSON descargado', { cls: 'ok' });
          } catch (e) { toast(`No se pudo exportar: ${e.message}`, { cls: 'ko' }); }
        },
      }, '⬇ Exportar todas las palabras del rosco (JSON)'),
      h('button', { class: 'btn primary block', onclick: () => go('home') }, 'Volver al inicio')));
    if (keepFocus) {
      const inp = root.querySelector('input.input');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    }
  }

  draw();
  return () => {};
}
