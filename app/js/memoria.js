// Prueba 3 · Memoria: dos turnos (primero J1 entero y luego J2), cada uno con su temática.
// 9 tarjetas que se ven 10 s; luego hay que tocar dónde está cada palabra. Un fallo enseña la
// tarjeta 2 s y reinicia la racha. Premio: tantos segundos como la mejor racha (las 9 = 15 s).
import { h, mount, Timer, timerBar, keepAwake, vibrate } from './ui.js';
import { state, addSeconds, pickFresh, playerName, shuffle } from './store.js';
import { loadJSON } from './data.js';
import { sfx, unlockAudio } from './sfx.js';
import { nextButton, testHead } from './nav.js';

export default function memoria(root) {
  const S = state.settings;
  let temas = [];
  let tema = null;
  let words = [];
  let player = 0;
  let phase = 'loading';
  let found = new Set();
  let best = 0;
  let target = -1;
  let wrongAt = -1;
  let locked = false;
  let revealLeft = 0;
  let timer = null;
  let tbar = null;
  let timers = [];
  let alive = true;
  let errMsg = '';
  let cards = [];
  let promptEl = null;
  let streakEl = null;
  let revealEl = null;
  let results = []; // [{ tema, best, full, secs }]

  const later = (fn, ms) => { const id = setTimeout(() => alive && fn(), ms); timers.push(id); };
  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };
  const prize = (r) => (r.full ? S.memoriaFullBonus : r.best);

  loadJSON('data/memoria.json').then((d) => {
    if (!alive) return;
    temas = d.temas;
    phase = 'setup';
    draw();
  }).catch((e) => { errMsg = e.message; phase = 'error'; draw(); });

  function go() {
    unlockAudio();
    keepAwake(true);
    [tema] = pickFresh('memoria', temas, 1, (t) => t.tema);
    words = shuffle(tema.palabras).slice(0, 9);
    found = new Set();
    best = 0;
    wrongAt = -1;
    locked = false;
    phase = 'reveal';
    revealLeft = S.memoriaReveal;
    draw();
    sfx.go();
    const step = () => later(() => {
      revealLeft -= 1;
      if (revealLeft <= 0) startPlay();
      else { if (revealLeft <= 3) sfx.tick(); if (revealEl) revealEl.textContent = `Memoriza… ${revealLeft}`; step(); }
    }, 1000);
    step();
  }

  function startPlay() {
    phase = 'play';
    timer = new Timer(S.memoriaSeconds, {
      onTick: (s) => tbar && tbar.set(s, timer.fraction),
      onEnd: () => { if (phase === 'play') endTurn(false); },
    });
    nextTarget(-1);
    draw();
    timer.start();
    sfx.flip();
  }

  function nextTarget(exclude) {
    let cands = words.map((_, i) => i).filter((i) => !found.has(i) && i !== exclude);
    if (!cands.length) cands = words.map((_, i) => i).filter((i) => !found.has(i));
    target = cands[Math.floor(Math.random() * cands.length)];
  }

  function tap(i) {
    if (phase !== 'play' || locked || found.has(i)) return;
    if (i === target) {
      found.add(i);
      best = Math.max(best, found.size);
      sfx.ok();
      if (found.size === words.length) { endTurn(true); return; }
      nextTarget(-1);
      paint();
    } else {
      locked = true;
      wrongAt = i;
      sfx.ko();
      vibrate(200);
      paint();
      const failed = target;
      later(() => {
        if (phase !== 'play') return;
        found = new Set();
        wrongAt = -1;
        locked = false;
        nextTarget(failed);
        paint();
      }, 2000);
    }
  }

  function endTurn(full) {
    timer && timer.stop();
    clearTimers();
    const r = { tema: tema.tema, best, full, secs: 0 };
    r.secs = prize(r);
    results[player] = r;
    if (r.secs) addSeconds(player, r.secs);
    if (full) sfx.win(); else sfx.end();
    keepAwake(false);
    phase = 'turnEnd';
    draw();
  }

  // ---------- pintado ----------
  function grid(mode) {
    cards = words.map((w, i) => {
      const el = h('button', { class: 'mcard', 'aria-label': `Tarjeta ${i + 1}`, onclick: () => tap(i) },
        h('div', { class: 'in' },
          h('div', { class: 'face front' }, i + 1),
          h('div', { class: 'face back' }, h('small', null, i + 1), w)));
      if (mode === 'all-up') el.classList.add('up');
      return el;
    });
    return h('div', { class: 'mem-grid' }, cards);
  }

  function paint() {
    cards.forEach((c, i) => {
      c.classList.toggle('up', found.has(i) || i === wrongAt);
      c.classList.toggle('good', found.has(i));
      c.classList.toggle('bad', i === wrongAt);
    });
    if (promptEl) {
      promptEl.replaceChildren(
        wrongAt >= 0
          ? h('div', null, h('div', { class: 'msg-ko' }, `✗ Fallo: en la ${wrongAt + 1} está «${words[wrongAt]}»`), h('div', { class: 'q' }, 'Se reinicia…'))
          : h('div', null, h('div', { class: 'q' }, '¿En qué tarjeta está…?'), h('div', { class: 'target' }, words[target])));
    }
    if (streakEl) streakEl.replaceChildren('Racha: ', h('b', null, `${found.size} / 9`), ` · mejor: ${best}`);
  }

  function header() {
    return h('div', { class: 'row' }, h('div', { class: 'grow' }, testHead('Prueba 3', 'Memoria')),
      phase !== 'setup' && phase !== 'summary' && h('span', { class: `badge p${player}` }, `Turno de ${playerName(player)}`));
  }

  function draw() {
    promptEl = null; streakEl = null; revealEl = null; tbar = null;
    const head = header();
    if (phase === 'loading') return mount(root, h('section', { class: 'screen' }, head, h('p', { class: 'sub' }, 'Cargando…')));
    if (phase === 'error') return mount(root, h('section', { class: 'screen' }, head, h('div', { class: 'card msg-ko' }, errMsg), nextButton('memoria')));

    if (phase === 'setup') {
      return mount(root, h('section', { class: 'screen' }, head,
        h('div', { class: 'card', style: { display: 'grid', gap: '8px' } },
          h('b', null, `Juega primero ${playerName(0)} y luego ${playerName(1)}.`),
          h('p', { class: 'sub', style: { margin: 0 } }, `Cada uno tiene su temática: al pulsar GO ves 9 palabras durante ${S.memoriaReveal} s, se ocultan y tienes que tocar dónde está cada una. Si fallas, la racha vuelve a 0. Tienes ${S.memoriaSeconds} s.`),
          h('p', { class: 'sub', style: { margin: 0 } }, `Premio: tantos segundos como tu mejor racha (5 seguidas = 5 s). Las 9 = ${S.memoriaFullBonus} s.`)),
        h('button', { class: 'btn j1 big block', onclick: () => { player = 0; phase = 'ready'; draw(); } }, `Empezar: turno de ${playerName(0)}`)));
    }

    if (phase === 'ready') {
      return mount(root, h('section', { class: 'screen' }, head,
        h('div', { class: 'card turn-card' },
          h('div', { class: 'label' }, 'Turno de'),
          h('div', { class: 'who', style: { color: `var(--j${player + 1})` } }, playerName(player)),
          h('div', { class: 'sub' }, 'Prepárate: las tarjetas se verán unos segundos.')),
        h('div', { class: 'stage' }, h('button', { class: 'big-round go', onclick: go }, 'GO'))));
    }

    if (phase === 'reveal') {
      revealEl = h('div', { class: 'target' }, `Memoriza… ${revealLeft}`);
      return mount(root, h('section', { class: 'screen' }, head,
        h('div', { class: 'prompt' }, h('div', null, h('div', { class: 'q' }, `Temática: ${tema.tema}`), revealEl)),
        grid('all-up')));
    }

    if (phase === 'play') {
      tbar = timerBar();
      tbar.set(timer.seconds, timer.fraction);
      promptEl = h('div', { class: 'prompt' });
      streakEl = h('div', { class: 'streak' });
      mount(root, h('section', { class: 'screen' }, head, tbar.el, promptEl, grid('down'), streakEl));
      paint();
      return null;
    }

    if (phase === 'turnEnd') {
      const r = results[player];
      const g = grid('all-up');
      cards.forEach((c, i) => c.classList.toggle('good', r.full || found.has(i)));
      const last = player === 1;
      return mount(root, h('section', { class: 'screen' }, head,
        h('div', { class: `result-big ${r.full ? 'win' : r.secs ? 'win' : 'lose'}` }, r.full ? '¡LAS 9!' : '¡TIEMPO!'),
        h('div', { class: 'center', style: { display: 'grid', gap: '6px' } },
          h('div', { class: 'sub' }, r.full ? 'Todas seguidas.' : `Mejor racha: ${r.best} seguidas.`),
          h('div', null, h('span', { class: `badge p${player}` }, `${playerName(player)} +${r.secs} s`))),
        g,
        last
          ? h('button', { class: 'btn primary big block', onclick: () => { phase = 'summary'; draw(); } }, 'Ver resultado')
          : h('button', { class: 'btn j2 big block', onclick: () => { player = 1; phase = 'ready'; draw(); } }, `Turno de ${playerName(1)} →`)));
    }

    if (phase === 'summary') {
      return mount(root, h('section', { class: 'screen' }, head,
        h('div', { class: 'big-score' }, [0, 1].map((p) => {
          const r = results[p];
          return h('div', { class: `j${p + 1}` },
            h('div', { class: 'who' }, playerName(p)),
            h('div', { class: 'pts' }, `+${r ? r.secs : 0}s`),
            h('div', { class: 'sub' }, r ? (r.full ? 'las 9 seguidas' : `mejor racha ${r.best}`) : '—'));
        })),
        nextButton('memoria'),
        h('button', { class: 'btn ghost block', onclick: () => { results = []; phase = 'setup'; draw(); } }, 'Jugar otra vez')));
    }
    return null;
  }

  draw();
  return () => { alive = false; clearTimers(); timer && timer.stop(); keepAwake(false); };
}
