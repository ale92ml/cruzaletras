// Prueba 1 · La canción: suenan 15 s (del 0:30 al 0:45), se para con el botón gigante y se intenta adivinar.
import { h, mount, confirmModal, toast, keepAwake, vibrate } from './ui.js';
import { state, save, addPoint, pickFresh, playerName } from './store.js';
import { loadCatalog, clipURL, revoke } from './songs.js';
import { sfx, unlockAudio, MUTED } from './sfx.js';
import { checkSong } from './text.js';
import { nextButton, testHead, go } from './nav.js';

const RING_C = 2 * Math.PI * 47;
export const MAX_SONGS = 9;

export default function canciones(root) {
  const S = state.settings;
  const audio = new Audio();
  audio.preload = 'auto';
  if (MUTED) audio.volume = 0;
  let pool = [];
  let picks = [];
  let idx = 0;
  let results = [];
  let phase = 'loading';
  let count = 0;
  let lastWrong = null;
  let errMsg = '';
  let timers = [];
  let raf = 0;
  let alive = true;
  let ringFg = null;
  let source = 'server';
  let readyUrl = null;
  let readyFor = null;
  let dotsEl = null;
  let subEl = null;

  const later = (fn, ms) => { const id = setTimeout(() => alive && fn(), ms); timers.push(id); };
  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };
  const song = () => picks[idx];

  loadCatalog().then((cat) => {
    if (!alive) return;
    if (!cat) { phase = 'nosongs'; draw(); return; }
    source = cat.source;
    const off = new Set(S.disabledCategories);
    pool = cat.songs.filter((s) => !off.has(s.c));
    if (!pool.length) { phase = 'empty'; draw(); return; }
    picks = pickFresh('songs', pool, Math.min(S.songsPerRound, pool.length), (s) => s.id);
    setReady();
  }).catch((e) => { errMsg = e.message; phase = 'error'; draw(); });

  /** Deja preparada la URL de la canción actual (en iPhone hay que darle al play sin esperas). */
  function setReady() {
    phase = 'ready';
    draw();
    const s = song();
    if (readyFor === s) return;
    revoke(readyUrl);
    readyUrl = null;
    readyFor = s;
    clipURL(source, s).then((u) => {
      if (alive && readyFor === s) readyUrl = u; else revoke(u);
    }).catch(() => {
      if (alive && readyFor === s) replaceBroken();
    });
  }

  function replaceBroken() {
    clearTimers();
    toast('No se pudo cargar esa canción; cambiamos a otra.', { cls: 'ko' });
    const used = new Set(picks.map((s) => s.id));
    const alt = pool.filter((s) => !used.has(s.id));
    if (alt.length) picks[idx] = alt[Math.floor(Math.random() * alt.length)];
    setReady();
  }

  audio.addEventListener('ended', () => {
    if (!alive) return;
    cancelAnimationFrame(raf);
    setRing(1);
    if (phase === 'playing') { phase = 'ended'; sfx.end(); draw(); }
  });
  audio.addEventListener('error', () => {
    if (!alive || !audio.getAttribute('src')) return;
    if (phase === 'countdown' || phase === 'playing') replaceBroken();
  });

  // ---------- acciones ----------
  async function startSong() {
    unlockAudio();
    keepAwake(true);
    clearTimers();
    lastWrong = null;
    if (!readyUrl) {
      if (source === 'server') readyUrl = `clips/${song().id}.mp3`;
      else {
        try { readyUrl = await clipURL(source, song()); } catch { replaceBroken(); return; }
      }
    }
    audio.src = readyUrl;
    audio.load();
    // Desbloqueo para iPhone: arrancar (en silencio) dentro del toque del usuario.
    audio.muted = true;
    const p = audio.play();
    if (p && p.then) {
      p.then(() => { if (phase === 'countdown') { audio.pause(); audio.currentTime = 0; } audio.muted = MUTED; })
        .catch(() => { audio.muted = MUTED; });
    }
    if (S.countdown > 0) {
      phase = 'countdown';
      count = S.countdown;
      sfx.tick();
      draw();
      const step = () => later(() => {
        count -= 1;
        if (count <= 0) { sfx.go(); play(); } else { sfx.tick(); draw(); step(); }
      }, 1000);
      step();
    } else {
      play();
    }
  }

  function play() {
    audio.muted = MUTED;
    try { audio.currentTime = 0; } catch { /* */ }
    phase = 'playing';
    draw();
    audio.play().catch(() => toast('Toca el botón para que suene', { cls: 'ko' }));
    loop();
  }

  function stop() {
    audio.pause();
    cancelAnimationFrame(raf);
    sfx.flip();
    phase = 'paused';
    draw();
  }

  function resume() {
    if (audio.ended) { phase = 'ended'; draw(); return; }
    phase = 'playing';
    draw();
    audio.play().catch(() => {});
    loop();
  }

  function check(value) {
    if (!value.trim()) return;
    const r = checkSong(value, song());
    if (r.ok) {
      phase = 'correct';
      sfx.ok();
      draw();
      if (!audio.ended) audio.play().catch(() => {});
      return;
    }
    sfx.ko();
    vibrate(150);
    lastWrong = value.trim();
    if (phase === 'ended') { draw(); return; }
    draw();
    later(resume, 900);
  }

  function markCorrect() {
    clearTimers();
    phase = 'correct';
    sfx.ok();
    draw();
  }

  async function giveUp() {
    const prev = phase;
    audio.pause();
    clearTimers();
    if (await confirmModal('¿No la sabéis?', 'Se pierde el punto y se desvela la canción.', 'Sí, desvelar', 'Seguir intentando')) {
      results[idx] = { song: song(), winner: null };
      phase = 'lost';
      draw();
      if (!audio.ended) audio.play().catch(() => {});
    } else if (prev === 'paused' || prev === 'ended') {
      phase = prev; draw();
    } else {
      resume();
    }
  }

  function award(winner) {
    results[idx] = { song: song(), winner };
    if (winner != null) addPoint(winner);
    next();
  }

  function next() {
    audio.pause();
    cancelAnimationFrame(raf);
    clearTimers();
    idx += 1;
    if (idx >= picks.length) {
      phase = 'summary';
      sfx.win();
      keepAwake(false);
      draw();
    } else {
      setReady();
    }
  }

  /** Cambia cuántas canciones tiene la prueba (1–9) antes de empezar. Devuelve el número aplicado. */
  function setCount(v) {
    const n = Math.max(1, Math.min(MAX_SONGS, Math.round(Number(v)) || 1));
    S.songsPerRound = n;
    save();
    const want = Math.min(n, pool.length);
    if (want < picks.length) {
      // las que sobran vuelven a estar disponibles para otra vez
      const dropped = new Set(picks.slice(want).map((x) => x.id));
      state.history.songs = (state.history.songs || []).filter((id) => !dropped.has(id));
      picks = picks.slice(0, want);
      save();
    } else if (want > picks.length) {
      const have = new Set(picks.map((x) => x.id));
      picks = [...picks, ...pickFresh('songs', pool.filter((x) => !have.has(x.id)), want - picks.length, (x) => x.id)];
    }
    if (dotsEl) { const d = dots(); dotsEl.replaceWith(d); dotsEl = d; }
    if (subEl) subEl.textContent = `Canción ${idx + 1} de ${picks.length}`;
    return n;
  }

  function countPicker() {
    const input = h('input', {
      class: 'input count-input', type: 'number', inputmode: 'numeric', min: 1, max: MAX_SONGS,
      value: picks.length, 'aria-label': 'Número de canciones',
    });
    input.addEventListener('input', () => {
      if (input.value === '') return;
      if (Number(input.value) > MAX_SONGS) input.value = MAX_SONGS; // si ponéis 10, se queda en 9
      if (Number(input.value) >= 1) setCount(input.value);
    });
    input.addEventListener('change', () => { input.value = setCount(input.value); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
    const step = (d) => { input.value = setCount(Number(input.value || picks.length) + d); };
    return h('div', { class: 'card', style: { display: 'grid', gap: '8px' } },
      h('div', { class: 'label center' }, `¿Cuántas canciones? (máximo ${MAX_SONGS})`),
      h('div', { class: 'row', style: { justifyContent: 'center' } },
        h('button', { class: 'btn small', 'aria-label': 'Una menos', onclick: () => step(-1) }, '−'),
        input,
        h('button', { class: 'btn small', 'aria-label': 'Una más', onclick: () => step(1) }, '+')));
  }

  function newRound() {
    picks = pickFresh('songs', pool, Math.min(S.songsPerRound, pool.length), (s) => s.id);
    idx = 0; results = [];
    setReady();
  }

  // ---------- progreso ----------
  function setRing(frac) {
    if (ringFg) ringFg.style.strokeDashoffset = String(RING_C * (1 - Math.max(0, Math.min(1, frac))));
  }
  function loop() {
    cancelAnimationFrame(raf);
    const tick = () => {
      const d = audio.duration && isFinite(audio.duration) ? audio.duration : 15;
      setRing(audio.currentTime / d);
      if (phase === 'playing') raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }

  // ---------- pintado ----------
  function ring() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('class', 'ring');
    svg.innerHTML = `<circle class="bg" cx="50" cy="50" r="47"/><circle class="fg" cx="50" cy="50" r="47" stroke-dasharray="${RING_C}" stroke-dashoffset="${RING_C}"/>`;
    ringFg = svg.querySelector('.fg');
    return svg;
  }

  function dots() {
    return h('div', { class: 'dots' }, picks.map((s, i) => {
      const r = results[i];
      const cls = r ? (r.winner == null ? 'lost' : `p${r.winner}`) : (i === idx && phase !== 'summary' ? 'cur' : '');
      return h('div', { class: `dot ${cls}` }, i + 1);
    }));
  }

  function guessForm() {
    const input = h('input', {
      class: 'input', placeholder: 'Título o artista…', autocomplete: 'off', autocorrect: 'off',
      autocapitalize: 'none', spellcheck: 'false', enterkeyhint: 'done',
    });
    const submit = () => check(input.value);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    setTimeout(() => input.focus(), 50);
    return h('div', { style: { display: 'grid', gap: '10px' } },
      h('div', { class: 'answer-row' }, input, h('button', { class: 'btn primary', onclick: submit }, 'Comprobar')),
      wrongMsg(),
      h('button', { class: 'btn ghost', onclick: giveUp }, 'No la sabemos'));
  }

  function wrongMsg() {
    if (!lastWrong) return null;
    return h('div', { class: 'row wrap', style: { justifyContent: 'space-between' } },
      h('span', { class: 'msg-ko' }, `✗ «${lastWrong}» no coincide`),
      h('button', { class: 'link-btn', onclick: () => { audio.pause(); markCorrect(); } }, 'Era correcta'));
  }

  function reveal() {
    const s = song();
    return h('div', { class: 'reveal' },
      h('div', { class: 'song-t' }, s.t),
      s.a && h('div', { class: 'song-a' }, s.a));
  }

  function draw() {
    ringFg = null;
    dotsEl = null;
    subEl = null;
    const head = testHead('Prueba 1', 'La canción');
    if (phase === 'loading') return mount(root, h('section', { class: 'screen' }, head, h('p', { class: 'sub' }, 'Cargando canciones…')));
    if (phase === 'nosongs') {
      return mount(root, h('section', { class: 'screen' }, head,
        h('div', { class: 'card', style: { display: 'grid', gap: '10px' } },
          h('b', null, 'No hay canciones en este móvil todavía.'),
          h('p', { class: 'sub', style: { margin: 0 } }, 'Copia canciones.zip al móvil y cárgalo una vez desde Ajustes → Canciones. Después funciona sin conexión.'),
          h('button', { class: 'btn primary', onclick: () => go('ajustes') }, 'Ir a Ajustes')),
        nextButton('canciones')));
    }
    if (phase === 'error' || phase === 'empty') {
      return mount(root, h('section', { class: 'screen' }, head,
        h('div', { class: 'card msg-ko' }, phase === 'empty' ? 'No hay canciones activas. Revisa las carpetas en Ajustes.' : `Error: ${errMsg}`),
        nextButton('canciones')));
    }
    if (phase === 'summary') {
      return mount(root, h('section', { class: 'screen' }, head,
        dots(),
        h('div', { class: 'summary-list' }, results.map((r) => h('div', { class: 'it' },
          h('div', { class: 'x' }, h('b', null, r.song.t), h('span', null, r.song.a || '—')),
          r.winner == null ? h('span', { class: 'badge' }, 'Perdida') : h('span', { class: `badge p${r.winner}` }, playerName(r.winner))))),
        nextButton('canciones'),
        h('button', { class: 'btn ghost block', onclick: newRound }, 'Otra ronda de canciones')));
    }

    let stage;
    let panel = null;
    const sub = h('div', { class: 'sub center' }, `Canción ${idx + 1} de ${picks.length}`);

    switch (phase) {
      case 'ready':
        stage = h('button', { class: 'big-round go', onclick: startSong }, h('span', null, 'EMPEZAR', h('small', null, 'Pulsa y prepárate')));
        panel = h('div', { style: { display: 'grid', gap: '10px' } },
          idx === 0 && !results.length && countPicker(),
          h('p', { class: 'sub center' }, 'Cuando sepáis la canción, pulsad STOP.'));
        break;
      case 'countdown':
        stage = h('div', { class: 'big-round count' }, count);
        break;
      case 'playing':
        stage = h('button', { class: 'big-round', onclick: stop }, ring(), h('span', null, 'STOP'));
        panel = wrongMsg() || h('p', { class: 'sub center' }, '¡Pulsa STOP cuando la sepas!');
        break;
      case 'paused':
        stage = h('button', { class: 'big-round resume', onclick: resume }, ring(), h('span', null, '▶', h('small', null, 'Seguir')));
        panel = guessForm();
        break;
      case 'ended':
        stage = h('div', { class: 'big-round off' }, ring(), h('span', null, 'FIN', h('small', null, 'Se acabó el trozo')));
        panel = guessForm();
        break;
      case 'correct':
        stage = h('div', { class: 'big-round go' }, h('span', { style: { fontSize: '90px' } }, '✓'));
        panel = h('div', { style: { display: 'grid', gap: '12px' } },
          h('div', { class: 'msg-ok center' }, '¡Correcto!'),
          reveal(),
          h('div', { class: 'label center' }, '¿Para quién es el punto?'),
          h('div', { class: 'row' },
            h('button', { class: 'btn j1 big grow', onclick: () => award(0) }, playerName(0)),
            h('button', { class: 'btn j2 big grow', onclick: () => award(1) }, playerName(1))),
          h('button', { class: 'link-btn', onclick: () => award(null) }, 'Nadie'));
        break;
      case 'lost':
        stage = h('div', { class: 'big-round off' }, h('span', null, '✗', h('small', null, 'Punto perdido')));
        panel = h('div', { style: { display: 'grid', gap: '12px' } },
          h('div', { class: 'label center' }, 'Era…'), reveal(),
          h('button', { class: 'btn primary big block', onclick: next }, idx + 1 >= picks.length ? 'Ver resultado' : 'Siguiente canción'));
        break;
      default:
        stage = h('div');
    }

    dotsEl = dots();
    subEl = sub;
    mount(root, h('section', { class: 'screen' }, head, dotsEl, sub, h('div', { class: 'stage' }, stage), panel));
    if (ringFg && audio.duration) setRing(audio.ended ? 1 : audio.currentTime / audio.duration);
  }

  draw();

  return () => {
    alive = false;
    clearTimers();
    cancelAnimationFrame(raf);
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    revoke(readyUrl);
    keepAwake(false);
  };
}
